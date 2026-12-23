import { attestOrder, shopRequest } from '../pallet-perfect (3)/server/forgeflow.js';
import { requireStaff, RequestError } from '../pallet-perfect (3)/server/astra-access.js';
import { beginConsent, finishConsent, registerApp, returnPath, status } from '../pallet-perfect (3)/server/astra-sos-auth.js';
import { lookupOrders } from '../pallet-perfect (3)/server/astra-orders.js';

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
    // The shop integration can only look up remaining units for an exact PO.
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
