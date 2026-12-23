import React, { useState } from 'react';
import type { Box, Pallet } from '../types';
import { sosRequest } from './SosConnection';
import type { OrderDraft, OrderRow } from './AstraOrderInput';

const shop = 'https://forgeflow-shop.grant-evans.chatgpt.site';
const mode = new URLSearchParams(location.search).get('forgeflow');
export const paperworkMode = mode === 'paperwork';
export const fromForgeFlow = mode === '1' || paperworkMode;
type Proof = {message: string; signature: string};
export type ShipmentOrder = {
  id: string; customerPO: string; number: string; customer: string;
  proof: Proof | null; closed: boolean; archived: boolean;
};
type Props = {
  catalog: Box[];
  orders: ShipmentOrder[];
  setOrders: (orders: ShipmentOrder[]) => void;
  packingMode: 'individual' | 'bulk';
  setMode: (mode: 'individual' | 'bulk') => void;
  onContinue: (order: OrderDraft) => void;
};
const clean = (value: string) => value.trim().toUpperCase();
const button = 'rounded-lg border border-slate-300 px-4 py-3 font-semibold disabled:opacity-50';
const primary = 'rounded-lg bg-indigo-700 px-5 py-3 font-bold text-white disabled:opacity-50';

export function ShipmentOrders({catalog, orders, setOrders, packingMode, setMode, onContinue}: Props) {
  const [po, setPo] = useState('');
  const [matches, setMatches] = useState<ShipmentOrder[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const boxes = new Map(catalog.map(box => [clean(box.sku), box.sku]));
  const rows = orders.flatMap(order => JSON.parse(order.proof!.message).items as OrderRow[]);
  const missing = [...new Set(rows.filter(row => !boxes.has(row.sku)).map(row => row.sku))];

  function add(order: ShipmentOrder) {
    if (order.closed || order.archived) return setError('Choose an open sales order. Closed and archived orders cannot earn XP.');
    if (!order.proof) return setError('No verified open units. Check the quantities and units in SOS or use a reviewed manual plan in ForgeFlow.');
    if (orders.some(row => row.id === order.id || clean(row.customerPO) === clean(order.customerPO))) {
      return setError('This PO is already in the shipment.');
    }
    setOrders([...orders, order]);
    setPo('');
    setMatches([]);
    setError('');
  }

  async function lookup(event: React.FormEvent) {
    event.preventDefault();
    if (!po.trim() || busy) return;
    setBusy(true);
    setMatches([]);
    setError('');
    try {
      const result = await sosRequest<{orders: ShipmentOrder[]}>({action: 'shipment', po: po.trim()});
      const exact = result.orders.filter(order => clean(order.customerPO) === clean(po));
      if (!exact.length) setError('No exact customer PO match. Check the number, including leading zeros.');
      else if (exact.length === 1) add(exact[0]);
      else setMatches(exact);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not look up this PO.');
    } finally {
      setBusy(false);
    }
  }

  function proceed() {
    const totals = new Map<string, number>();
    for (const row of rows) {
      const sku = boxes.get(row.sku)!;
      totals.set(sku, (totals.get(sku) ?? 0) + row.quantity);
    }
    onContinue({
      items: Array.from(totals, ([sku, quantity]) => ({sku, quantity})),
      reference: {...orders[0], customerPO: orders.map(o=>o.customerPO).join(', '),
        number: orders.map(o=>o.number).join(', '), customer: [...new Set(orders.map(o=>o.customer))].join(', ')}
    });
  }

  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
    <form onSubmit={lookup} className="space-y-3">
      <label htmlFor="po-search" className="block text-xl font-bold">{orders.length ? 'Add another PO to this shipment' : 'Find a customer PO in SOS Inventory'}</label>
      <div className="flex flex-wrap gap-2">
        <input className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2" id="po-search"
          value={po} placeholder="Customer PO number" maxLength={160} autoComplete="off" disabled={busy}
          onChange={e => {setPo(e.target.value); setError(''); setMatches([]);}}/>
        <button type="submit" className={primary} disabled={busy || !po.trim()}>{busy ? 'Looking up…' : 'Look up PO'}</button>
      </div>
    </form>
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-900">{error}</p>}
    {!orders.length && <div className="border-t border-slate-200 pt-4">
      <a className="font-bold text-teal-800 underline" href="?forgeflow=paperwork">Plan from an order PDF or enter SKUs manually</a>
      <p className="mt-1 text-sm text-slate-600">ForgeFlow will ask for PO numbers and owner approval of the carton counts.</p>
    </div>}
    {matches.map(row => <button key={row.id} className={button} onClick={()=>add(row)}>
      SO {row.number} · {row.customer} · {row.closed || row.archived ? 'Closed' : 'Open'}
    </button>)}
    {orders.map(order => <article key={order.id} className="space-y-2 rounded-xl bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><strong>PO {order.customerPO} · SO {order.number}</strong><div>{order.customer}</div></div>
        <button className={button} disabled={busy} onClick={()=>setOrders(orders.filter(item=>item.id!==order.id))}>Remove</button>
      </div>
      <p>{(JSON.parse(order.proof!.message).items as OrderRow[]).map(i=>i.sku+' × '+i.quantity).join(' · ')}</p>
    </article>)}
    {missing.length>0 && <p role="alert" className="text-amber-900">Missing carton sizes for {missing.join(', ')}. Update Warehouse Admin or use a reviewed manual plan in ForgeFlow.</p>}
    {orders.length>0 && <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <strong>{rows.reduce((sum,row)=>sum+row.quantity,0)} open SKU units</strong>
        <select aria-label="Carton method" className={button} value={packingMode} onChange={e=>setMode(e.target.value as Props['packingMode'])}>
          <option value="individual">Individually boxed</option><option value="bulk">Consolidate into cartons</option>
        </select>
      </div>
      <button className={primary+' w-full'} disabled={!!missing.length || busy || !!po.trim()} onClick={proceed}>
        {packingMode==='bulk'?'Assign units to cartons':'Choose pallets'}
      </button>
    </>}
  </section>;
}

export function TransferPlan({orders, pallets, onPrint}: {orders: ShipmentOrder[]; pallets: Pallet[]; onPrint:()=>void}) {
  const [sent,setSent] = useState(false);
  const loads = pallets.map(pallet => {
    const cartons = pallet.items.filter(item => !item.itemType || item.itemType === 'box');
    const totals = new Map<string, number>();
    for (const item of cartons) {
      const box = item.box as Box;
      for (const row of box.contents?.length ? box.contents : [{sku:box.sku,quantity:1}]) {
        const sku = clean(row.sku);
        totals.set(sku, (totals.get(sku) ?? 0) + row.quantity);
      }
    }
    return {size: pallet.dimensions.length+' × '+pallet.dimensions.width+' in', limit: cartons.length,
      items: Array.from(totals, ([sku,quantity]) => ({sku,quantity}))};
  });
  function transfer() {
    const host = window.parent === window ? window.opener : window.parent;
    if (!host || host.closed) return;
    if (paperworkMode) {
      host.postMessage({type:'forgeflow.paperwork.v1', pallets:loads.map(({size,limit})=>({size,limit}))}, shop);
    } else {
      host.postMessage({type:'forgeflow.pallet.v1', proofs:orders.map(o=>o.proof), pallets:loads}, shop);
    }
    setSent(true);
  }
  return <div className="mx-auto mb-4 flex max-w-5xl flex-wrap items-center gap-3 rounded-xl border border-teal-300 bg-teal-50 p-4 text-teal-950">
    <strong className="mr-auto">{loads.map((p,i)=>'Pallet '+(i+1)+' · '+p.limit+' boxes').join(' / ')}</strong>
    <button className={button} onClick={onPrint}>Download paperwork</button>
    <button className={primary} disabled={(!paperworkMode && !orders.length) || !loads.length} onClick={transfer}>
      {sent?'Send again to ForgeFlow':'Use in ForgeFlow'}
    </button>
  </div>;
}
