import { verify } from 'node:crypto';

const projectId = 'gen-lang-client-0623350475';
const certificatesUrl = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let certificates = {};
let validUntil = 0;

export class RequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function emailList(value) {
  return String(value || '').toLowerCase().split(',').map(part => part.trim()).filter(Boolean);
}

export function isAdmin(email) {
  return emailList(process.env.SOS_ADMIN_EMAILS || 'ecoologicalnetwork@gmail.com,carol.evans@ecoological.com').includes(email);
}

export async function requireStaff(request) {
  const token = /^Bearer ([\w.-]+)$/i.exec(request.headers.authorization || '')?.[1];
  const unauthorized = () => new RequestError(401, 'UNAUTHORIZED', 'Sign in to Palletizer with your shop Google account.');
  if (!token || token.length > 12000) throw unauthorized();
  const parts = token.split('.');
  let header, claims;
  try {
    if (parts.length !== 3) throw new Error();
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  } catch {
    throw unauthorized();
  }
  const now = Date.now() / 1000;
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string' ||
      claims?.aud !== projectId || claims.iss !== 'https://securetoken.google.com/' + projectId ||
      typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128 ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 30 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now + 30) throw unauthorized();
  if (Date.now() >= validUntil) {
    const response = await fetch(certificatesUrl, {signal: AbortSignal.timeout(8000), redirect: 'error'});
    if (!response.ok) throw new RequestError(503, 'AUTH_UNAVAILABLE', 'Google sign-in verification is temporarily unavailable.');
    certificates = await response.json();
    const cacheSeconds = Number(/max-age=(\d+)/i.exec(response.headers.get('cache-control') || '')?.[1] ?? 300);
    validUntil = Date.now() + cacheSeconds * 1000;
  }
  const key = Object.hasOwn(certificates, header.kid) && certificates[header.kid];
  if (!key || !verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'))) throw unauthorized();
  const email = String(claims.email || '').trim().toLowerCase();
  const staff = email.endsWith('@ecoological.com') || isAdmin(email) ||
    emailList(process.env.SOS_STAFF_EMAILS || 'ecoologicalnetwork@gmail.com,ecoologicalnetwork3@gmail.com').includes(email);
  if (!staff || claims.email_verified !== true || claims.firebase?.sign_in_provider !== 'google.com') {
    throw new RequestError(403, 'FORBIDDEN', 'Use an authorized Ecoological Google account for sales-order access.');
  }
  return {email, uid: claims.sub};
}
