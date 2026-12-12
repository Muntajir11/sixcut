// Sign-in settings a publisher of Sixcut ships next to the program, in oauth-client.json:
//   { "relay": "https://...", "google": { "clientId": "..." }, "meta": { "appId": "..." } }
// Client IDs are public. Secrets never go in this file: they live on the relay (docs/RELAY.md),
// or, for a Google "Desktop app" client, may be included because Google does not treat them as secret.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../store.mjs';

let file = {};
try { file = JSON.parse(fs.readFileSync(path.join(ROOT, 'oauth-client.json'), 'utf8')); } catch { /* none shipped */ }

let relay = String(file.relay ?? '').replace(/\/$/, '');
try { if (relay) new URL(relay); } catch { relay = ''; } // a mistyped address means "no relay", not a broken app

export const shipped = { relay, google: file.google ?? {}, meta: file.meta ?? {} };
