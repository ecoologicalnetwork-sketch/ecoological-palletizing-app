import { fromForgeFlow, paperworkMode, ShipmentOrders, TransferPlan, type ShipmentOrder } from './ForgeFlow';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Box, Pallet, BuildStep, PalletBase, SOSConfig, StandardBox } from '../types';
import { AstraOrderInput, type OrderRow, type OrderDraft } from './AstraOrderInput';
import { packPallets, inspectPallet } from '../lib/packing-logic';
import { PalletViewer } from './PalletViewer';
import { 
  Package, 
  ChevronRight, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  Upload,
  Download,
  Scan,
  X,
  FileText, 
  ArrowLeft,
  Truck,
  Box as BoxIcon,
  Search,
  ClipboardList,
  Settings,
  AlertCircle,
  Maximize2,
  Minimize2,
  Edit3,
  RefreshCw,
  History as HistoryIcon,
  LogOut,
  LayoutGrid,
  Database
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn, formatInches, formatWeight, getBoxWeight, getBoxSku, getBoxColor } from '../../../src/lib/utils';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import { extractItemsFromDocument, ExtractedItem } from '../../../src/lib/gemini';
import { auth, signOut } from '../../../src/lib/firebase';

// --- Subcomponent: Uploader ---
const SO_Uploader = ({ onScan, onCancel }: { onScan: (items: { sku: string; quantity: number }[]) => void, onCancel: () => void }) => {
  const [files, setFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files).slice(0, 10 - files.length);
      setFiles([...files, ...newFiles]);
    }
  };

  const removeFile = (idx: number) => {
    setFiles(files.filter((_, i) => i !== idx));
  };

  const startProcessing = async () => {
    if (files.length === 0) return;
    setIsProcessing(true);
    setProgress(10);

    try {
      const allExtractedItems: ExtractedItem[] = [];
      const stepSize = 90 / files.length;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const results = await extractItemsFromDocument(file);
        allExtractedItems.push(...results);
        setProgress(prev => Math.min(prev + stepSize, 95));
      }

      // Merge quantities for duplicate SKUs
      const merged = allExtractedItems.reduce((acc, curr) => {
        const existing = acc.find(item => item.sku === curr.sku);
        if (existing) {
          existing.quantity += curr.quantity;
        } else {
          acc.push({ ...curr });
        }
        return acc;
      }, [] as ExtractedItem[]);

      setProgress(100);
      setTimeout(() => {
        onScan(merged);
      }, 500);
    } catch (err) {
      console.error("Extraction failed:", err);
      alert("Verification Failed: Could not process document layers. Please check your connection and try again.");
      setIsProcessing(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const newFiles = Array.from(e.dataTransfer.files).slice(0, 10 - files.length);
      setFiles([...files, ...newFiles]);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div 
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className="bg-white p-8 rounded-sm border-2 border-dashed border-slate-200 hover:border-indigo-400 transition-colors text-center relative group"
      >
        <input 
          type="file" 
          multiple 
          accept=".pdf,image/*" 
          className="hidden" 
          ref={fileInputRef}
          onChange={handleFileChange}
          disabled={isProcessing}
        />
        
        {files.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-8 pointer-events-none">
            <div className="p-4 bg-indigo-50 text-indigo-600 rounded-full group-hover:scale-110 transition-transform">
              <Upload size={32} />
            </div>
            <div>
              <p className="text-slate-900 font-black uppercase text-xs tracking-widest mb-1">Drag & Drop SO Documents</p>
              <p className="text-slate-400 text-[10px] uppercase font-bold">PDF or Images • Up to 10 pages</p>
            </div>
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 px-6 py-2 bg-indigo-600 text-white font-black uppercase text-[10px] tracking-widest rounded-sm pointer-events-auto"
            >
              Select Files
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {files.map((f, i) => (
                <div key={i} className="relative aspect-[3/4] bg-slate-50 border border-slate-200 rounded-sm p-2 flex flex-col items-center justify-center gap-2 group/file">
                  <Package className="text-slate-300" size={24} />
                  <span className="text-[8px] font-bold text-slate-400 truncate w-full px-1">{f.name}</span>
                  {!isProcessing && (
                    <button 
                      onClick={() => removeFile(i)}
                      className="absolute -top-1 -right-1 p-1 bg-rose-500 text-white rounded-full opacity-0 group-hover/file:opacity-100 transition-opacity"
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
              ))}
              {files.length < 10 && !isProcessing && (
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  className="aspect-[3/4] border border-dashed border-slate-200 rounded-sm flex items-center justify-center text-slate-300 hover:text-indigo-400 hover:border-indigo-200 transition-all"
                >
                  <Plus size={24} />
                </button>
              )}
            </div>
            
            {!isProcessing ? (
              <button 
                onClick={startProcessing}
                className="w-full py-4 bg-indigo-600 hover:bg-slate-900 text-white font-black uppercase text-xs tracking-[0.2em] rounded-sm transition-all shadow-xl"
              >
                Run Data Extraction ({files.length} Pages)
              </button>
            ) : (
              <div className="space-y-3">
                <div className="h-4 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${progress}%` }}
                    className="h-full bg-indigo-600"
                  />
                </div>
                <p className="text-[10px] font-black uppercase tracking-widest text-indigo-600 animate-pulse">
                  Analyzing Document Layers... {progress}%
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      <button onClick={onCancel} className="text-slate-400 font-bold uppercase text-[10px] tracking-widest hover:text-slate-600 flex items-center gap-2 justify-center">
        <ArrowLeft size={14} /> Back to Selection
      </button>
    </div>
  );
};

type ShippingUnit = { box: Box; quantity: number };

function simulateLayout(units: ShippingUnit[], bases: PalletBase[], config: SOSConfig) {
  try {
    const pallets = packPallets(units, bases, config.maxPalletHeight, config.maxPalletWidth, config.maxPalletLength, config.minSupportOverlap);
    const missing = new Map<string, number>();
    for (const { box, quantity } of units) missing.set(box.sku, (missing.get(box.sku) ?? 0) + quantity);
    for (const pallet of pallets) {
      for (const { box } of pallet.items) {
        const sku = getBoxSku(box);
        missing.set(sku, (missing.get(sku) ?? 0) - 1);
      }
      const checks = inspectPallet(pallet, config.maxPalletHeight, config.maxPalletWidth, config.maxPalletLength, config.minSupportOverlap);
      if (!checks.valid) throw new Error(checks.issues.join(' '));
    }
    const discrepancies = [...missing].filter(([, count]) => count !== 0);
    if (discrepancies.length) throw new Error('Carton counts differ from the order: ' + discrepancies.map(([sku, count]) => sku + ' (' + count + ')').join(', '));
    return { pallets, error: '' };
  } catch (error) {
    return { pallets: [] as Pallet[], error: error instanceof Error ? error.message : 'The cartons do not fit on the selected base.' };
  }
}

// --- Subcomponent: Confirmation Gate ---
const customBase: PalletBase = { id: 'custom', name: 'Manual pallet', dimensions: { length: 48, width: 40, height: 5.5 }, tareWeight: 50, maxWeight: 2500 };

const ConfirmationGate = ({ boxesToPack, palletLibrary, onConfirm, onBack, sosConfig }: {
  boxesToPack: ShippingUnit[];
  palletLibrary: PalletBase[];
  onConfirm: (bases: PalletBase[], solution: Pallet[]) => void;
  onBack: () => void;
  sosConfig: SOSConfig;
}) => {
  const recommendations = useMemo(() => {
    return (palletLibrary.length ? palletLibrary : [customBase]).map(base => {
      const result = simulateLayout(boxesToPack, [base], sosConfig);
      return { ...base, count: result.error ? Infinity : result.pallets.length, result };
    }).sort((a, b) => a.count - b.count || a.dimensions.length * a.dimensions.width - b.dimensions.length * b.dimensions.width);
  }, [boxesToPack, palletLibrary, sosConfig]);

  const best = recommendations[0];
  const [pallets, setPallets] = useState<PalletBase[]>(() => Array.from({ length: Number.isFinite(best.count) ? Math.max(1, best.count) : 1 }, () => best));
  const [approvedPallets, setApprovedPallets] = useState<Set<number>>(new Set());
  const selected = useMemo(() => {
    const first = pallets[0];
    const equivalent = (p: PalletBase) => p.dimensions.length === first.dimensions.length &&
      p.dimensions.width === first.dimensions.width && p.dimensions.height === first.dimensions.height &&
      p.maxWeight === first.maxWeight && p.tareWeight === first.tareWeight;
    const cached = pallets.every(equivalent) ? recommendations.find(equivalent) : undefined;
    return cached?.result ?? simulateLayout(boxesToPack, pallets, sosConfig);
  }, [boxesToPack, pallets, recommendations, sosConfig]);

  useEffect(() => {
    if (selected.error || !selected.pallets.length) return;
    const needed = selected.pallets.length;
    if (needed === pallets.length) return;
    const last = pallets[pallets.length - 1];
    setPallets(current => Array.from({ length: needed }, (_, i) => current[i] ?? last));
    setApprovedPallets(previous => new Set([...previous].filter(i => i < needed)));
  }, [pallets, selected]);

  const updatePallet = (idx: number, base: PalletBase) => {
    const newPallets = [...pallets];
    newPallets[idx] = { ...base, id: `${base.id}-${idx}` };
    setPallets(newPallets);
    const newApproved = new Set<number>(approvedPallets);
    newApproved.delete(idx); // Clear approval on change
    setApprovedPallets(newApproved);
  };

  const toggleApproval = (idx: number) => {
    const newApproved = new Set<number>(approvedPallets);
    if (newApproved.has(idx)) newApproved.delete(idx);
    else newApproved.add(idx);
    setApprovedPallets(newApproved);
  };

  const addPallet = () => setPallets(current => [...current, best]);

  const removePallet = (idx: number) => {
    if (pallets.length <= 1) return;
    setPallets(pallets.filter((_, i) => i !== idx));
    const newApproved = new Set<number>();
    approvedPallets.forEach(v => {
      if (v < idx) newApproved.add(v);
      else if (v > idx) newApproved.add(v - 1);
    });
    setApprovedPallets(newApproved);
  };

  return (
    <div className="space-y-6 pb-20">
      <div className="bg-white p-6 rounded-sm border border-slate-200 border-l-4 border-l-indigo-600 shadow-sm flex justify-between items-center">
        <div>
          <h2 className="text-slate-900 font-bold uppercase tracking-widest text-xs flex items-center gap-2">
            <ClipboardList size={18} className="text-indigo-600" /> Confirmation Gate
          </h2>
          <p className="text-slate-400 text-xs mt-1 font-medium">Verify payload and stage the physical pallet inventory.</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-[10px] uppercase font-black text-slate-400 tracking-tighter">Total Staged</p>
            <p className="text-lg font-black text-indigo-600 tracking-tighter">{pallets.length} PALLETS</p>
          </div>
          <button 
            onClick={addPallet}
            className="p-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white rounded-sm transition-all"
            title="Add Another Pallet"
          >
            <Plus size={20} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Item Review */}
        <div className="lg:col-span-4 space-y-4">
          <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">Itemized Payload</h3>
          <div className="space-y-px bg-slate-100 border border-slate-200 rounded-sm overflow-hidden sticky top-4 max-h-[70vh] overflow-y-auto">
            {boxesToPack.map(({box: skuData, quantity}, idx) => {
              return (
                <div key={idx} className="flex justify-between items-center bg-white p-4">
                  <div>
                    <p className="text-slate-900 font-bold text-sm tracking-tight">{skuData?.sku}</p>
                    <p className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">{skuData?.name}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-indigo-600 font-black text-lg tracking-tighter">{quantity}x</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Pallet Selection per Pallet */}
        <div className="lg:col-span-8 space-y-8">
          {pallets.map((p, pIdx) => (
            <div key={pIdx} className={cn(
              "p-6 rounded-sm border-2 transition-all relative",
              approvedPallets.has(pIdx) ? "bg-emerald-50/30 border-emerald-500 shadow-xl" : "bg-white border-slate-200"
            )}>
              <div className="flex justify-between items-center mb-6">
                <div className="flex items-center gap-4">
                  <div className={cn(
                    "w-10 h-10 rounded-full flex items-center justify-center font-black text-lg",
                    approvedPallets.has(pIdx) ? "bg-emerald-600 text-white" : "bg-slate-900 text-white"
                  )}>
                    {pIdx + 1}
                  </div>
                  <div>
                    <h4 className="text-slate-900 font-black uppercase text-sm italic tracking-tighter">Pallet No. {pIdx + 1}</h4>
                    <p className="text-slate-400 text-[10px] uppercase font-bold tracking-widest">Base Geometry Specification</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {pallets.length > 1 && (
                    <button 
                      onClick={() => removePallet(pIdx)}
                      className="p-2 text-slate-300 hover:text-rose-600 transition-colors"
                      title="Remove Pallet"
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                  <button 
                    onClick={() => toggleApproval(pIdx)}
                    className={cn(
                      "px-4 py-2 rounded-sm font-black uppercase text-[10px] tracking-widest transition-all flex items-center gap-2 border",
                      approvedPallets.has(pIdx) 
                        ? "bg-emerald-600 border-emerald-600 text-white shadow-lg" 
                        : "bg-white border-slate-200 text-slate-500 hover:border-emerald-500 hover:text-emerald-500"
                    )}
                  >
                    {approvedPallets.has(pIdx) ? <CheckCircle2 size={16} /> : <div className="w-4 h-4 border-2 border-current rounded-full" />}
                    {approvedPallets.has(pIdx) ? 'Configuration Approved' : 'Approve Size'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-6">
                {recommendations.slice(0, 3).map((libPallet, idx) => {
                  const isSelected = p.name === libPallet.name && !p.id.includes('custom');
                  return (
                    <button
                      key={idx}
                      onClick={() => updatePallet(pIdx, libPallet)}
                      className={cn(
                        "p-4 rounded-sm border transition-all text-left group relative",
                        isSelected
                          ? "bg-indigo-600 border-indigo-600 text-white shadow-md z-10" 
                          : "bg-white border-slate-200 text-slate-900 hover:border-indigo-400"
                      )}
                    >
                      <div className="flex flex-col h-full justify-between">
                        <div>
                          <p className="font-bold text-xs uppercase tracking-tight truncate">{libPallet.name}</p>
                          <p className={cn("text-[9px] font-mono mt-1", isSelected ? "text-indigo-100" : "text-slate-400")}>
                            {libPallet.dimensions.length}" x {libPallet.dimensions.width}"
                          </p>
                        </div>
                        {idx === 0 && Number.isFinite(libPallet.count) && (
                          <span className={cn(
                            "mt-2 inline-block px-1.5 py-0.5 rounded-full text-[7px] font-black uppercase tracking-widest",
                            isSelected ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-600"
                          )}>
                            Best
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
                
                <button
                  onClick={() => {
                    const custom = {
                      id: 'custom',
                      name: 'Manual Override',
                      dimensions: { length: 48, width: 40, height: 5.5 },
                      tareWeight: 50,
                      maxWeight: 2500
                    };
                    updatePallet(pIdx, custom);
                  }}
                  className={cn(
                    "p-4 rounded-sm border transition-all text-left flex flex-col justify-center gap-1",
                    p.id.includes('custom')
                      ? "bg-indigo-600 border-indigo-600 text-white shadow-md" 
                      : "bg-white border-slate-200 text-slate-900 hover:border-indigo-400"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Edit3 size={14} />
                    <p className="font-bold text-xs uppercase tracking-tight">Manual</p>
                  </div>
                  <p className={cn("text-[8px] font-medium leading-tight", p.id.includes('custom') ? "text-indigo-100" : "text-slate-400")}>
                    Set Custom Dimensions
                  </p>
                </button>
              </div>

              {p.id.includes('custom') && (
                <div className="bg-slate-50 p-4 border border-slate-100 rounded-sm grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Length (IN)</label>
                    <input 
                      type="number"
                      value={p.dimensions.length}
                      onChange={(e) => updatePallet(pIdx, { ...p, dimensions: { ...p.dimensions, length: Number(e.target.value) } })}
                      className="w-full bg-white border border-slate-200 p-2 text-xs font-bold rounded-sm focus:border-indigo-600 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Width (IN)</label>
                    <input 
                      type="number"
                      value={p.dimensions.width}
                      onChange={(e) => updatePallet(pIdx, { ...p, dimensions: { ...p.dimensions, width: Number(e.target.value) } })}
                      className="w-full bg-white border border-slate-200 p-2 text-xs font-bold rounded-sm focus:border-indigo-600 outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {selected.error && <p role="alert" className="rounded border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{selected.error} Choose another pallet or edit the payload.</p>}
      <div className="fixed bottom-0 left-0 right-0 p-6 bg-white/80 backdrop-blur-md border-t border-slate-200 flex justify-center z-50">
        <div className="max-w-4xl w-full flex gap-4">
          <button 
            onClick={onBack}
            className="flex-1 py-4 bg-white text-slate-500 hover:text-slate-900 font-bold uppercase tracking-widest rounded-sm border border-slate-200 transition-colors flex items-center justify-center gap-2"
          >
            <ArrowLeft size={18} /> EDIT PAYLOAD
          </button>
          <button 
            onClick={() => onConfirm(pallets, selected.pallets)}
            disabled={Boolean(selected.error) || approvedPallets.size < pallets.length}
            className={cn(
              "flex-[2] py-4 font-black uppercase tracking-[0.2em] rounded-sm transition-all flex items-center justify-center gap-2 shadow-xl",
              Boolean(selected.error) || approvedPallets.size < pallets.length
                ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                : "bg-slate-900 hover:bg-slate-800 text-white shadow-slate-200 animate-in fade-in zoom-in duration-300"
            )}
          >
            GENERATE 3D BUILD {Boolean(selected.error) || approvedPallets.size < pallets.length ? `(${approvedPallets.size}/${pallets.length} Approved)` : <CheckCircle2 size={18} />}
          </button>
        </div>
      </div>
    </div>
  );
};

// --- Subcomponent: Consolidation Step ---
const ConsolidationStep = ({
  orderItems, boxLibrary, standardBoxLibrary, initialUnits, onNext, onBack
}: {
  orderItems: OrderRow[];
  boxLibrary: Box[];
  standardBoxLibrary: StandardBox[];
  initialUnits: ShippingUnit[];
  onNext: (units: ShippingUnit[]) => void;
  onBack: () => void;
}) => {
  const [containers, setContainers] = useState<{ boxId: string; items: OrderRow[] }[]>(
    () => initialUnits.flatMap(({ box }) => box.standardBoxId && box.contents ? [{ boxId: box.standardBoxId, items: box.contents.map(i => ({...i})) }] : [])
  );
  const [selectedBoxId, setSelectedBoxId] = useState<string>(standardBoxLibrary[0]?.id || '');

  // Calculate remaining items
  const remainingItems = useMemo(() => {
    const counts = new Map<string, number>();
    orderItems.forEach(item => counts.set(item.sku, (counts.get(item.sku) ?? 0) + item.quantity));
    
    containers.forEach(c => {
      c.items.forEach(item => {
        const current = counts.get(item.sku) || 0;
        counts.set(item.sku, Math.max(0, current - item.quantity));
      });
    });

    return Array.from(counts.entries())
      .map(([sku, quantity]) => ({ sku, quantity }))
      .filter(item => item.quantity > 0);
  }, [orderItems, containers]);

  const addContainer = () => {
    if (!selectedBoxId) return;
    setContainers([...containers, { boxId: selectedBoxId, items: [] }]);
  };

  const removeItemFromContainer = (cIdx: number, iIdx: number) => {
    setContainers(previous => previous.map((c, i) =>
      i === cIdx ? { ...c, items: c.items.filter((_, j) => j !== iIdx) } : c));
  };

  const addItemToContainer = (cIdx: number, sku: string) => {
    if (!remainingItems.some(item => item.sku === sku && item.quantity > 0)) return;
    setContainers(previous => previous.map((c, i) => {
      if (i !== cIdx) return c;
      const items = c.items.some(item => item.sku === sku)
        ? c.items.map(item => item.sku === sku ? { ...item, quantity: item.quantity + 1 } : item)
        : [...c.items, { sku, quantity: 1 }];
      return { ...c, items };
    }));
  };

  const removeContainer = (idx: number) => {
    setContainers(containers.filter((_, i) => i !== idx));
  };

  const contentsWeight = (items: OrderRow[]) => items.reduce((weight, item) => {
    const unit = boxLibrary.find(box => box.sku === item.sku);
    return weight + (unit?.weight ?? NaN) * item.quantity;
  }, 0);
  const assignmentIssue = containers.some(c => {
    const box = standardBoxLibrary.find(b => b.id === c.boxId);
    const weight = contentsWeight(c.items);
    return !box || !c.items.length || !Number.isFinite(weight) || (box.weightCapacity > 0 && weight > box.weightCapacity);
  });
  const ready = containers.length > 0 && !remainingItems.length && !assignmentIssue;
  const handleFinish = () => {
    if (!ready) return;
    const units = containers.map((container, index) => {
      const standard = standardBoxLibrary.find(box => box.id === container.boxId)!;
      return {
        quantity: 1,
        box: {
          sku: 'CARTON-' + (index + 1), name: standard.name, dimensions: standard.dimensions,
          weight: standard.tareWeight + contentsWeight(container.items), standardBoxId: standard.id,
          contents: container.items.map(item => ({ ...item }))
        }
      };
    });
    onNext(units);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-sm border border-slate-200 shadow-sm flex justify-between items-center">
        <div>
          <h2 className="text-slate-900 font-bold uppercase tracking-widest text-xs flex items-center gap-2">
            <LayoutGrid size={18} className="text-indigo-600" /> Container Consolidation
          </h2>
          <p className="text-slate-400 text-xs mt-1 font-medium">Pack multiple parts into standard shipping boxes.</p>
        </div>
        <div className="flex items-center gap-4">
          <select 
            value={selectedBoxId}
            onChange={(e) => setSelectedBoxId(e.target.value)}
            className="bg-slate-50 border border-slate-200 p-2 rounded-sm text-xs font-bold uppercase outline-none focus:border-indigo-600"
          >
            {standardBoxLibrary.map(b => (
              <option key={b.id} value={b.id}>{b.name} ({b.dimensions.length}"x{b.dimensions.width}"x{b.dimensions.height}")</option>
            ))}
          </select>
          <button 
            onClick={addContainer}
            className="px-4 py-2 bg-slate-900 text-white font-black uppercase text-[10px] tracking-widest rounded-sm flex items-center gap-2 hover:bg-slate-800 transition-colors"
          >
            <Plus size={16} /> Add Box
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-8">
        {/* Left: Remaining Items */}
        <div className="col-span-4 space-y-4">
          <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">Items to Assign</h3>
          <div className="bg-white border border-slate-200 rounded-sm overflow-hidden h-[500px] overflow-y-auto">
            {remainingItems.length === 0 ? (
              <div className="p-8 text-center text-slate-300">
                <CheckCircle2 size={32} className="mx-auto mb-2 opacity-20" />
                <p className="text-[10px] font-bold uppercase">All Items Assigned</p>
              </div>
            ) : (
              remainingItems.map(item => (
                <div key={item.sku} className="p-4 border-b border-slate-50 flex justify-between items-center group">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{item.sku}</p>
                    <p className="text-[10px] text-slate-400 font-bold uppercase">{item.quantity} Remaining</p>
                  </div>
                  <div className="opacity-0 group-hover:opacity-100 flex gap-1">
                    {containers.map((_, cIdx) => (
                      <button 
                        key={cIdx}
                        onClick={() => addItemToContainer(cIdx, item.sku)}
                        className="w-6 h-6 bg-indigo-50 text-indigo-600 rounded flex items-center justify-center font-bold text-[10px] hover:bg-indigo-600 hover:text-white transition-colors"
                        title={`Add to Box ${cIdx + 1}`}
                      >
                        {cIdx + 1}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Box Assignments */}
        <div className="col-span-8 flex flex-wrap gap-4 h-[600px] overflow-y-auto content-start">
          {containers.map((c, cIdx) => {
            const box = standardBoxLibrary.find(b => b.id === c.boxId);
            return (
              <div key={cIdx} className="w-[calc(50%-8px)] bg-white border border-slate-200 rounded-sm p-4 relative group">
                <button 
                  onClick={() => removeContainer(cIdx)}
                  className="absolute top-2 right-2 p-1 text-slate-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X size={14} />
                </button>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-6 h-6 bg-slate-900 text-white rounded flex items-center justify-center font-black text-xs">{cIdx + 1}</div>
                  <div>
                    <h4 className="text-[10px] font-black uppercase text-slate-900 leading-none">{box?.name}</h4>
                    <p className="text-[8px] text-slate-400 font-mono mt-1">
                      {box?.dimensions.length}x{box?.dimensions.width}x{box?.dimensions.height} · {formatWeight((box?.tareWeight ?? 0) + contentsWeight(c.items))} packed
                      {box && box.weightCapacity > 0 && contentsWeight(c.items) > box.weightCapacity && <strong className="block text-rose-700">Exceeds contents capacity of {formatWeight(box.weightCapacity)}</strong>}
                    </p>
                  </div>
                </div>
                
                <div className="space-y-2 min-h-[100px] bg-slate-50/50 rounded p-2 border border-dashed border-slate-100">
                  {c.items.length === 0 ? (
                    <p className="text-[9px] text-slate-300 italic text-center py-8">Empty Container</p>
                  ) : (
                    c.items.map((item, iIdx) => (
                      <div key={iIdx} className="flex justify-between items-center bg-white p-2 rounded border border-slate-100 text-[10px]">
                        <span className="font-bold text-slate-600">{item.sku}</span>
                        <div className="flex items-center gap-2">
                           <span className="font-black text-indigo-600">x{item.quantity}</span>
                           <button onClick={() => removeItemFromContainer(cIdx, iIdx)} className="text-slate-200 hover:text-rose-400">
                             <Trash2 size={12} />
                           </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
          
          <button 
            onClick={addContainer}
            className="w-[calc(50%-8px)] border-2 border-dashed border-slate-100 rounded-sm aspect-video flex flex-col items-center justify-center text-slate-400 hover:border-indigo-200 hover:text-indigo-400 transition-all bg-white/50"
          >
            <Plus size={32} className="mb-2 opacity-20" />
            <span className="text-[10px] font-black uppercase tracking-widest leading-none">Add Box {containers.length + 1}</span>
          </button>
        </div>
      </div>

      <div className="fixed bottom-0 left-0 right-0 p-6 bg-white/80 backdrop-blur-md border-t border-slate-200 flex justify-center z-50">
        <div className="max-w-4xl w-full flex gap-4">
          <button 
            onClick={onBack}
            className="flex-1 py-4 bg-white text-slate-500 hover:text-slate-900 font-bold uppercase tracking-widest rounded-sm border border-slate-200 transition-colors flex items-center justify-center gap-2"
          >
            <ArrowLeft size={18} /> EDIT SALES ORDER
          </button>
          <button 
            onClick={handleFinish}
            disabled={!ready}
            className={cn(
              "flex-[2] py-4 font-black uppercase tracking-[0.2em] rounded-sm transition-all flex items-center justify-center gap-2 shadow-xl",
              !ready
                ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                : "bg-indigo-600 hover:bg-slate-900 text-white shadow-indigo-100"
            )}
          >
            {remainingItems.length ? 'Assign remaining items' : assignmentIssue ? 'Check empty or overweight cartons' : 'Confirm cartons'} <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};

// --- Subcomponent: Packing Step ---
const PackingStep = ({
  pallets, onComplete, onEditOrder, sosConfig
}: {
  pallets: Pallet[];
  onComplete: () => void;
  onEditOrder: () => void;
  sosConfig: SOSConfig;
}) => {
  const [currentPalletIdx, setCurrentPalletIdx] = useState(0);
  const [showFullBuild, setShowFullBuild] = useState(true);
  const [scannedIds, setScannedIds] = useState<Set<string>>(new Set());
  const currentPallet = pallets[currentPalletIdx];
  const scrollRef = useRef<HTMLDivElement>(null);

  const currentItemToScan = useMemo(() => {
    return currentPallet.items.find(item => !scannedIds.has(item.id));
  }, [currentPallet, scannedIds]);

  useEffect(() => {
    if (currentItemToScan) {
      const activeElement = document.getElementById(`item-${currentItemToScan.id}`);
      if (activeElement && scrollRef.current) {
        activeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }, [currentItemToScan]);

  const handleScan = () => {
    if (currentItemToScan) {
      setScannedIds(prev => new Set([...prev, currentItemToScan.id]));
    }
  };

  const metrics = useMemo(() => {
    const productItems = currentPallet.items.filter(item => !item.itemType || item.itemType === 'box');

    const totalProductVolume = productItems.reduce((sum, item) => 
      sum + (item.dimensions.length * item.dimensions.width * item.dimensions.height), 0
    );
    const buildHeight = currentPallet.items.reduce((max, item) => 
      Math.max(max, item.position.z + item.dimensions.height), 0
    );
    
    const footprintArea = currentPallet.dimensions.length * currentPallet.dimensions.width;
    const totalVolume = footprintArea * (buildHeight - currentPallet.dimensions.height);
    
    const efficiency = totalVolume > 0 ? (totalProductVolume / totalVolume) * 100 : 0;
    
    return {
      efficiency,
      buildHeight,
      totalWeight: productItems.reduce((sum, i) => sum + getBoxWeight(i.box), 0) + currentPallet.tareWeight,
    };
  }, [currentPallet]);

  const progress = (scannedIds.size / currentPallet.items.length) * 100;

  const isComplete = scannedIds.size === currentPallet.items.length;
  const hasMorePallets = currentPalletIdx < pallets.length - 1;

  const handleNextPallet = () => {
    if (hasMorePallets) {
      setCurrentPalletIdx(prev => prev + 1);
      setScannedIds(new Set());
    }
  };

  return (
    <div className="grid grid-cols-12 gap-0 border border-slate-200 bg-white rounded-sm overflow-hidden h-[700px]">
      {/* Left Sidebar: Sequence */}
      <aside className="col-span-3 border-r border-slate-200 flex flex-col bg-white overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
          <div className="flex flex-col">
            <h2 className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Packing Sequence</h2>
            <p className="text-[9px] font-black text-indigo-600 uppercase">Pallet {currentPalletIdx + 1} of {pallets.length}</p>
          </div>
          <span className="text-[9px] font-mono text-slate-400">{scannedIds.size} / {currentPallet.items.length}</span>
        </div>
        <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-px bg-slate-100">
          {currentPallet.items.map((item, idx) => {
            const isScanned = scannedIds.has(item.id);
            const isActive = currentItemToScan?.id === item.id;
            
            return (
              <div 
                key={item.id} 
                id={`item-${item.id}`}
                className={cn(
                  "p-4 flex gap-3 transition-colors border-l-4",
                  isScanned ? "bg-white border-l-emerald-500 opacity-60" : 
                  isActive ? "bg-indigo-50 border-l-indigo-500" : "bg-white border-l-transparent opacity-40"
                )}
              >
                <div 
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center shrink-0 font-bold text-xs",
                    isScanned ? "bg-emerald-100 text-emerald-600" : 
                    isActive ? "animate-pulse" : "bg-slate-100 text-slate-400"
                  )}
                  style={{ 
                    backgroundColor: !isScanned ? getBoxColor(item.box) : undefined,
                    color: !isScanned ? '#fff' : undefined,
                    border: isActive ? '2px solid #4f46e5' : 'none'
                  }}
                >
                  {isScanned ? <CheckCircle2 size={16} /> : String(idx + 1).padStart(2, '0')}
                </div>
                <div>
                  <p className={cn("font-bold text-sm leading-tight", isActive ? "text-indigo-900" : "text-slate-900")}>
                    {getBoxSku(item.box)}
                  </p>
                  <p className={cn("text-[10px] mt-0.5 uppercase font-medium", isActive ? "text-indigo-700" : "text-slate-400")}>
                    {formatInches(item.dimensions.length)} × {formatInches(item.dimensions.width)} × {formatInches(item.dimensions.height)} • {getBoxWeight(item.box)} LBS
                  </p>
                  {isActive && (
                    <div className="mt-2 text-[8px] font-bold text-indigo-400 uppercase tracking-widest flex items-center gap-1 animate-pulse">
                      <Scan size={10} /> Awaiting Scan...
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Center: 3D Visualization */}
      <section className="col-span-6 bg-slate-100 relative group">
        <PalletViewer 
          pallets={pallets.map((p, idx) => ({
            ...p,
            items: p.items.map(item => ({
              ...item,
              isScanned: idx < currentPalletIdx ? true : (idx === currentPalletIdx ? scannedIds.has(item.id) : false)
            }))
          }))}
          activePalletIdx={currentPalletIdx}
          showFullBuild={showFullBuild}
          landmarksVisible={true} 
          maxPalletHeight={sosConfig.maxPalletHeight || 92}
        />
        
        <button className="absolute top-4 left-4 rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold shadow-sm" onClick={() => setShowFullBuild(visible => !visible)}>{showFullBuild ? 'Show current layer' : 'Show entire pallet'}</button>
        <div className="absolute top-4 right-4 flex flex-col items-end opacity-60 group-hover:opacity-100 transition-opacity pointer-events-none">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold tracking-[0.2em] text-slate-400 uppercase">Bay Door Facing</span>
            <ChevronRight size={16} className="text-slate-400" />
          </div>
          <div className="mt-1 text-[9px] font-black text-slate-500 uppercase tracking-widest bg-slate-200/50 px-2 py-0.5 rounded-full">
            {currentPallet.dimensions.length}" x {currentPallet.dimensions.width}" Base
          </div>
        </div>

        <div className="absolute bottom-4 left-4 right-4 h-1 bg-white/50 rounded-full overflow-hidden">
          <motion.div 
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            className="h-full bg-indigo-600"
          />
        </div>
      </section>

      {/* Right Sidebar: Logistics & Controls */}
      <aside className="col-span-3 border-l border-slate-200 flex flex-col p-6 bg-white overflow-y-auto">
        <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-6">Logistics Dashboard</h3>

        <div className="space-y-6 flex-1 mb-8">
          <div className="bg-slate-50 p-4 border border-slate-100 rounded-sm">
            <p className="text-[10px] font-bold text-slate-500 uppercase mb-2">Build Height</p>
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-mono font-bold tracking-tighter text-indigo-600">
                {metrics.buildHeight.toFixed(2)}"
              </span>
              <span className="text-slate-300 font-bold text-xs">/ {sosConfig.maxPalletHeight || 92}"</span>
            </div>
          </div>

          <div className="space-y-3">
             <div className="flex justify-between items-center text-[11px] font-bold uppercase">
               <span className="text-slate-400">Pallet Weight</span>
               <span className="text-slate-900">{formatWeight(metrics.totalWeight)}</span>
             </div>
             <div className="flex justify-between items-center text-[11px] font-bold uppercase">
                <span className="text-slate-400">Utilization Efficiency</span>
                <span className={cn(
                  "font-mono",
                  metrics.efficiency > 70 ? "text-emerald-600" : metrics.efficiency > 40 ? "text-amber-500" : "text-rose-500"
                )}>
                  {metrics.efficiency.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between items-center text-[11px] font-bold uppercase">
                <span className="text-slate-400">Minimum base support</span>
                <span className="text-slate-900 italic">{sosConfig.minSupportOverlap ?? 55}%</span>
              </div>
              <div className="flex justify-between items-center text-[11px] font-bold uppercase">
                <span className="text-slate-400">Gross weight limit</span>
                <span className="text-slate-900 italic">{formatWeight(currentPallet.maxWeight)}</span>
              </div>
          </div>

          {!isComplete && (
            <div className="pt-6 border-t border-slate-100">
               <p className="text-[9px] font-black text-slate-400 uppercase mb-4 tracking-widest">Active Instructions</p>
               <div className="bg-indigo-50 border border-indigo-100 p-4 rounded-sm">
                 <p className="text-[10px] text-indigo-400 uppercase font-black mb-2">Placement Coord</p>
                 <div className="grid grid-cols-2 gap-2 text-xs font-mono font-bold text-indigo-900">
                   <div>X: {currentItemToScan?.position.x.toFixed(2)}"</div>
                   <div>Y: {currentItemToScan?.position.y.toFixed(2)}"</div>
                 </div>
               </div>
            </div>
          )}
        </div>

        <div className="mt-auto space-y-3 shrink-0">
          {!isComplete ? (
            <button 
              onClick={handleScan}
              className="w-full py-4 bg-indigo-600 hover:bg-slate-900 text-white font-black uppercase text-xs tracking-widest rounded-sm transition-all flex items-center justify-center gap-3 shadow-lg shadow-indigo-100"
            >
              <Scan size={18} /> Confirm Scan
            </button>
          ) : hasMorePallets ? (
            <button 
              onClick={handleNextPallet}
              className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase text-xs tracking-widest rounded-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-100"
            >
              Next Pallet <ChevronRight size={18} />
            </button>
          ) : (
            <button 
              onClick={onComplete}
              className="w-full py-4 bg-slate-900 hover:bg-slate-800 text-white font-black uppercase text-xs tracking-widest rounded-sm flex items-center justify-center gap-2 transition-all"
            >
              <FileText size={18} /> Final Manifest
            </button>
          )}
          <button 
            onClick={onEditOrder}
            className="w-full text-center text-[9px] font-bold uppercase text-slate-300 hover:text-slate-500 transition-colors"
          >
            Review order quantities
          </button>
        </div>
      </aside>
    </div>
  );
};

// --- Main Dashboard ---
export const PackingDashboard = ({ 
  boxLibrary, 
  palletLibrary,
  standardBoxLibrary,
  sosConfig,
  onOpenAdmin
}: { 
  boxLibrary: Box[], 
  palletLibrary: PalletBase[],
  standardBoxLibrary: StandardBox[],
  sosConfig: SOSConfig,
  onOpenAdmin: () => void
}) => {
  const [shipmentOrders, setShipmentOrders] = useState<ShipmentOrder[]>([]);
  const [step, setStep] = useState<BuildStep>('input');
  const [draft, setDraft] = useState<OrderDraft>({ items: [], reference: null });
  const [packingMode, setPackingMode] = useState<'individual' | 'bulk'>('individual');
  const [units, setUnits] = useState<ShippingUnit[]>([]);
  const [pallets, setPallets] = useState<Pallet[]>([]);
  const [bolNumber, setBolNumber] = useState('');
  const [buildError, setBuildError] = useState('');

  const handleOptimization = (order: OrderDraft) => {
    setBuildError('');
    const sameOrder = order.reference?.id === draft.reference?.id && JSON.stringify(order.items) === JSON.stringify(draft.items);
    setDraft(order);
    setBolNumber(order.reference?.number ?? '');
    if (packingMode === 'bulk') {
      if (!sameOrder || units.some(unit => !unit.box.contents)) setUnits([]);
      setStep('consolidation');
      return;
    }
    const next: ShippingUnit[] = [];
    for (const item of order.items) {
      const box = boxLibrary.find(box => box.sku === item.sku);
      if (!box) { setBuildError('Choose a catalog carton for ' + item.sku + ' before continuing.'); return; }
      next.push({ box, quantity: item.quantity });
    }
    setUnits(next);
    setStep('confirmation');
  };

  const checks = useMemo(() => pallets.flatMap((p, i) =>
    inspectPallet(p, sosConfig.maxPalletHeight, sosConfig.maxPalletWidth, sosConfig.maxPalletLength, sosConfig.minSupportOverlap).issues.map(issue => 'Pallet ' + (i + 1) + ': ' + issue)
  ), [pallets, sosConfig]);

  const startNew = () => {
    setShipmentOrders([]);
    setDraft({items: [], reference: null});
    setUnits([]);
    setPallets([]);
    setBolNumber('');
    setBuildError('');
    setStep('input');
  };

  const generatePDF = () => {
    const doc = new jsPDF() as any;
    
    // Header
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, 210, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.text(draft.reference?.historicalPlan ? 'HISTORICAL PALLET PLAN' : 'PALLETIZER ASTRA MANIFEST', 15, 25);
    doc.setFontSize(10);
    doc.text(`SO NUMBER: ${bolNumber || 'NOT ASSIGNED'}`, 15, 33);
    
    // Logistics Summary Table
    const totalWeight = pallets.reduce((sum, p) => sum + p.items.reduce((bSum, item) => bSum + getBoxWeight(item.box), 0) + p.tareWeight, 0);
    const maxBuildHeight = pallets.reduce((max, p) => Math.max(max, p.items.reduce((h, item) => Math.max(h, item.position.z + item.dimensions.height), 0)), 0);

    autoTable(doc, {
      startY: 50,
      head: [['Shipment Summary Metric', 'Value']],
      body: [
        ['Total Pallets Staged', pallets.length.toString()],
        ['Gross Shipment Weight', formatWeight(totalWeight)],
        ['Max Build Height (All)', formatInches(maxBuildHeight)],
        ['Sales order', bolNumber || 'Not assigned'],
        ...(draft.reference ? [['Customer PO', draft.reference.customerPO], ['Customer', draft.reference.customer]] : []),
      ],
      theme: 'grid',
      headStyles: { fillColor: [71, 85, 105] } // slate-600
    });

    let currentY = (doc as any).lastAutoTable.finalY + 15;

    // Individual Pallet Manifests
    pallets.forEach((pallet, pIdx) => {
      // Check if we need a new page for the next pallet
      if (currentY > 220) {
        doc.addPage();
        currentY = 20;
      }

      doc.setFillColor(241, 245, 249); // slate-100
      doc.rect(15, currentY, 180, 10, 'F');
      doc.setTextColor(15, 23, 42); // slate-900
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.text(`PALLET ${pIdx + 1} OF ${pallets.length}`, 20, currentY + 7);
      
      const palletWeight = pallet.items.reduce((sum, item) => sum + getBoxWeight(item.box), 0) + pallet.tareWeight;
      const palletZHeights = pallet.items.map(item => item.position.z + item.dimensions.height);
      const palletHeight = palletZHeights.length > 0 ? Math.max(...palletZHeights) : pallet.dimensions.height;

      // Summary sub-header for the pallet
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.text(`Dimensions: ${pallet.dimensions.length}"L x ${pallet.dimensions.width}"W | Load Height: ${formatInches(palletHeight)} | Total Weight: ${formatWeight(palletWeight)}`, 20, currentY + 14);

      // Pallet Detail Table
      const palletItemsMap = new Map<string, { name: string, qty: number, weight: number }>();
      pallet.items.forEach(item => {
        const sku = getBoxSku(item.box);
        const weight = getBoxWeight(item.box);
        const existing = palletItemsMap.get(sku) || { name: item.box.name, qty: 0, weight: 0 };
        palletItemsMap.set(sku, {
          name: 'contents' in item.box && item.box.contents ? item.box.name + ' - ' + item.box.contents.map(row => row.sku + ' x ' + row.quantity).join(', ') : item.box.name,
          qty: existing.qty + 1,
          weight: existing.weight + weight
        });
      });

      const palletTableData = Array.from(palletItemsMap.entries()).map(([sku, data]) => [
        sku,
        data.name,
        data.qty,
        formatWeight(data.weight)
      ]);

      const startTableY = currentY + 18;
      autoTable(doc, {
        startY: startTableY,
        head: [['SKU', 'Description', 'Qty', 'Weight']],
        body: palletTableData,
        foot: [[
          { content: 'PALLET TOTALS', colSpan: 2, styles: { halign: 'right', fontStyle: 'bold' } },
          { content: pallet.items.length.toString(), styles: { fontStyle: 'bold' } },
          { content: formatWeight(palletWeight), styles: { fontStyle: 'bold' } }
        ]],
        theme: 'striped',
        margin: { left: 15, right: 15 },
        headStyles: { fillColor: [79, 70, 229] }, // indigo-600
        styles: { fontSize: 8 },
        didDrawPage: (data: any) => {
             // If table broke to new page, we should update currentY
        }
      });

      currentY = (doc as any).lastAutoTable.finalY + 15;
    });

    doc.save(`MANIFEST-${bolNumber || Date.now()}.pdf`);
    
    // Log to history (Mocking Google Sheets)
    const log = {
      timestamp: new Date().toISOString(),
      soNumbers: [bolNumber],
      customerPO: draft.reference?.customerPO ?? '',
      totalWeight,
      maxHeight: maxBuildHeight,
      palletsCount: pallets.length,
      operator: 'SYSTEM'
    };
    const history = JSON.parse(localStorage.getItem('pallet_astra_history') || '[]');
    localStorage.setItem('pallet_astra_history', JSON.stringify([log, ...history].slice(0, 50)));

    setStep('summary');
  };

  return (
    <div className="min-h-screen font-sans text-slate-900 bg-[#F8FAFC]">
      <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-200 shadow-sm sticky top-0 z-50">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 bg-slate-900 flex items-center justify-center rounded-sm">
            <span className="text-white font-bold text-xl tracking-tighter italic">PP</span>
          </div>
          <div>
            <h1 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Palletizer app Astra version</h1>
            <p className="text-base font-bold tracking-tight flex items-center gap-2">
               {bolNumber ? `SO: #${bolNumber}` : 'New Batch Request'} 
               <span className="text-slate-200 font-normal">|</span> 
               <span className="text-slate-500 font-medium">{draft.reference ? 'PO ' + draft.reference.customerPO + ' · ' + draft.reference.customer : 'Shellz Logistics'}</span>
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-4 border-l border-slate-200 ml-6 pl-6">
           <button 
            onClick={onOpenAdmin}
            className="p-2 hover:bg-slate-100 text-slate-400 hover:text-slate-900 rounded-sm transition-all group"
            title="Warehouse Admin"
          >
            <Settings size={20} className="group-hover:rotate-90 transition-transform duration-500" />
          </button>
          <button 
            onClick={signOut}
            className="p-2 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-sm transition-all"
            title="Sign Out"
          >
             <LogOut size={20} />
          </button>
        </div>

        <nav className="hidden md:flex gap-1 bg-slate-100 p-1 rounded-sm border border-slate-200">
          {(['input', 'confirmation', 'packing', 'summary'] as BuildStep[]).map((s, i) => {
            const stepOrder = ['input', 'confirmation', 'packing', 'summary'];
            const currentIndex = stepOrder.indexOf(step);
            const itemIndex = stepOrder.indexOf(s);
            const isAccessible = itemIndex <= currentIndex;
            const isPast = itemIndex < currentIndex;
            
            return (
              <button 
                key={s} 
                className={cn(
                  "px-4 py-1.5 rounded-sm text-[10px] font-black uppercase transition-all flex items-center gap-2 relative",
                  step === s ? "bg-white text-indigo-600 shadow-sm" : isPast ? "text-slate-600 hover:bg-white/50" : "text-slate-400",
                  isAccessible ? "cursor-pointer" : "cursor-not-allowed opacity-40"
                )}
                onClick={() => isAccessible && setStep(s)}
                disabled={!isAccessible}
              >
                <span className="flex items-center gap-1.5">
                  {isPast ? <CheckCircle2 size={10} className="text-emerald-500" /> : <span className="w-3 h-3 flex items-center justify-center rounded-full border border-current text-[8px]">{i + 1}</span>}
                  {s}
                </span>
                {step === s && <motion.div layoutId="nav-pill" className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600 mx-4" />}
              </button>
            );
          })}
        </nav>

        <div className="flex gap-6 border-l border-slate-200 pl-6 h-10 items-center">
          <div className="text-right">
            <p className="text-[9px] font-black uppercase text-slate-400">Status</p>
            <div className="flex items-center gap-1.5 justify-end">
              <span className="text-xs font-bold text-emerald-600 font-mono italic">ACTIVE</span>
              <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
            </div>
          </div>
        </div>
      </header>

      <main className="p-6 md:p-10 max-w-7xl mx-auto">
        {fromForgeFlow && !draft.reference?.historicalPlan && (step === 'packing' || step === 'summary') && checks.length === 0 && (
          <TransferPlan orders={shipmentOrders} pallets={pallets} onPrint={generatePDF} />
        )}
        <AnimatePresence mode="wait">
          {step === 'input' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <div className="max-w-3xl mx-auto">
                {buildError && <p role="alert" className="mb-3 text-sm text-rose-700">{buildError}</p>}
                {paperworkMode && <div className="mb-3 rounded-lg border border-teal-200 bg-teal-50 p-4">
                  <strong>Planning from paperwork</strong> · <a className="underline" href="?forgeflow=1">Return to verified PO lookup</a>
                </div>}
                {fromForgeFlow && !paperworkMode ? (
                  <ShipmentOrders catalog={boxLibrary} orders={shipmentOrders} setOrders={setShipmentOrders}
                    packingMode={packingMode} setMode={setPackingMode} onContinue={handleOptimization} />
                ) : <AstraOrderInput
                  boxLibrary={boxLibrary}
                  initial={draft}
                  Uploader={SO_Uploader}
                  onNext={handleOptimization} 
                  packingMode={packingMode}
                  onPackingModeChange={setPackingMode}
                />}
              </div>
            </motion.div>
          )}
          {step === 'consolidation' && (
            <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }}>
               <div className="max-w-5xl mx-auto">
                <ConsolidationStep 
                  orderItems={draft.items}
                  initialUnits={units} 
                  boxLibrary={boxLibrary}
                  standardBoxLibrary={standardBoxLibrary}
                  onNext={result => { setUnits(result); setStep('confirmation'); }} 
                  onBack={() => setStep('input')} 
                />
              </div>
            </motion.div>
          )}
          {step === 'confirmation' && (
            <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
               <div className="max-w-4xl mx-auto">
                <ConfirmationGate
                  boxesToPack={units}
                  palletLibrary={palletLibrary}
                  onConfirm={(_, solution) => { setPallets(solution); setStep('packing'); }}
                  onBack={() => setStep(packingMode === 'bulk' ? 'consolidation' : 'input')}
                  sosConfig={sosConfig}
                />
              </div>
            </motion.div>
          )}
          {step === 'packing' && (
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              className="min-h-[700px]"
            >
              <PackingStep 
                pallets={pallets} 
                onComplete={() => setStep('summary')} 
                onEditOrder={() => setStep('input')}
                sosConfig={sosConfig}
              />
            </motion.div>
          )}
          {step === 'summary' && (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="max-w-2xl mx-auto text-center space-y-8">
              <div className="bg-white p-10 rounded-sm border border-slate-200 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-600/5 -mr-16 -mt-16 rounded-full" />
                
                <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center text-emerald-600 mx-auto mb-6">
                  <CheckCircle2 size={32} />
                </div>
                <h2 className="text-slate-900 font-black text-3xl uppercase tracking-widest mb-4">{draft.reference?.historicalPlan ? 'Historical pallet plan' : 'Pallet manifest'}</h2>
                
                <div className="grid grid-cols-3 gap-4 text-left border-y border-slate-100 py-8 my-8">
                  <div>
                    <p className="text-slate-400 text-[10px] uppercase font-black tracking-widest mb-1">Total Weight</p>
                    <p className="text-slate-900 font-mono font-bold text-xl">{formatWeight(pallets.reduce((s, p) => s + p.items.reduce((i, it) => i + getBoxWeight(it.box), 0) + p.tareWeight, 0))}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 text-[10px] uppercase font-black tracking-widest mb-1">Total Items</p>
                    <p className="text-slate-900 font-mono font-bold text-xl">{pallets.reduce((s, p) => s + p.items.length, 0)}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 text-[10px] uppercase font-black tracking-widest mb-1">Placement checks</p>
                    <p className={cn('font-mono font-bold text-xl', checks.length ? 'text-rose-700' : 'text-emerald-700')}>{checks.length ? 'Review' : 'Passed'}</p>
                  </div>
                </div>

                {checks.length > 0 && <p role="alert" className="text-sm text-rose-700">{checks.join(' ')}</p>}
                {draft.reference && <p className="text-sm text-slate-700">{draft.reference.customer} · PO {draft.reference.customerPO} · SO {draft.reference.number}</p>}
                <div className="space-y-4">
                  <div className="text-left bg-slate-50 p-6 rounded-sm border border-slate-100">
                    <label className="text-[10px] uppercase font-black text-slate-500 mb-2 block">Final Ship Record (SO Number)</label>
                    <div className="flex gap-4">
                       <input 
                        type="text" 
                        value={bolNumber} readOnly={Boolean(draft.reference)}
                        onChange={(e) => setBolNumber(e.target.value)}
                        placeholder="ENTER SO ID"
                        className="flex-1 bg-white border border-slate-200 p-3 rounded-sm font-mono text-slate-900 text-sm focus:border-indigo-600 outline-none transition-colors"
                      />
                      <button 
                        onClick={generatePDF} disabled={checks.length > 0}
                        className="px-8 bg-slate-900 hover:bg-slate-800 text-white font-black uppercase text-xs tracking-widest rounded-sm transition-all"
                      >
                        Generate PDF
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <button 
                onClick={startNew}
                className="text-slate-400 hover:text-indigo-600 uppercase font-black text-[10px] tracking-widest transition-colors flex items-center gap-2 mx-auto"
              >
                <ArrowLeft size={14} /> Finalize and Start New
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

    </div>
  );
};
