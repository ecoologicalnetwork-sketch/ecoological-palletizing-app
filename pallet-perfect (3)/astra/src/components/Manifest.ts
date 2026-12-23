import type { Pallet } from '../types';
import type { OrderDraft } from './AstraOrderInput';
import { formatInches, formatWeight, getBoxWeight, getBoxSku } from '../../../src/lib/utils';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function downloadManifest(pallets: Pallet[], bolNumber: string, draft: Pick<OrderDraft, 'reference'>) {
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
  return {totalWeight, maxBuildHeight};
}
