import { createHash, randomBytes } from 'node:crypto';
import { pause, RequestError, isAdmin } from './astra-access.js';
import { connection, editRecord, vaultReady } from './astra-vault.js';

export const redirectUri = 'https://ecoological-palletizing-app.vercel.app/api/sos';
export const returnPath = '/astra/';
const cookieName = '__Host-astra-sos';
const cookie = value => cookieName + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + (value ? '900' : '0');
const hash = value => createHash('sha256').update(value).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const callbackFor = state => redirectUri + '?flow=' + state;
const setupError = () => new RequestError(503, 'SOS_SETUP_REQUIRED', 'An Ecoological administrator can set up the SOS application in Astra settings.');
const authError = () => new RequestError(409, 'SOS_AUTH_REQUIRED', 'An Ecoological administrator needs to connect SOS Inventory in Astra settings.');
const expired = () => new RequestError(400, 'SESSION_EXPIRED', 'The connection request expired. Start again in Astra settings.');

function client(record) {
  if (process.env.SOS_CLIENT_ID && process.env.SOS_CLIENT_SECRET) {
    return {id: process.env.SOS_CLIENT_ID, secret: process.env.SOS_CLIENT_SECRET};
  }
  return record.client;
}

export async function status(email) {
  const ready = vaultReady();
  const fixed = Boolean(process.env.SOS_ACCESS_TOKEN);
  const record = ready ? await connection() : {};
  const hasClient = ready && Boolean(client(record));
  return {connected: fixed || Boolean(record.tokens && !record.reauth), configured: fixed || hasClient,
    canConnect: !fixed && hasClient && isAdmin(email), canConfigure: !fixed && ready && isAdmin(email) && !record.tokens && !process.env.SOS_CLIENT_SECRET,
    redirectUri};
}

function checkAdmin(email) {
  if (!isAdmin(email)) throw new RequestError(403, 'FORBIDDEN', 'Use the Ecoological connection administrator account.');
}

export async function registerApp(email, id, secret) {
  checkAdmin(email);
  if (typeof id !== 'string' || typeof secret !== 'string' || !id.trim() || !secret.trim() || id.length > 1024 || secret.length > 4096) {
    throw new RequestError(400, 'BAD_CREDENTIAL_FIELDS', 'Enter the Client ID and Client Secret from SOS My Apps.');
  }
  await editRecord('connection', current => {
    if (current.tokens || process.env.SOS_CLIENT_SECRET || current.lease?.until > Date.now()) {
      throw new RequestError(409, 'ALREADY_CONFIGURED', 'This app already has a connection or a change in progress.');
    }
    return {...current, client: {id: id.trim(), secret: secret.trim()}, consent: null};
  });
}

export async function beginConsent(email, req, res) {
  checkAdmin(email);
  if (req.headers.host !== new URL(redirectUri).host) {
    throw new RequestError(409, 'CANONICAL_HOST_REQUIRED', 'Open Astra at ecoological-palletizing-app.vercel.app/astra/ to connect SOS.');
  }
  const browser = random(), state = random();
  const record = await editRecord('connection', current => {
    if (!client(current)) throw setupError();
    if (current.lease?.until > Date.now()) throw new RequestError(409, 'SOS_BUSY', 'Connection update in progress. Try again shortly.');
    return {...current, consent: {state: hash(state), browser: hash(browser), expires: Date.now() + 900000}};
  });
  const url = new URL('https://api.sosinventory.com/oauth2/authorize');
  // SOS accepts a per-request HTTPS redirect URI. Carry the one-time state in
  // that URI as well, because some implementations omit the OAuth state echo.
  url.search = new URLSearchParams({response_type: 'code', client_id: client(record).id, redirect_uri: callbackFor(state), state}).toString();
  res.setHeader('Set-Cookie', cookie(browser));
  return {authorizationUrl: url.toString()};
}

async function tokenRequest(form) {
  const response = await fetch('https://api.sosinventory.com/oauth2/token', {method: 'POST', redirect: 'error',
    headers: {'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json'},
    body: new URLSearchParams(form), signal: AbortSignal.timeout(10000)});
  const data = await response.json().catch(() => ({}));
  if (response.status === 400 || response.status === 401 || data.error === 'invalid_grant') throw authError();
  if (!response.ok || typeof data.access_token !== 'string' || !data.access_token ||
      typeof data.refresh_token !== 'string' || !data.refresh_token || !(Number(data.expires_in) > 0)) {
    throw new RequestError(502, 'SOS_UNAVAILABLE', 'SOS could not complete authorization. Try again from Astra settings.');
  }
  return {access: data.access_token, refresh: data.refresh_token, expires: Date.now() + Number(data.expires_in) * 1000};
}

async function storeExchange(ticket, form) {
  let tokens;
  try {
    tokens = await tokenRequest(form);
  } catch (error) {
    await editRecord('connection', current => {
      if (current.lease?.id !== ticket) return current;
      return {...current, lease: null, reauth: form.grant_type === 'refresh_token' && error.code === 'SOS_AUTH_REQUIRED' ? true : current.reauth};
    });
    throw error;
  }
  // Retain the already-exchanged token pair across retriable storage errors.
  for (let attempt = 0; ; attempt++) {
    try {
      await editRecord('connection', current => {
        if (current.lease?.id !== ticket) {
          if (current.tokens?.access === tokens.access) return current;
          throw new RequestError(409, 'SOS_BUSY', 'The connection changed. Retry from Astra.');
        }
        return {...current, tokens, reauth: false, lease: null};
      });
      return tokens.access;
    } catch (error) {
      if (attempt >= 2 || error.status === 409) throw error;
      await pause(200 * (attempt + 1));
    }
  }
}

export async function finishConsent(req, res) {
  const callback = new URL(req.url, redirectUri);
  // Allow providers that append "?code=" to an existing redirect query instead of "&code=".
  const query = callback.search.slice(1).replace(/^(flow=[\w-]{43})\?(code|error)=/, '$1&$2=');
  const params = new URLSearchParams(query);
  const browser = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  const echo = params.get('state'), flow = params.get('flow');
  const state = flow || echo;
  if (!browser || !state || req.headers.host !== new URL(redirectUri).host ||
      (flow !== null && echo !== null && flow !== echo) ||
      ['state','flow','code','error'].some(name => params.getAll(name).length > 1) ||
      !/^[\w-]{43}$/.test(browser) || !/^[\w-]{43}$/.test(state)) throw expired();
  const ticket = random();
  const code = params.get('code'), denied = params.has('error');
  if (!denied && (!code || code.length > 8192)) throw expired();
  const record = await editRecord('connection', current => {
    const c = current.consent;
    if (!c || c.expires < Date.now() || c.state !== hash(state) || c.browser !== hash(browser)) throw expired();
    if (current.lease?.until > Date.now()) throw new RequestError(409, 'SOS_BUSY', 'Connection update in progress.');
    return {...current, consent: null, lease: denied ? null : {id: ticket, until: Date.now() + 45000}};
  });
  res.setHeader('Set-Cookie', cookie(''));
  if (denied) return 'denied';
  const app = client(record);
  await storeExchange(ticket, {grant_type: 'authorization_code', client_id: app.id, client_secret: app.secret, code, redirect_uri: callbackFor(state)});
  return 'connected';
}

export async function accessToken(rejected) {
  if (process.env.SOS_ACCESS_TOKEN) {
    if (rejected === process.env.SOS_ACCESS_TOKEN) throw authError();
    return process.env.SOS_ACCESS_TOKEN;
  }
  if (!vaultReady()) throw setupError();
  const ticket = random();
  for (let attempt = 0; attempt < 18; attempt++) {
    const record = await connection();
    if (!record.tokens || record.reauth) throw (client(record) ? authError() : setupError());
    if (record.tokens.access !== rejected && record.tokens.expires > Date.now() + 7 * 86400000) return record.tokens.access;
    if (record.lease?.until > Date.now()) { await pause(450); continue; }
    const claimed = await editRecord('connection', current => {
      if (current.tokens?.access !== record.tokens.access || current.lease?.until > Date.now() || current.reauth) return current;
      return {...current, lease: {id: ticket, until: Date.now() + 45000}};
    });
    if (claimed.lease?.id === ticket) return storeExchange(ticket, {grant_type: 'refresh_token', refresh_token: claimed.tokens.refresh});
  }
  throw new RequestError(503, 'SOS_BUSY', 'SOS is renewing the connection. Try again in a moment.');
}
