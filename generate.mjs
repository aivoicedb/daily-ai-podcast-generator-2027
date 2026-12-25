#!/usr/bin/env node
// Turns a script into an MP3. Without --make it only shows the size and calls nothing.
import { readFileSync, writeFileSync } from 'node:fs';
import { estimate, readEpisode, speak, toRequests } from './lib.mjs';

const args = process.argv.slice(2);
const make = args.includes('--make');
const unknown = args.find((a) => a.startsWith('--') && a !== '--make');
const [file, out = 'episode.mp3'] = args.filter((a) => !a.startsWith('--'));
if (!file || unknown) {
  console.error((unknown ? `Unknown option ${unknown}\n` : '') + 'Usage: node generate.mjs episode.json [episode.mp3] [--make]');
  process.exit(2);
}

try {
  const hosts = JSON.parse(readFileSync(new URL('./hosts.json', import.meta.url), 'utf8'));
  const lines = readEpisode(JSON.parse(readFileSync(file, 'utf8')), hosts);
  const requests = toRequests(lines, hosts);
  const { characters, minutes } = estimate(lines, hosts);
  for (const [name, host] of Object.entries(hosts)) console.log(`${name}: ${host.voice}, ${host.wpm} words a minute`);
  console.log(`About ${minutes.toFixed(1)} minutes, ${characters} characters, ${requests.length} request${requests.length === 1 ? '' : 's'}.`);

  if (!make) {
    console.log('Nothing was sent. Add --make to create the audio with your ElevenLabs credits.');
  } else {
    const apiKey = process.env.ELEVENLABS_API_KEY;
    if (!apiKey) throw new Error('Set ELEVENLABS_API_KEY first.');
    const audio = await speak(requests, {
      apiKey,
      model: process.env.ELEVENLABS_MODEL || 'eleven_v4',
      partsDir: '.parts',
      base: process.env.ELEVENLABS_BASE_URL,
      log: console.log,
    });
    writeFileSync(out, audio);
    console.log(`Saved ${out}`);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
