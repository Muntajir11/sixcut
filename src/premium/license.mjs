// Sixcut Pro licence keys are verified offline against this public key. No licence server, no phone-home.
// Key format: SIXCUT-<base64url(JSON payload)>.<base64url(Ed25519 signature of the payload part)>
import crypto from 'node:crypto';

const PUBLIC_KEY = crypto.createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAPaPPZOUfbMV0FYzBuPIXoBbmyRIadG9mjoOwvlVtLiY=
-----END PUBLIC KEY-----`);

/** @returns {{valid: boolean, plan?: string, id?: string, expires?: string, reason?: string}} */
export function checkLicense(key, publicKey = PUBLIC_KEY) {
  const m = /^SIXCUT-([\w-]+)\.([\w-]+)$/.exec(String(key ?? '').trim());
  if (!m) return { valid: false, reason: key ? 'That does not look like a Sixcut licence key.' : 'No licence key.' };
  let payload;
  try {
    if (!crypto.verify(null, Buffer.from(m[1]), publicKey, Buffer.from(m[2], 'base64url'))) throw new Error();
    payload = JSON.parse(Buffer.from(m[1], 'base64url').toString());
  } catch {
    return { valid: false, reason: 'This licence key is not valid.' };
  }
  if (payload.expires && new Date(payload.expires) < new Date()) {
    return { valid: false, reason: `This licence expired on ${payload.expires}.` };
  }
  return { valid: true, plan: payload.plan, id: payload.id, expires: payload.expires };
}

export function signLicense(payload, privateKey) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `SIXCUT-${body}.${crypto.sign(null, Buffer.from(body), privateKey).toString('base64url')}`;
}
