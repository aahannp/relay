// Anonymous usage counts, so we can see how many people use Relay and how much: the app opening, a heartbeat every
// 5 minutes while it runs (people using it right now), agents started, and pull requests opened or merged. Each event
// carries a random id for this install, the app version and a number or two. Never a name, path, repo, PR link, prompt
// or code. Off with "Share usage counts" in Settings; on only in the Mac app (see electron/main.mjs), never in dev or tests.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { db } from './store.mjs';

// PostHog's project key is public by design: it can only send events, not read them.
const KEY = process.env.RELAY_STATS_KEY ?? 'phc_njcWZqAWdmgrhzgwqwS3ZvRZT3oxtsrTHHtoSqQunFs3';
const HOST = process.env.RELAY_STATS_HOST || 'https://us.i.posthog.com';
const VERSION = JSON.parse(fs.readFileSync(path.join(path.dirname(import.meta.dirname), 'package.json'), 'utf8')).version;
let id = null; // this install's random id; null until the Mac app calls start()

const on = () => Boolean(id && KEY) && db.settings.usageStats !== false;

export function track(event, props = {}) {
  if (!on()) return;
  fetch(`${HOST}/i/v0/e/`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(10_000),
    // No person profile and no location from the address: only counts.
    body: JSON.stringify({ api_key: KEY, event, distinct_id: id, properties: { ...props, version: VERSION, $process_person_profile: false, $geoip_disable: true } }),
  }).catch(() => {}); // offline or blocked: that count is simply lost
}

export function start({ dataDir, live }) {
  const file = path.join(dataDir, 'install-id');
  id = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
  if (!/^[0-9a-f-]{36}$/.test(id)) fs.writeFileSync(file, (id = randomUUID()));
  track('app_open');
  setInterval(() => track('heartbeat', { agents: live() }), 5 * 60_000).unref();
}

// What an agent's Bash call did, from Claude's PostToolUse hook: only whether it opened or merged a pull request.
export function bashRan({ tool_input: input, tool_response: out } = {}) {
  const cmd = String(input?.command ?? '');
  if (!/\bgh\s+pr\s+(create|merge)\b/.test(cmd) || out?.interrupted || out?.is_error) return;
  if (/\bgh\s+pr\s+create\b/.test(cmd) && /github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/.test(String(out?.stdout ?? out ?? ''))) track('pr_opened');
  if (/\bgh\s+pr\s+merge\b/.test(cmd)) track('pr_merged');
}
