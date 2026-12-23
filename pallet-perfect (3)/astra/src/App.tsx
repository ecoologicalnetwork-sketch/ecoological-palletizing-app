/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import ShopLayout, { shopOrigin } from './components/ShopLayout';
import { PackingDashboard } from './components/PackingDashboard';
import { AdminPanel } from './components/AdminPanel';
import { 
  auth, 
  signIn, 
  fetchBoxLibrary, 
  fetchPalletLibrary, 
  fetchSOSConfig,
  fetchStandardBoxLibrary
} from '../../src/lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Box, PalletBase, SOSConfig, StandardBox } from './types';
import { LogIn, Lock } from 'lucide-react';

type AstraSettings = { boxes?: Box[]; pallets?: PalletBase[]; standardBoxes?: StandardBox[]; config?: SOSConfig };
const defaultConstraints: SOSConfig = { maxPalletHeight: 92, minSupportOverlap: 55 };
const storageKey = (uid: string) => 'palletizer-astra.settings.v1.' + uid;

function getLocalSettings(uid: string): AstraSettings {
  const value = localStorage.getItem(storageKey(uid));
  return value ? JSON.parse(value) : {};
}

function packingConstraints(source: SOSConfig): SOSConfig {
  const { maxPalletHeight, minSupportOverlap, maxPalletWidth, maxPalletLength } = source;
  return { maxPalletHeight, minSupportOverlap, maxPalletWidth, maxPalletLength };
}

const shopMode = new URLSearchParams(location.search).get('forgeflow');
export default function App() {
  if (shopMode === 'display') return <ShopLayout/>;
  return <Warehouse/>;
}

function Warehouse() {
  const [catalogSent,setCatalogSent] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loginError, setLoginError] = useState('');
  const [reload, setReload] = useState(0);
  const [isAdminOpen, setAdminOpen] = useState(new URLSearchParams(location.search).get('setup') === 'sos');
  const [boxLibrary, setBoxLibrary] = useState<Box[]>([]);
  const [palletLibrary, setPalletLibrary] = useState<PalletBase[]>([]);
  const [standardBoxLibrary, setStandardBoxLibrary] = useState<StandardBox[]>([]);
  const [sosConfig, setSosConfig] = useState<SOSConfig>(defaultConstraints);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    if (!user) return;
    setDataLoading(true);
    setLoadError('');
    Promise.all([fetchBoxLibrary(), fetchPalletLibrary(), fetchStandardBoxLibrary(), fetchSOSConfig()])
      .then(([boxes, pallets, standardBoxes, config]) => {
        if (!active) return;
        const local = getLocalSettings(user.uid);
        setBoxLibrary(local.boxes ?? boxes);
        setPalletLibrary(local.pallets ?? pallets);
        setStandardBoxLibrary(local.standardBoxes ?? standardBoxes);
        setSosConfig(local.config ?? (config ? packingConstraints(config) : defaultConstraints));
      })
      .catch(() => { if (active) setLoadError('Could not read the warehouse catalog. Check your connection and sign-in, then retry.'); })
      .finally(() => { if (active) setDataLoading(false); });
    return () => { active = false; };
  }, [user, reload]);

  function saveOverride<K extends keyof AstraSettings>(key: K, value: AstraSettings[K]) {
    if (!user) return;
    const settings = getLocalSettings(user.uid);
    settings[key] = value;
    localStorage.setItem(storageKey(user.uid), JSON.stringify(settings));
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-slate-900 to-black">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-12 rounded-sm shadow-2xl text-center space-y-8 animate-in fade-in zoom-in duration-500">
          <div className="w-20 h-20 bg-indigo-600/10 text-indigo-500 rounded-full flex items-center justify-center mx-auto shadow-[0_0_50px_rgba(79,70,229,0.2)]">
            <Lock size={40} />
          </div>
          <div>
            <h1 className="text-white font-black text-3xl uppercase tracking-tighter italic mb-2">Palletizer app Astra version</h1>
            <p className="text-slate-400 font-bold uppercase text-[10px] tracking-widest">Enterprise Warehouse Engine</p>
          </div>
          <p className="text-slate-500 text-sm leading-relaxed">
            Please authenticate with your company Google account to access the persistent warehouse libraries and optimization tools.
          </p>
          <button 
            onClick={() => { setLoginError(''); signIn().catch(() => setLoginError('Google sign-in did not finish. Allow the sign-in window and try again.')); }}
            className="w-full py-4 bg-indigo-600 hover:bg-slate-800 text-white font-black uppercase text-xs tracking-widest rounded-sm transition-all flex items-center justify-center gap-3 shadow-xl"
          >
            <LogIn size={20} /> Authorize with Google
          </button>
          {loginError && <p role="alert" className="text-rose-300 text-sm">{loginError}</p>}
        </div>
      </div>
    );
  }

  if (loadError) {
    return <main className="p-8 text-slate-900"><p role="alert">{loadError}</p><button className="mt-3 underline" onClick={() => setReload(n => n + 1)}>Retry catalog</button></main>;
  }

  if (dataLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center gap-4">
        <div className="w-12 h-12 border-4 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin" />
        <p className="text-slate-500 font-black uppercase text-[10px] tracking-widest animate-pulse">Synchronizing Libraries...</p>
      </div>
    );
  }

  if (shopMode === 'catalog') {
    return <main className="mx-auto max-w-xl space-y-5 p-8 text-slate-900">
      <h1 className="text-2xl font-bold">ForgeFlow packing catalog</h1>
      <p>{boxLibrary.length} SKUs · {standardBoxLibrary.length} bulk box sizes · {palletLibrary.length} pallet sizes</p>
      <p>Send the warehouse dimensions, weights and packing limits from this terminal to ForgeFlow for review.</p>
      <button className="rounded-xl bg-teal-800 px-5 py-3 font-bold text-white" onClick={()=>{
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage({type:'forgeflow.catalog.v1', catalog:{
            boxes:boxLibrary, cartons:standardBoxLibrary, bases:palletLibrary, config:packingConstraints(sosConfig)
          }},shopOrigin);
          setCatalogSent(true);
        }
      }}>{catalogSent?'Send again':'Send catalog to ForgeFlow'}</button>
      {catalogSent && <p role="status">Review the catalog in ForgeFlow and confirm to save it.</p>}
    </main>;
  }

  return (
    <div className="min-h-screen bg-black overflow-x-hidden selection:bg-amber-500 selection:text-black relative">
      {isAdminOpen ? (
        <AdminPanel 
          boxLibrary={boxLibrary}
          palletLibrary={palletLibrary}
          standardBoxLibrary={standardBoxLibrary}
          sosConfig={sosConfig}
          onUpdateBoxes={boxes => { if (JSON.stringify(boxes) !== JSON.stringify(boxLibrary)) { saveOverride('boxes', boxes); setBoxLibrary(boxes); } }}
          onUpdatePallets={pallets => { if (JSON.stringify(pallets) !== JSON.stringify(palletLibrary)) { saveOverride('pallets', pallets); setPalletLibrary(pallets); } }}
          onUpdateStandardBoxes={boxes => { if (JSON.stringify(boxes) !== JSON.stringify(standardBoxLibrary)) { saveOverride('standardBoxes', boxes); setStandardBoxLibrary(boxes); } }}
          onUpdateSOSConfig={config => { if (JSON.stringify(config) !== JSON.stringify(sosConfig)) { saveOverride('config', packingConstraints(config)); setSosConfig(config); } }}
          onClose={() => setAdminOpen(false)}
        />
      ) : (
        <PackingDashboard 
          boxLibrary={boxLibrary}
          palletLibrary={palletLibrary}
          standardBoxLibrary={standardBoxLibrary}
          sosConfig={sosConfig}
          onOpenAdmin={() => setAdminOpen(true)}
        />
      )}
    </div>
  );
}
