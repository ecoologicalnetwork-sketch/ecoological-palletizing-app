import React, { useEffect, useState } from 'react';
import { PalletViewer } from './PalletViewer';
import { downloadManifest } from './Manifest';
import type { Pallet } from '../types';
import type { OrderDraft } from './AstraOrderInput';

export const shopOrigin = 'https://forgeflow-shop.grant-evans.chatgpt.site';
type View = {
  pallets: Pallet[];
  counts: number[];
  focus: number;
  height?: number;
  reference: NonNullable<OrderDraft['reference']>;
};

// This display has no account access. Only the authenticated parent supplies a build.
export default function ShopLayout() {
  const [view, setView] = useState<View>();
  const [full,setFull] = useState(false);
  useEffect(() => {
    function receive(event:MessageEvent) {
      if (event.origin !== shopOrigin || event.source !== window.parent ||
          event.data?.type !== 'forgeflow.display.v1') return;
      const value:View = event.data.view;
      if (!value?.pallets?.[value.focus]?.items?.length) return;
      setView(value);
    }
    window.addEventListener('message',receive);
    window.parent.postMessage({type:'forgeflow.ready.v1'}, shopOrigin);
    return () => window.removeEventListener('message',receive);
  },[]);
  if (!view) return <p className="p-6">Open a pallet in ForgeFlow to display its layout.</p>;
  const {pallets, focus, counts, height, reference} = view;
  const preview = pallets.map((p,index)=>({...p,
    items:p.items.map((item,i)=>({...item,isScanned:i<counts[index]}))
  }));
  return <div className="flex h-screen flex-col bg-white">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
      <button className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-800" onClick={()=>setFull(!full)}>
        {full?'Show current layer':'Show full build'}
      </button>
      <button className="rounded-lg bg-teal-800 px-4 py-2 font-bold text-white"
        onClick={()=>downloadManifest(pallets,reference.number,{reference})}>Download paperwork</button>
    </div>
    <div className="relative min-h-0 flex-1">
      <PalletViewer focusOnLoad pallets={preview} activePalletIdx={focus} showFullBuild={full} maxPalletHeight={height}/>
    </div>
  </div>;
}
