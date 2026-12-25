// Uses fake servers on this computer. No API keys, no credits.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { estimate, MAX_CHARS, readEpisode, readFeed, toRequests } from './lib.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const hosts = JSON.parse(readFileSync(join(here, 'hosts.json'), 'utf8'));
const [a, b] = Object.keys(hosts);

async function serve(t, handler) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => handler(req, res, body && JSON.parse(body)));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'podcast-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function run(script, args, cwd, env = {}) {
  const { ELEVENLABS_API_KEY, LLM_API_KEY, ...clean } = process.env;
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(here, script), ...args], { cwd, env: { ...clean, ...env } });
    let out = '', err = '';
    child.stdout.on('data', (c) => (out += c));
    child.stderr.on('data', (c) => (err += c));
    child.on('close', (code) => done({ code, out, err }));
  });
}

test('RSS and Atom items are read as plain text', () => {
  const rss = '<rss><item><title><![CDATA[Cats &amp; dogs]]></title><description>&lt;p&gt;Hello &#8217;there&lt;/p&gt;</description><pubDate>Fri, 25 Dec 2026 10:00:00 GMT</pubDate></item></rss>';
  assert.deepEqual(readFeed(rss), [{ title: 'Cats & dogs', summary: 'Hello ’there', date: Date.UTC(2026, 11, 25, 10) }]);
  const atom = '<feed><entry><title type="html">One</title><summary>Two</summary><updated>2026-12-25T00:00:00Z</updated></entry></feed>';
  assert.equal(readFeed(atom)[0].title, 'One');
  assert.deepEqual(readFeed('not xml'), []);
});

test('Requests stay under the limit and lose no words', () => {
  const lines = [{ speaker: a, text: 'Short.' }, { speaker: b, text: 'A sentence here. '.repeat(300).trim() }, { speaker: a, text: 'x'.repeat(4500) }];
  const requests = toRequests(lines, hosts);
  for (const r of requests) assert.ok(r.reduce((n, i) => n + i.text.length, 0) <= MAX_CHARS);
  const squash = (s) => s.replace(/\s/g, '');
  assert.equal(squash(requests.flat().map((i) => i.text).join('')), squash(lines.map((l) => l.text).join('')));
  assert.equal(requests[0][0].voice_id, hosts[a].voice_id);
});

test('Bad scripts say which line to fix', () => {
  assert.throws(() => readEpisode({ lines: [] }, hosts), /lines/);
  assert.throws(() => readEpisode({ lines: [{ speaker: 'Nobody', text: 'Hi' }] }, hosts), /Line 1 uses speaker "Nobody"/);
  assert.throws(() => readEpisode({ lines: [{ speaker: a, text: ' ' }] }, hosts), /Line 1 has no text/);
});

test('Running time uses each measured speed and skips audio tags', () => {
  const text = '[laughs] ' + 'word '.repeat(hosts[a].wpm);
  assert.ok(Math.abs(estimate([{ speaker: a, text }], hosts).minutes - 1) < 1e-9);
});

test('A plain run sends nothing', async (t) => {
  let calls = 0;
  const base = await serve(t, (req, res) => { calls++; res.end(); });
  const dir = folder(t);
  const r = await run('generate.mjs', [join(here, 'examples/episode.json')], dir, { ELEVENLABS_BASE_URL: base, ELEVENLABS_API_KEY: 'fake' });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Nothing was sent/);
  assert.equal(calls, 0);
  assert.deepEqual(readdirSync(dir), []);
});

test('A failed run keeps finished parts, and the rerun only makes the rest', async (t) => {
  const seen = [];
  let fail = true;
  const base = await serve(t, (req, res, body) => {
    seen.push({ url: req.url, key: req.headers['xi-api-key'], body });
    if (fail && seen.length === 2) {
      res.writeHead(500).end('busy');
    } else res.writeHead(200, { 'content-type': 'audio/mpeg' }).end(`<${body.inputs[0].text[0]}>`);
  });
  const dir = folder(t);
  writeFileSync(join(dir, 'e.json'), JSON.stringify({ lines: [{ speaker: a, text: 'A'.repeat(1500) }, { speaker: b, text: 'B'.repeat(1500) }] }));
  const env = { ELEVENLABS_BASE_URL: base, ELEVENLABS_API_KEY: 'fake' };
  const first = await run('generate.mjs', ['e.json', '--make'], dir, env);
  assert.equal(first.code, 1);
  assert.match(first.err, /500 for part 2/);
  assert.ok(!existsSync(join(dir, 'episode.mp3')));
  fail = false;
  const second = await run('generate.mjs', ['e.json', '--make'], dir, env);
  assert.equal(second.code, 0, second.err);
  assert.equal(readFileSync(join(dir, 'episode.mp3'), 'utf8'), '<A><B>');
  assert.equal(seen.length, 3);
  assert.equal(seen[0].url, '/v1/text-to-dialogue?output_format=mp3_44100_128');
  assert.equal(seen[0].key, 'fake');
  assert.equal(seen[0].body.model_id, 'eleven_v4');
  assert.deepEqual(seen[0].body.inputs, [{ text: 'A'.repeat(1500), voice_id: hosts[a].voice_id }]);
});

test('A missing voice points to the fix, and a missing key stops first', async (t) => {
  let calls = 0;
  const base = await serve(t, (req, res) => { calls++; res.writeHead(404).end('{"detail":{"code":"voice_not_found"}}'); });
  const dir = folder(t);
  const episode = join(here, 'examples/episode.json');
  const noKey = await run('generate.mjs', [episode, '--make'], dir, { ELEVENLABS_BASE_URL: base });
  assert.match(noKey.err, /Set ELEVENLABS_API_KEY/);
  assert.equal(calls, 0);
  const missing = await run('generate.mjs', [episode, '--make'], dir, { ELEVENLABS_BASE_URL: base, ELEVENLABS_API_KEY: 'fake' });
  assert.match(missing.err, /hosts\.json/);
});

test('Feeds become a checked script', async (t) => {
  const now = new Date().toUTCString();
  let prompt;
  const base = await serve(t, (req, res, body) => {
    if (req.url === '/feed') return res.end(`<rss><item><title>New bridge opens</title><description>It opened today.</description><pubDate>${now}</pubDate></item><item><title>Old story</title><pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate></item></rss>`);
    prompt = body;
    res.end(JSON.stringify({ choices: [{ message: { content: '```json\n' + JSON.stringify({ title: 'Today', lines: [{ speaker: a, text: 'A bridge opened.' }] }) + '\n```' } }] }));
  });
  const dir = folder(t);
  const r = await run('write.mjs', [base + '/feed'], dir, { LLM_BASE_URL: base + '/v1' });
  assert.equal(r.code, 0, r.err);
  assert.equal(JSON.parse(readFileSync(join(dir, 'episode.json'), 'utf8')).lines[0].text, 'A bridge opened.');
  assert.match(prompt.messages[1].content, /New bridge opens/);
  assert.doesNotMatch(prompt.messages[1].content, /Old story/);
});
