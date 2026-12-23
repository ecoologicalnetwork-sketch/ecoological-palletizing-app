import { pause, RequestError } from './astra-access.js';
import { accessToken } from './astra-sos-auth.js';
import { waitForSlot } from './astra-vault.js';

const base = 'https://api.sosinventory.com/api/v2/';
const incomplete = () => new RequestError(502, 'SOS_INCOMPLETE', 'SOS returned incomplete order data. Try again, or compare the order in SOS.');

export async function sosGet(path, query) {
  const url = new URL(path, base);
  if (query) url.search = new URLSearchParams(query).toString();
  let token = await accessToken(), renewed = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    await waitForSlot();
    const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: {Authorization: 'Bearer ' + token, Accept: 'application/json'}});
    const payload = await response.json().catch(() => null);
    const message = String(payload?.message || payload?.error_description || '');
    if (response.status === 429 || /throttl|rate.limit/i.test(message)) {
      if (attempt < 3) {
        const retryAfter = Number(response.headers.get('retry-after')) || 0;
        if (retryAfter > 8) throw new RequestError(429, 'SOS_BUSY', 'SOS is busy. Try again in ' + retryAfter + ' seconds.');
        await pause(Math.max((attempt + 1) * 750, retryAfter * 1000) + Math.random() * 350);
        continue;
      }
      throw new RequestError(429, 'SOS_BUSY', 'SOS is receiving too many requests. Try the PO again in a moment.');
    }
    if (response.status === 401 || /invalid.{0,12}token|token.{0,12}expired/i.test(message)) {
      if (renewed) throw new RequestError(409, 'SOS_AUTH_REQUIRED', 'SOS rejected the connection. Reconnect from Astra settings.');
      token = await accessToken(token);
      renewed = true;
      continue;
    }
    if (response.status === 403 || /permission|access denied/i.test(message)) {
      throw new RequestError(403, 'SOS_PERMISSION_REQUIRED', 'The connected SOS user needs permission to read sales orders and items.');
    }
    if (!response.ok || !payload || (payload.status && String(payload.status).toLowerCase() !== 'ok')) {
      throw new RequestError(502, 'SOS_UNAVAILABLE', 'SOS could not complete this lookup. Try the PO again in a moment.');
    }
    return payload;
  }
  throw new RequestError(503, 'SOS_BUSY', 'Try the PO again in a moment.');
}

function identifier(value) {
  return /^\d+$/.test(String(value)) ? String(value) : '';
}

const normalize = value => String(value ?? '').trim().toUpperCase();

export async function lookupOrders(po, read = sosGet) {
  if (typeof po !== 'string' || !po.trim() || po.length > 160 || /[\u0000-\u001f]/.test(po)) {
    throw new RequestError(400, 'BAD_PO', 'Enter the customer PO number as it appears on the sales order.');
  }
  const exact = normalize(po);
  const orders = new Map();
  let start = 1;
  for (;;) {
    const page = await read('salesorder', {query: po.trim(), start: String(start), maxresults: '200'});
    const rows = page.data;
    if (!Array.isArray(rows)) throw incomplete();
    for (const row of rows) {
      // A summary can omit the PO field. Fetch that record before deciding
      // whether its text-search hit matches the customer's actual PO.
      if (!(row?.summaryOnly && row.customerPO == null) && normalize(row?.customerPO) !== exact) continue;
      const id = identifier(row.id);
      if (!id) throw incomplete();
      let order = row;
      if (row.summaryOnly || !Array.isArray(row.lines)) {
        const reply = await read('salesorder/' + id);
        const detail = reply.data ?? reply;
        order = Array.isArray(detail) ? detail[0] : detail;
      }
      if (identifier(order?.id) !== id || !Array.isArray(order?.lines)) throw incomplete();
      if (normalize(order.customerPO) === exact) orders.set(id, order);
    }
    start += rows.length;
    if (!rows.length && start <= Number(page.totalCount)) throw incomplete();
    if (!rows.length || (Number.isFinite(Number(page.totalCount)) && page.totalCount != null
      ? start > Number(page.totalCount) : rows.length < 200)) break;
    if (start > 4000) throw new RequestError(422, 'TOO_MANY_MATCHES', 'This PO matches too many SOS records. Confirm the full PO or use the sales-order PDF.');
  }
  const ids = new Set();
  for (const order of orders.values()) {
    for (const line of order.lines) {
      if (identifier(line.item?.id)) ids.add(identifier(line.item.id));
    }
  }
  const items = new Map(), list = [...ids];
  for (let i = 0; i < list.length; i += 100) {
    const page = await read('item', {ids: list.slice(i, i + 100).join(','), maxresults: '200'});
    if (!Array.isArray(page.data)) throw incomplete();
    for (const item of page.data) items.set(identifier(item.id), item);
  }
  return [...orders.values()].map(order => ({
    id: String(order.id), number: String(order.number ?? ''), customerPO: String(order.customerPO),
    customer: String(order.customer?.name ?? ''), closed: Boolean(order.closed), archived: Boolean(order.archived),
    lines: order.lines.map((line, index) => {
      const item = items.get(identifier(line.item?.id));
      const sku = String(item?.sku || '').trim();
      const nonshipping = ['SERVICE', 'LABOR', 'OVERHEAD', 'CATEGORY', 'EXPENSE'].includes(normalize(item?.type));
      const ordered = Number(line.quantity), shipped = Number(line.shipped ?? 0);
      if (line.quantity == null || !Number.isFinite(ordered) || !Number.isFinite(shipped)) throw incomplete();
      return {id: String(line.id ?? index), sku, name: String(item?.name || line.item?.name || line.description || 'Unidentified order line'),
        ordered, shipped, remaining: order.closed || order.archived ? 0 : Math.max(0, ordered - shipped),
        uom: String(line.uom?.name || ''), kind: nonshipping ? 'nonshipping' : (sku ? 'item' : 'unmapped')};
    }),
  }));
}
