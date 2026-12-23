import { createPrivateKey, sign, createHash, timingSafeEqual } from 'node:crypto';

// Give ForgeFlow a short-lived, read-only statement of what SOS has left
// to ship. No credentials, customer records or prices cross the app boundary.
export function attestOrder(order) {
  const key = process.env.FORGEFLOW_PALLET_SIGNING_KEY;
  if (!key || order.closed || order.archived) return null;
  const items = [];
  for (const line of order.lines) {
    if (line.kind === 'nonshipping' || !line.remaining) continue;
    const sku = (line.sku || line.name).trim().toUpperCase();
    if (!sku || !Number.isSafeInteger(line.remaining) || line.remaining < 1 ||
        !/^(|ea\.?|each|pc\.?|pcs\.?|pieces?|units?)$/i.test(line.uom.trim())) return null;
    items.push({sku, quantity: line.remaining});
  }
  if (!items.length) return null;
  const message = JSON.stringify({
    scope: 'forgeflow.pallet.v1', issued: Date.now(), id: order.id,
    po: order.customerPO, so: order.number, customer: order.customer, items
  });
  return signMessage(message, key);
}

export function shopRequest(req) {
  const expected = process.env.FORGEFLOW_PLAN_KEY_HASH;
  const key = req.headers['x-forgeflow-plan-key'];
  if (typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(expected || '')) return false;
  return timingSafeEqual(createHash('sha256').update(key).digest(), Buffer.from(expected, 'hex'));
}

export function signLayout(plan) {
  return signMessage(JSON.stringify({...plan, scope:'forgeflow.layout.v1', issued:Date.now()}), process.env.FORGEFLOW_PALLET_SIGNING_KEY);
}

function signMessage(message, key) {
  const privateKey = createPrivateKey({key: Buffer.from(key, 'base64'), format: 'der', type: 'pkcs8'});
  const signature = sign('sha256', Buffer.from(message), {key: privateKey, dsaEncoding: 'ieee-p1363'});
  return {message, signature: signature.toString('base64')};
}
