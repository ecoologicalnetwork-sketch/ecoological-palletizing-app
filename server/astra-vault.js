import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { pause, RequestError } from './astra-access.js';

const recordName = 'palletizer-astra/sos/v1';

export function vaultReady() {
  return /^https:\/\//.test(process.env.ASTRA_STORE_URL || '') &&
    Boolean(process.env.ASTRA_STORE_TOKEN && key().length === 32);
}

function key() {
  return Buffer.from(process.env.SOS_TOKEN_ENCRYPTION_KEY || '', 'base64');
}

function seal(path, record) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), nonce);
  cipher.setAAD(Buffer.from(path));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(record), 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64');
}

function open(path, envelope) {
  const bytes = Buffer.from(envelope, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(path));
  decipher.setAuthTag(bytes.subarray(12, 28));
  const plaintext = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
  return JSON.parse(plaintext.toString('utf8'));
}

async function storage(method, extra = {}) {
  if (!vaultReady()) throw new RequestError(503, 'SOS_SETUP_REQUIRED', 'The Astra private connection store needs to be connected in Vercel.');
  return fetch(process.env.ASTRA_STORE_URL, {
    method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000), ...extra,
    headers: {...extra.headers, 'OAI-Sites-Authorization': 'Bearer ' + process.env.ASTRA_STORE_TOKEN},
  });
}

async function read() {
  const result = await storage('GET');
  if (result.status === 404) return {value: {}, etag: null};
  const etag = result.headers.get('etag');
  if (!result.ok || !etag) throw new RequestError(503, 'SOS_STORE_UNAVAILABLE', 'Astra could not reach its private connection store.');
  return {value: open(recordName, await result.text()), etag};
}

export async function connection() {
  return (await read()).value.connection || {};
}

// The edit callback is synchronous and may be rerun after a compare-and-swap conflict.
// It must not perform external actions, especially an exchange of rotating tokens.
export async function editRecord(name, edit) {
  for (let attempt = 0; attempt < 7; attempt++) {
    const {value, etag} = await read();
    const current = value[name] || {}, edited = edit(current);
    if (edited === current) return current;
    const result = await storage('PUT', {
      headers: {'Content-Type': 'application/octet-stream', ...(etag ? {'If-Match': etag} : {'If-None-Match': '*'})},
      body: seal(recordName, {...value, [name]: edited}),
    });
    if (result.ok) return edited;
    if (result.status !== 412) throw new RequestError(503, 'SOS_STORE_UNAVAILABLE', 'Astra could not save its private connection. Try again.');
    await pause(25 + Math.random() * (attempt + 1) * 45);
  }
  throw new RequestError(503, 'SOS_BUSY', 'Another lookup is using the connection. Try again in a moment.');
}

let localNextRequest = 0;
export async function waitForSlot() {
  let slot;
  if (vaultReady()) {
    const record = await editRecord('request-window', current => {
      const reserved = Math.max(Date.now(), current.next || 0);
      if (reserved > Date.now() + 5500) throw new RequestError(429, 'SOS_BUSY', 'Several orders are being looked up. Try again in a moment.');
      return {next: reserved + 650};
    });
    slot = record.next - 650;
  } else {
    slot = Math.max(Date.now(), localNextRequest);
    localNextRequest = slot + 650;
  }
  if (slot > Date.now()) await pause(slot - Date.now());
}
