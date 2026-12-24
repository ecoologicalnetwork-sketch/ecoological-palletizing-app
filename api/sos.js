import { attestOrder, shopRequest } from '../pallet-perfect (3)/server/forgeflow.js';
import { requireStaff, RequestError } from '../pallet-perfect (3)/server/astra-access.js';
import { beginConsent, finishConsent, registerApp, returnPath, status } from '../pallet-perfect (3)/server/astra-sos-auth.js';
import { lookupOrders, sosGet } from '../pallet-perfect (3)/server/astra-orders.js';

// Only the shared shop service can read the open queue. Keep pricing, address,
// contact information and billing fields entirely outside the station API.
async function openShopOrders() {
  const incomplete = () => new RequestError(502, 'INCOMPLETE_QUEUE', 'SOS returned a partial order list. Refresh again.');
  const orders = new Map();
  const itemIds = new Set();
  let total;
  for (let start = 1; ; ) {
    const page = await sosGet('salesorder', {
      status: 'open', archived: 'no', start: String(start), maxresults: '200'
    });
    const rows = page.data;
    if (!Array.isArray(rows)) throw incomplete();
    if (page.totalCount != null) {
      const count = Number(page.totalCount);
      if (!Number.isSafeInteger(count) || count < 0 || (total != null && count !== total)) throw incomplete();
      total = count;
    }
    for (const order of rows) {
      const id = String(order?.id ?? '');
      if (!id || orders.has(id) || order.summaryOnly || !Array.isArray(order.lines)) throw incomplete();
      const status = [order.orderStage?.name ?? order.orderStage, order.statusMessage, order.status].join(' ');
      const inactive = order.closed || order.archived || order.voided || order.cancelled || order.canceled ||
        /\b(cancel(?:l?ed|lation)?|void(?:ed)?|closed|fully shipped|shipped in full)\b/i.test(status);
      orders.set(id, inactive ? null : order);
      if (inactive) continue;
      for (const line of order.lines) {
        if (line.item?.id && Number(line.quantity) > Number(line.shipped ?? 0)) itemIds.add(String(line.item.id));
      }
    }
    start += rows.length;
    if (total != null ? orders.size === total : rows.length < 200) break;
    if (!rows.length || orders.size > (total ?? 10000)) throw incomplete();
  }

  const items = new Map();
  const ids = [...itemIds];
  for (let i = 0; i < ids.length; i += 100) {
    const result = await sosGet('item', {ids: ids.slice(i, i + 100).join(','), maxresults: '200'});
    if (!Array.isArray(result.data)) throw incomplete();
    for (const item of result.data) items.set(String(item.id), item);
  }
  const shipping = [];
  for (const [id, order] of orders) {
    if (!order) continue;
    const lines = [];
    const seen = new Set();
    let hold = false;
    for (const line of order.lines) {
      if (line.cancelled || line.canceled || line.closed || line.voided) continue;
      const ordered = Number(line.quantity);
      const shipped = Number(line.shipped ?? 0);
      if (!Number.isFinite(ordered) || !Number.isFinite(shipped)) throw incomplete();
      if (ordered <= shipped) continue;
      const item = items.get(String(line.item?.id));
      if (/^(service|labor|overhead|category|expense|discount|shipping|comment)$/i.test(item?.type ?? '')) continue;
      const sku = String(item?.sku ?? '').trim().toUpperCase();
      const lineId = String(line.id ?? '');
      const uom = String(line.uom?.name ?? '').trim();
      if (!sku || !lineId || seen.has(lineId) || !Number.isSafeInteger(ordered) ||
          !Number.isSafeInteger(shipped) || shipped < 0 || !/^(ea\.?|each|pc\.?|pcs\.?|pieces?|units?)?$/i.test(uom)) {
        hold = true;
        continue;
      }
      seen.add(lineId);
      lines.push({id: lineId, itemId: String(item.id), sku, ordered, shipped,
        description: String(line.description || item.name || '').trim().slice(0, 350)});
    }
    if (!lines.length && !hold) continue;
    shipping.push({id, so: String(order.number ?? ''), po: String(order.customerPO ?? '').trim(),
      date: String(order.date ?? '').slice(0, 10), customer: String(order.customer?.name ?? '').slice(0, 120),
      hold: hold || /\b(?:on hold|hold|do not ship)\b/i.test(String(order.orderStage?.name || '') + ' ' + String(order.statusMessage || '')),
      lines});
  }
  return {orders: shipping, openCount: orders.size, complete: true};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method === 'GET') {
    let result;
    try {
      result = await finishConsent(req, res);
    } catch (error) {
      result = error.code === 'SESSION_EXPIRED' ? 'expired' : 'failed';
    }
    res.setHeader('Location', returnPath + '?sos=' + result);
    return res.status(303).end();
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({code: 'METHOD_NOT_ALLOWED', error: 'Use the Palletizer SOS lookup form.'});
  }
  try {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); }
      catch { throw new RequestError(400, 'BAD_REQUEST', 'Use the Palletizer SOS lookup form.'); }
    }
    if (body?.action === 'shopOrders') {
      if (!shopRequest(req)) throw new RequestError(403, 'SHOP_REQUIRED', 'Shop access required.');
      return res.status(200).json(await openShopOrders());
    }
    const shop = body?.action === 'shipment' && shopRequest(req);
    const {email} = shop ? {email: ''} : await requireStaff(req);
    switch (body?.action) {
      case 'shipment': {
        const orders = await lookupOrders(body.po);
        return res.status(200).json({orders: orders.map(order => ({
          id: order.id, number: order.number, customerPO: order.customerPO, customer: order.customer,
          closed: order.closed, archived: order.archived, proof: attestOrder(order)
        }))});
      }
      case 'lookup': return res.status(200).json({orders: await lookupOrders(body.po)});
      case 'status': return res.status(200).json(await status(email));
      case 'connect': return res.status(200).json(await beginConsent(email, req, res));
      case 'register':
        await registerApp(email, body.clientId, body.clientSecret);
        return res.status(200).json(await status(email));
      default: throw new RequestError(400, 'BAD_REQUEST', 'Unknown SOS lookup action.');
    }
  } catch (error) {
    if (error instanceof RequestError) return res.status(error.status).json({code: error.code, error: error.message});
    return res.status(503).json({code: 'SOS_UNAVAILABLE', error: 'The SOS connection service is temporarily unavailable. Try again in a moment.'});
  }
}
