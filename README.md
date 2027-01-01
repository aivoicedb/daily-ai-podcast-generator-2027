# Daily AI podcast generator

Turns news feeds into a two-host podcast episode with ElevenLabs v4 dialogue. Plain Node.js with no packages to install.

We create and promote some listed voices and may earn rewards from their use. Independent project, not affiliated with ElevenLabs.

## Try it for free

You need [Node.js 20 or later](https://nodejs.org).

```sh
git clone https://github.com/aivoicedb/daily-ai-podcast-generator-2027
cd daily-ai-podcast-generator-2027
node generate.mjs examples/episode.json
```

This shows the length and character count. It sends nothing and costs nothing.

## Make an episode

**1. Write the script.** This reads the last 24 hours of your feeds and asks a language model for a script. By default it uses [Ollama](https://ollama.com) on your computer, which is free.

```sh
ollama pull llama3.2
node write.mjs https://example.com/feed.xml
```

To use a hosted model, set `LLM_BASE_URL`, `LLM_MODEL` and `LLM_API_KEY` for any service that offers the OpenAI chat format.

**2. Read `episode.json`.** Language models make mistakes. Check the facts and change any lines you like.

**3. Make the audio.** This uses your ElevenLabs credits. Voice Library voices need a paid ElevenLabs plan for API use.

```sh
export ELEVENLABS_API_KEY=your_key
node generate.mjs episode.json --make
```

You get `episode.mp3`. If a request fails, run the same command again. Finished parts are saved in `.parts`, so you do not pay for them twice.

## Voices

| Host | Voice ID | Measured speed |
| --- | --- | --- |
| [Colby](https://aivoicedb.com/voices/colby) | `XXxEgZQUteXm4aqJs5PQ` | 177 words a minute |
| [Marcus](https://aivoicedb.com/voices/marcus) | `egdQA558M1sKeWXK6DIf` | 206 words a minute |

Colby has a warm Southern accent and Marcus is brisk, so listeners can tell the hosts apart. Both use 2x credits on ElevenLabs, though this can vary by plan, and we earn more when you use them. For a host at the standard rate, try [Miles](https://aivoicedb.com/voices/miles), `vSjOBQp24DUB2COr2xI9`, at 212 words a minute.

To change a voice, edit its ID and speed in `hosts.json`. You can rename hosts or add more. [Compare 16 voices by speed](https://aivoicedb.com/voices).

If your show uses an older default voice such as Brian or Sarah, ElevenLabs set a December 31, 2026 expiry date for it. [Find its replacement](https://aivoicedb.com/dec-31).

## Run it every day

Use cron, Task Scheduler or a private CI job to run `write.mjs` each morning. We suggest you read the script before you run `node generate.mjs episode.json --make`.

## What is tested

`npm test` runs the whole flow against fake servers on your computer. It covers feeds, long scripts, failed requests and missing keys. We have not published audio samples from this kit.

To choose other hosts, see [voices for podcasts](https://aivoicedb.com/guides/podcasts-and-ai-companions).

Text in feeds belongs to its publishers. Use feeds you have the right to use, and say that the voices are AI.

MIT license.
