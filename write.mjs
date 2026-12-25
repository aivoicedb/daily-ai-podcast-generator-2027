#!/usr/bin/env node
// Turns news feeds into a script: node write.mjs https://example.com/feed.xml
import { readFileSync, writeFileSync } from 'node:fs';
import { estimate, readEpisode, readFeed, writeScript } from './lib.mjs';

const feeds = process.argv.slice(2);
if (!feeds.length) {
  console.error('Usage: node write.mjs <feed URL> [more feed URLs]');
  process.exit(2);
}
const hosts = JSON.parse(readFileSync(new URL('./hosts.json', import.meta.url), 'utf8'));
const out = process.env.EPISODE_FILE || 'episode.json';

try {
  const items = [];
  for (const url of feeds) {
    const res = await fetch(url, { headers: { 'User-Agent': 'daily-ai-podcast-generator' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`${url} returned ${res.status}`);
    items.push(...readFeed(await res.text()));
  }
  const dayAgo = Date.now() - 24 * 3600 * 1000;
  const recent = items.filter((i) => i.date === null || i.date >= dayAgo).slice(0, 8);
  if (!recent.length) throw new Error('No feed items from the last 24 hours.');

  const episode = await writeScript(recent, hosts, {
    base: process.env.LLM_BASE_URL || 'http://localhost:11434/v1',
    model: process.env.LLM_MODEL || 'llama3.2',
    apiKey: process.env.LLM_API_KEY,
    words: Number(process.env.EPISODE_WORDS) || 600,
  });
  writeFileSync(out, JSON.stringify(episode, null, 2) + '\n');
  const { characters, minutes } = estimate(readEpisode(episode, hosts), hosts);
  console.log(`Wrote ${out}: about ${minutes.toFixed(1)} minutes, ${characters} characters.`);
  console.log('Read it and check the facts, then run: node generate.mjs ' + out);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
