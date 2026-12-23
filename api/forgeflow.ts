import { shopRequest, signLayout } from '../pallet-perfect (3)/server/forgeflow.js';
import { packPallets, inspectPallet } from '../pallet-perfect (3)/astra/src/lib/packing-logic.js';
import type { Box, PalletBase, SOSConfig, Pallet } from '../pallet-perfect (3)/astra/src/types.js';

type LayoutRequest = {
  units: {box: Box; quantity: number}[];
  bases: PalletBase[];
  chosen: string[];
  config: SOSConfig;
  // Created by the ForgeFlow server after validating the signed SOS quantities.
  shipment: {orders: unknown[]; rows: unknown[]; review: string[]; revision:string};
};

export function planShipment({units, bases, chosen, config, shipment}: LayoutRequest) {
  const {maxPalletHeight, maxPalletWidth, maxPalletLength, minSupportOverlap} = config;
  const limits = [maxPalletHeight, maxPalletWidth, maxPalletLength, minSupportOverlap] as const;
  const expected = units.reduce((sum, line) => sum + line.quantity, 0);
  const pack = (selected: PalletBase[]) => {
    const layout = packPallets(units, selected, ...limits);
    if (!layout.length || layout.some(p => !p.items.length) ||
        layout.reduce((total,p) => total+p.items.length,0) !== expected) {
      throw Error('The layout does not cover every planned carton.');
    }
    for (const p of layout) {
      const inspection = inspectPallet(p, ...limits);
      if (!inspection.valid) throw Error(inspection.issues.join(' '));
    }
    return layout;
  };
  const area = (base:PalletBase) => base.dimensions.width * base.dimensions.length;
  let best: {base:PalletBase; layout:Pallet[]} | undefined;
  let failure = 'Choose a valid pallet size.';
  for (const base of [...bases].sort((a,b)=>area(a)-area(b))) {
    try {
      const layout = pack([base]);
      if (!best || layout.length < best.layout.length) best = {base, layout};
      if (layout.length === 1) break;
    } catch (error) {
      if (error instanceof Error) failure = error.message;
    }
  }
  if (!best) throw Error(failure);
  const selected = chosen.map(id => {
    const base = bases.find(b => b.id === id);
    if (!base) throw Error('Choose a current pallet size.');
    return base;
  });
  const layout = selected.some(b=>b.id!==best!.base.id) ? pack(selected) : best.layout;
  if (layout.length > 100) throw Error('Split the shipment into smaller orders.');
  const recommended = best.layout.length;
  const review = [...shipment.review];
  if (layout.length > recommended) review.push('Palletizer recommends ' + recommended + ' pallets. The selected sizes need ' + layout.length + '.');
  return {...shipment, review, recommended, recommendedSize:best.base.id, height:maxPalletHeight, layout};
}

export default function handler(req, res) {
  res.setHeader('Cache-Control','private, no-store');
  if (req.method !== 'POST' || !shopRequest(req)) return res.status(403).json({error:'Open this shipment in ForgeFlow.'});
  try {
    const plan = planShipment(typeof req.body === 'string' ? JSON.parse(req.body) : req.body);
    return res.status(200).json({proof:signLayout(plan)});
  } catch (error) {
    return res.status(422).json({error: error instanceof Error ? error.message : 'Check the pallet layout.'});
  }
}
