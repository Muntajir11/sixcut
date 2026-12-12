// A log of every connection the Sixcut program makes, shown on the Privacy screen, so people can
// check the "everything stays on this computer" promise instead of taking our word for it.
// Only the destination, a count and the bytes sent are kept. Never a full address, token or text.
import { db, save } from './store.mjs';
import { shipped } from './platforms/shipped.mjs';

const KNOWN = [
  [/(^|\.)googleapis\.com$|(^|\.)google\.com$/, 'YouTube and Google sign-in'],
  [/(^|\.)facebook\.com$|(^|\.)fbcdn\.net$/, 'Facebook and Instagram'],
  [/(^|\.)huggingface\.co$/, 'Caption model download, once'],
  [/(^|\.)anthropic\.com$/, 'Sixcut Pro suggestions, with your own key'],
];
const DAY = 86_400_000;
const KEEP_DAYS = 60;

export function destination(host) {
  const relay = shipped.relay && new URL(shipped.relay).host;
  if (host === relay) return 'Sign-in relay run by this build\'s publisher';
  return KNOWN.find(([re]) => re.test(host))?.[1] ?? host;
}

/** Count one outgoing request to `url` that carried about `bytes` bytes. */
export function record(url, bytes = 0) {
  let host;
  try { host = new URL(url).host; } catch { return; }
  const day = Math.floor(Date.now() / DAY) * DAY;
  db.network ??= [];
  let row = db.network.find((r) => r.day === day && r.host === host);
  if (!row) db.network.push(row = { day, host, to: destination(host), requests: 0, bytes: 0 });
  row.requests++;
  row.bytes += bytes;
  const cutoff = Date.now() - KEEP_DAYS * DAY;
  if (db.network.length > 400 || db.network[0].day < cutoff) db.network = db.network.filter((r) => r.day >= cutoff).slice(-400);
  save();
}
