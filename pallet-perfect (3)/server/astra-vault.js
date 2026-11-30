import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { pause, RequestError } from './astra-access.js';

const recordName = 'palletizer-astra/sos/v1';

export function vaultReady() {
  const attachedStore = process.env.BLOB_READ_WRITE_TOKEN ||
    (process.env.BLOB_STORE_ID && (process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL));
  return Boolean(attachedStore && key().length === 32);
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

async function blobSdk() {
  if (!vaultReady()) throw new RequestError(503, 'SOS_SETUP_REQUIRED', 'Connect the private Astra Blob store in Vercel.');
  return import('@vercel/blob');
}

async function read() {
  const {get} = await blobSdk();
  const result = await get(recordName, {access: 'private', useCache: false, abortSignal: AbortSignal.timeout(8000)});
  if (!result) return {value: {}, etag: null};
  if (result.statusCode !== 200 || !result.blob?.etag) throw new RequestError(503, 'SOS_STORE_UNAVAILABLE', 'Astra could not read its private connection store.');
  return {value: open(recordName, await new Response(result.stream).text()), etag: result.blob.etag};
}

export async function connection() {
  return (await read()).value.connection || {};
}

// The edit callback is synchronous and may be rerun after a compare-and-swap conflict.
// It must not perform external actions, especially an exchange of rotating tokens.
export async function editRecord(name, edit) {
  const {put, BlobPreconditionFailedError} = await blobSdk();
  for (let attempt = 0; attempt < 7; attempt++) {
    const {value, etag} = await read();
    const current = value[name] || {}, edited = edit(current);
    if (edited === current) return current;
    try {
      await put(recordName, seal(recordName, {...value, [name]: edited}), {
        access: 'private', addRandomSuffix: false, contentType: 'application/octet-stream',
        allowOverwrite: Boolean(etag), ...(etag ? {ifMatch: etag} : {}), abortSignal: AbortSignal.timeout(8000),
      });
      return edited;
    } catch (error) {
      // A create racing another writer can raise a generic "already exists" error.
      // Check strongly consistent storage in that case instead of assuming the write failed.
      const collision = error instanceof BlobPreconditionFailedError || (!etag && Boolean((await read()).etag));
      if (!collision) throw new RequestError(503, 'SOS_STORE_UNAVAILABLE', 'Astra could not save its private connection. Try again.');
    }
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
