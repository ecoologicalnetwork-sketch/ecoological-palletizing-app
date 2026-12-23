import React, { useEffect, useMemo, useState } from 'react';
import { Box } from '../types';
import { SosConnection, sosRequest, SosRequestError } from './SosConnection';

export type OrderRow = { sku: string; quantity: number };
export type OrderReference = { id: string; number: string; customer: string; customerPO: string; closed?: boolean; archived?: boolean; historicalPlan?: boolean };
export type OrderDraft = { items: OrderRow[]; reference: OrderReference | null; review?: ReviewLine[] };
type SalesLine = {
  id: string; sku: string; name: string; ordered: number; shipped: number; remaining: number; uom: string;
  kind: 'item' | 'nonshipping' | 'unmapped';
};
type SosOrder = OrderReference & { lines: SalesLine[] };
type ReviewLine = {
  key: string; sourceSku: string; name: string; sku: string; qty: string; include: boolean;
  source?: SalesLine;
};
type Props = {
  boxLibrary: Box[]; initial: OrderDraft; onNext: (order: OrderDraft) => void;
  packingMode: 'individual' | 'bulk'; onPackingModeChange: (mode: 'individual' | 'bulk') => void;
  Uploader: React.ComponentType<{ onScan: (items: OrderRow[]) => void; onCancel: () => void }>;
};

const field = 'rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
const button = 'rounded border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-indigo-400 disabled:opacity-50';
const primary = 'rounded bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50';
const normalize = (value: string) => value.trim().toUpperCase();
const unitEach = (uom: string) => /^(|ea\.?|each|pc\.?|pcs\.?|pieces?|units?)$/i.test(uom.trim());
const newKey = () => crypto.randomUUID();
const exceedsAvailable = (row: ReviewLine, historical: boolean) => {
  if (!row.source || !unitEach(row.source.uom)) return false;
  const limit = historical ? row.source.ordered : row.source.remaining;
  return Number.isSafeInteger(limit) && Number(row.qty) > limit;
};

function importedLine(item: OrderRow, findSku: (sku: string) => string): ReviewLine {
  return { key: newKey(), sourceSku: item.sku, name: '', sku: findSku(item.sku), qty: String(item.quantity), include: true };
}

export function AstraOrderInput({ boxLibrary, initial, onNext, packingMode, onPackingModeChange, Uploader }: Props) {
  const catalog = useMemo(() => new Map(boxLibrary.map(box => [normalize(box.sku), box.sku])), [boxLibrary]);
  const findSku = (sku: string) => catalog.get(normalize(sku)) ?? '';
  const paperwork = new URLSearchParams(location.search).get('forgeflow') === 'paperwork';
  const [mode, setMode] = useState<'start' | 'pdf' | 'review'>(initial.review?.length || initial.items.length ? 'review' : 'start');
  const [reference, setReference] = useState<OrderReference | null>(initial.reference);
  const [rows, setRows] = useState<ReviewLine[]>(() => initial.review ?? initial.items.map(item => importedLine(item, findSku)));
  const [po, setPo] = useState(initial.reference?.customerPO ?? '');
  const [matches, setMatches] = useState<SosOrder[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showConnection, setShowConnection] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get('sos');
    if (!['connected','denied','expired','failed'].includes(result ?? '')) return;
    setNotice(result === 'connected' ? 'SOS Inventory is connected. Enter a customer PO to look up an order.' : '');
    if (result !== 'connected') {
      setError(result === 'denied' ? 'SOS authorization was declined.' : result === 'expired' ? 'SOS authorization expired. Start authorization again.' : 'SOS authorization could not be completed.');
      setShowConnection(true);
    }
    url.searchParams.delete('sos');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, []);

  const openOrder = (order: SosOrder) => {
    setReference({ id: order.id, number: order.number, customer: order.customer, customerPO: order.customerPO, closed: order.closed, archived: order.archived });
    setRows(order.lines.map(line => ({
      key: newKey(), sourceSku: line.sku, name: line.name, sku: findSku(line.sku || line.name),
      qty: unitEach(line.uom) && Number.isSafeInteger(line.remaining) ? String(line.remaining) : '',
      include: line.kind !== 'nonshipping' && line.remaining > 0, source: line,
    })));
    setError('');
    setMode('review');
  };

  const lookup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !po.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    setMatches([]);
    setShowConnection(false);
    try {
      const result = await sosRequest<{ orders: SosOrder[] }>({ action: 'lookup', po: po.trim() });
      const exact = result.orders.filter(order => normalize(order.customerPO) === normalize(po));
      if (exact.length === 1) openOrder(exact[0]);
      else if (exact.length) setMatches(exact);
      else setError('No sales order matches customer PO “' + po.trim() + '”. Check the number, including any leading zeros.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sales order lookup failed.');
      setShowConnection(cause instanceof SosRequestError && ['SOS_AUTH_REQUIRED','SOS_SETUP_REQUIRED'].includes(cause.code));
    } finally {
      setBusy(false);
    }
  };

  const openManual = (items: OrderRow[]) => {
    setRows(items.map(item => importedLine(item, findSku)));
    setReference(null);
    setError('');
    setMode('review');
  };
  const loadSample = () => {
    const preferred = ['SH-BR-002', 'GU1001', 'SH-SM-004', 'MGT02'].map(findSku).filter(Boolean);
    const skus = Array.from(new Set([...preferred, ...catalog.values()])).slice(0, 4);
    openManual(skus.map(sku => ({ sku, quantity: 1 })));
  };
  const update = (key: string, change: Partial<ReviewLine>) => setRows(current => current.map(row => row.key === key ? { ...row, ...change } : row));
  const historical = Boolean(reference?.historicalPlan);
  const toggleHistorical = () => {
    if (!reference) return;
    setReference({ ...reference, historicalPlan: !historical });
    setRows(current => current.map(row => {
      if (!row.source) return row;
      const qty = historical ? row.source.remaining : row.source.ordered;
      return { ...row, include: row.source.kind !== 'nonshipping' && qty > 0, qty: unitEach(row.source.uom) && Number.isSafeInteger(qty) ? String(qty) : '' };
    }));
  };
  const included = rows.filter(row => row.include);
  const closedForShipping = (reference?.closed || reference?.archived) && !historical;
  const unresolved = closedForShipping || included.some(row => !catalog.has(normalize(row.sku)) || !Number.isSafeInteger(Number(row.qty)) || Number(row.qty) <= 0 || exceedsAvailable(row, historical));
  const submit = () => {
    if (unresolved || !included.length) return;
    const totals = new Map<string, number>();
    for (const row of included) totals.set(row.sku, (totals.get(row.sku) ?? 0) + Number(row.qty));
    onNext({ items: Array.from(totals, ([sku, quantity]) => ({ sku, quantity })), reference, review: rows });
  };

  if (mode === 'pdf') return <Uploader onCancel={() => setMode('start')} onScan={openManual} />;

  if (mode === 'start') return (
    <section className="space-y-6 rounded border border-slate-200 bg-white p-6 shadow-sm">
      {!paperwork && <form className="space-y-3" onSubmit={lookup}>
        <label htmlFor="astra-po" className="block text-xl font-bold text-slate-900">Find a sales order</label>
        <div className="flex flex-wrap gap-2">
          <input id="astra-po" className={field + ' min-w-0 flex-1'} placeholder="Customer PO number" value={po} disabled={busy} autoComplete="off"
            onChange={e => { setPo(e.target.value); setMatches([]); setError(''); setNotice(''); }} />
          <button type="submit" className={primary} disabled={busy || !po.trim()}>{busy ? 'Looking up…' : 'Look up PO'}</button>
        </div>
      </form>}
      {notice && <p className="text-sm text-emerald-700" role="status">{notice}</p>}
      {error && <p className="rounded bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      {matches.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold">Choose the matching sales order</h3>
          {matches.map(order => <button type="button" key={order.id} className={button + ' block w-full text-left'} onClick={() => openOrder(order)}>
            SO {order.number} · {order.customer} <span className="font-normal">· PO {order.customerPO}</span>
          </button>)}
        </div>
      )}
      {showConnection && <SosConnection />}
      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
        <button type="button" className={button} disabled={busy} onClick={() => setMode('pdf')}>Upload sales-order PDF or image</button>
        <button type="button" className={button} disabled={busy} onClick={() => openManual([])}>Enter items manually</button>
        {!paperwork && <button type="button" className={button} disabled={busy || !boxLibrary.length} onClick={loadSample}>Try a sample order</button>}
      </div>
    </section>
  );

  return (
    <section className="space-y-4 rounded border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">Review shipping quantities</h2>
          {reference && <p className="text-sm text-slate-600">{reference.customer} · SO {reference.number} · PO {reference.customerPO}{reference.archived ? ' · Archived' : reference.closed ? ' · Closed' : ''}</p>}
        </div>
        <button type="button" className={button} onClick={() => setMode('start')}>Change order</button>
      </div>
      {reference && (reference.closed || reference.archived || (rows.length && rows.every(row => !row.source || row.source.kind === 'nonshipping' || row.source.remaining <= 0))) ? (
        <div className="space-y-2 rounded bg-amber-50 p-3 text-sm text-amber-900">
          <p>{historical ? 'Historical plan using the original ordered quantities.' : 'This order has no open shipment to plan. You can recreate its original pallet for comparison.'}</p>
          <button type="button" className={button} onClick={toggleHistorical}>{historical ? 'Return to remaining quantities' : 'Plan original order'}</button>
        </div>
      ) : null}
      {rows.map((row, index) => (
        <div key={row.key} className={'space-y-2 rounded border p-3 ' + (row.include ? 'border-slate-200' : 'border-slate-200 bg-slate-50')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-sm">{row.sourceSku || row.name || 'Item ' + (index + 1)}</strong>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={row.include} onChange={e => update(row.key, { include: e.target.checked })} /> Ship this line
            </label>
          </div>
          {row.name && row.name !== row.sourceSku && <p className="text-sm text-slate-600">{row.name}</p>}
          {row.source && <p className="text-sm text-slate-600">
            Ordered {row.source.ordered} · Shipped {row.source.shipped} · Remaining {row.source.remaining}
            {row.source.uom ? ' ' + row.source.uom : ''}{row.source.kind === 'nonshipping' ? ' · Non-shipping line' : ''}
          </p>}
          {row.include && <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-0 flex-1 text-sm">Carton SKU
                <select className={field + ' mt-1 block w-full'} value={row.sku} onChange={e => update(row.key, { sku: e.target.value })}>
                  <option value="">Choose a catalog SKU</option>
                  {boxLibrary.map(box => <option key={box.sku} value={box.sku}>{box.sku} — {box.name}</option>)}
                </select>
              </label>
              <label className="text-sm">Units shipping
                <input className={field + ' mt-1 block w-24'} type="number" min="1" step="1" value={row.qty}
                  onChange={e => update(row.key, { qty: e.target.value })} />
              </label>
            </div>
            {!row.sku && <p className="text-sm text-amber-800">Choose the matching carton SKU or clear “Ship this line”.</p>}
            {exceedsAvailable(row, historical) && <p className="text-sm text-rose-700">{historical ? 'This exceeds the original order quantity.' : 'This exceeds the remaining units on the sales order.'}</p>}
            {row.source && (!unitEach(row.source.uom) || !Number.isSafeInteger(row.source.remaining)) && <p className="text-sm text-amber-800">Confirm the number of individual units shipping for this order quantity.</p>}
          </>}
        </div>
      ))}
      {!rows.length && <p className="text-sm text-slate-600">No lines are available. Add a shipping SKU to continue.</p>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <button type="button" className={button} disabled={!boxLibrary.length} onClick={() => setRows(current => [...current, importedLine({ sku: '', quantity: 1 }, findSku)])}>Add SKU</button>
        <label className="text-sm">Packing method
          <select className={field + ' ml-2'} value={packingMode} onChange={e => onPackingModeChange(e.target.value as 'individual' | 'bulk')}>
            <option value="individual">Individually boxed</option><option value="bulk">Consolidate into cartons</option>
          </select>
        </label>
      </div>
      {!boxLibrary.length && <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">Add carton SKUs in Warehouse Admin before building a pallet.</p>}
      <button type="button" className={primary + ' w-full'} disabled={!included.length || unresolved} onClick={submit}>
        {packingMode === 'bulk' ? 'Assign units to cartons' : 'Choose pallets'}
      </button>
    </section>
  );
}
