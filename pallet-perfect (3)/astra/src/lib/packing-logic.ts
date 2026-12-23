import type { Box, Dimensions, PackedItem, Pallet, PalletBase, StandardBox } from '../types';
import { BUFFER, OVERHANG_GRACE } from '../../../src/constants.js';

type Carton = Box | StandardBox;
type Base = Dimensions | PalletBase;
type Unit = { box: Carton; id: string; poses: Dimensions[] };
type Limits = { deck: Dimensions; length: number; width: number; height: number; support: number; payload: number };
type Point = [number, number];
type Bounds = { left: number; right: number; front: number; back: number; top: number };
type Layout = {
  items: PackedItem[];
  bounds: Bounds | null;
  weight: number;
  mass: number;
  momentX: number;
  momentY: number;
  momentZ: number;
  contact: number;
  score: number;
};

const EPS = 0.000001;
const emptyLayout = (): Layout => ({
  items: [], bounds: null, weight: 0, mass: 0, momentX: 0, momentY: 0, momentZ: 0, contact: 0, score: 0
});

export class PackingError extends Error {}

const weightOf = (box: Carton) => 'weight' in box ? box.weight : box.tareWeight;
const labelOf = (box: Carton) => 'sku' in box ? box.sku : box.name;
const validDimensions = (d: Dimensions) => [d.length, d.width, d.height].every(n => Number.isFinite(n) && n > 0);
const limit = (n?: number) => n && n > 0 ? n : Infinity;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const top = (it: PackedItem) => it.position.z + it.dimensions.height;
const overlap = (a: number, sizeA: number, b: number, sizeB: number) =>
  Math.max(0, Math.min(a + sizeA, b + sizeB) - Math.max(a, b));

function baseInfo(base: Base): PalletBase {
  if ('dimensions' in base) return base;
  return { id: 'base', name: 'Pallet', dimensions: base, tareWeight: 45, maxWeight: 2500 };
}

function limitsFor(base: PalletBase, height?: number, width?: number, length?: number, support?: number): Limits {
  if (!validDimensions(base.dimensions) || !Number.isFinite(base.tareWeight) || base.tareWeight < 0 ||
      !Number.isFinite(base.maxWeight) || base.maxWeight <= 0 || base.maxWeight < base.tareWeight) {
    throw new PackingError('Check the pallet dimensions, tare weight and gross weight rating.');
  }
  return {
    deck: base.dimensions,
    length: Math.min(base.dimensions.length + OVERHANG_GRACE, limit(length)),
    width: Math.min(base.dimensions.width + OVERHANG_GRACE, limit(width)),
    height: limit(height),
    support: clamp((support ?? 55) / 100, 0, 1),
    payload: base.maxWeight - base.tareWeight
  };
}

function orientations(d: Dimensions): Dimensions[] {
  const { length: l, width: w, height: h } = d;
  const poses = [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [h, w, l], [w, h, l]];
  const unique = new Map(poses.map(([length, width, height]) => [
    [length, width, height].join('/'), { length, width, height }
  ]));
  return [...unique.values()].sort((a, b) => a.height - b.height || b.length - a.length);
}

function makeUnit(box: Carton, buffered: boolean): Unit {
  if (!validDimensions(box.dimensions) || !Number.isFinite(weightOf(box)) || weightOf(box) < 0) {
    throw new PackingError('Check the carton dimensions and weight for ' + labelOf(box) + '.');
  }
  const { length, width, height } = box.dimensions;
  // PackedItem.box retains the buffered dimensions so manual repacks apply clearance exactly once.
  const ready = buffered ? box : { ...box, dimensions: { length: length + BUFFER, width: width + BUFFER, height: height + BUFFER } };
  return { box: ready, id: crypto.randomUUID(), poses: orientations(ready.dimensions) };
}

function comparedByBase(a: Unit, b: Unit): number {
  const aa = a.poses[0], bb = b.poses[0];
  return bb.length * bb.width - aa.length * aa.width || weightOf(b.box) - weightOf(a.box) ||
    bb.height - aa.height || labelOf(a.box).localeCompare(labelOf(b.box));
}

function boundsWith(bounds: Bounds | null, item: PackedItem): Bounds {
  const { x, y } = item.position;
  const right = x + item.dimensions.length, back = y + item.dimensions.width;
  if (!bounds) return { left: x, right, front: y, back, top: top(item) };
  return {
    left: Math.min(bounds.left, x), right: Math.max(bounds.right, right),
    front: Math.min(bounds.front, y), back: Math.max(bounds.back, back), top: Math.max(bounds.top, top(item))
  };
}

function inBounds(bounds: Bounds, limits: Limits, fixed: boolean): boolean {
  if (bounds.top > limits.height + EPS) return false;
  if (fixed) return bounds.left >= -EPS && bounds.front >= -EPS &&
    bounds.right <= limits.length + EPS && bounds.back <= limits.width + EPS;
  // Automatic builds may grow in any direction, then be translated onto the deck as one group.
  return bounds.right - bounds.left <= limits.length + EPS && bounds.back - bounds.front <= limits.width + EPS;
}

function cross(a: Point, b: Point, c: Point) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function hullContainsCenter(points: Point[], center: Point): boolean {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (ordered: Point[]) => {
    const chain: Point[] = [];
    for (const p of ordered) {
      while (chain.length >= 2 && cross(chain[chain.length - 2], chain[chain.length - 1], p) <= EPS) chain.pop();
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  const hull = [...half(points), ...half(points.reverse())];
  return hull.length >= 3 && hull.every((p, i) => cross(p, hull[(i + 1) % hull.length], center) > EPS);
}

function supportedOnDeck(item: PackedItem, limits: Limits, dx = 0, dy = 0): boolean {
  const x = item.position.x + dx, y = item.position.y + dy;
  const { length, width } = item.dimensions;
  const area = overlap(x, length, 0, limits.deck.length) * overlap(y, width, 0, limits.deck.width);
  return x + length / 2 > EPS && x + length / 2 < limits.deck.length - EPS &&
    y + width / 2 > EPS && y + width / 2 < limits.deck.width - EPS &&
    area > EPS && area + EPS >= length * width * limits.support;
}

function supported(item: PackedItem, supports: PackedItem[], limits: Limits, carriedCenter?: Point): boolean {
  if (Math.abs(item.position.z - limits.deck.height) <= EPS) return true;
  const { x, y } = item.position;
  const { length, width } = item.dimensions;
  const center: Point = carriedCenter ?? [x + length / 2, y + width / 2];
  let area = 0, centerOnCarton = false;
  const points: Point[] = [];
  for (const below of supports) {
    const left = Math.max(x, below.position.x), front = Math.max(y, below.position.y);
    const right = Math.min(x + length, below.position.x + below.dimensions.length);
    const back = Math.min(y + width, below.position.y + below.dimensions.width);
    if (right - left <= EPS || back - front <= EPS) continue;
    area += (right - left) * (back - front);
    centerOnCarton ||= left + EPS < center[0] && center[0] < right - EPS &&
      front + EPS < center[1] && center[1] < back - EPS;
    points.push([left, front], [right, front], [right, back], [left, back]);
  }
  return area > EPS && area + EPS >= limits.support * length * width &&
    (centerOnCarton || hullContainsCenter(points, center));
}

type Load = { mass: number; mx: number; my: number };
type Bearing = { load: Load; supports: PackedItem[] };
const footprintsMeet = (a: PackedItem, b: PackedItem) =>
  overlap(a.position.x, a.dimensions.length, b.position.x, b.dimensions.length) > EPS &&
  overlap(a.position.y, a.dimensions.width, b.position.y, b.dimensions.width) > EPS;

function ownLoad(item: PackedItem): Load {
  const mass = weightOf(item.box);
  return { mass, mx: mass * (item.position.x + item.dimensions.length / 2), my: mass * (item.position.y + item.dimensions.width / 2) };
}

function bearings(items: PackedItem[]): Map<string, Bearing> {
  const result = new Map<string, Bearing>();
  for (const item of items) {
    const supports = items.filter(p => Math.abs(top(p) - item.position.z) <= EPS && footprintsMeet(item, p));
    result.set(item.id, { load: ownLoad(item), supports });
  }
  // A single supporting carton carries the entire upper load. Multiple supporting cartons
  // share the contact polygon; their individual reactions depend on carton stiffness.
  for (const item of [...items].sort((a, b) => b.position.z - a.position.z)) {
    const bearing = result.get(item.id)!;
    if (bearing.supports.length !== 1) continue;
    const below = result.get(bearing.supports[0].id)!.load;
    below.mass += bearing.load.mass;
    below.mx += bearing.load.mx;
    below.my += bearing.load.my;
  }
  return result;
}

function carriesNewLoad(item: PackedItem, below: PackedItem, graph: Map<string, Bearing>, limits: Limits): boolean {
  const added = ownLoad(item);
  let current: PackedItem | undefined = below;
  while (current && current.position.z > limits.deck.height + EPS) {
    const { load, supports } = graph.get(current.id)!;
    const total = load.mass + added.mass;
    if (total && !supported(current, supports, limits, [(load.mx + added.mx) / total, (load.my + added.my) / total])) return false;
    current = supports.length === 1 ? supports[0] : undefined;
  }
  return true;
}

// A touching side contributes its shared area; a single touching edge or corner contributes nothing.
function sideContact(item: PackedItem, neighbors: PackedItem[]): number {
  let area = 0;
  const { x, y, z } = item.position, d = item.dimensions;
  for (const p of neighbors) {
    const h = overlap(z, d.height, p.position.z, p.dimensions.height);
    if (h <= EPS) continue;
    if (Math.abs(x + d.length - p.position.x) <= EPS || Math.abs(p.position.x + p.dimensions.length - x) <= EPS)
      area += h * overlap(y, d.width, p.position.y, p.dimensions.width);
    if (Math.abs(y + d.width - p.position.y) <= EPS || Math.abs(p.position.y + p.dimensions.width - y) <= EPS)
      area += h * overlap(x, d.length, p.position.x, p.dimensions.length);
  }
  return area;
}

function nextLayout(layout: Layout, item: PackedItem, bounds: Bounds, side: number, limits: Limits): Layout {
  const d = item.dimensions, p = item.position;
  const weight = weightOf(item.box), mass = weight || 0.001;
  const nextMass = layout.mass + mass;
  const momentX = layout.momentX + mass * (p.x + d.length / 2);
  const momentY = layout.momentY + mass * (p.y + d.width / 2);
  const momentZ = layout.momentZ + mass * (p.z + d.height / 2 - limits.deck.height);
  const width = bounds.right - bounds.left, depth = bounds.back - bounds.front;
  const deckArea = limits.deck.length * limits.deck.width, scale = Math.sqrt(deckArea);
  const height = bounds.top - limits.deck.height;
  const contact = layout.contact + side;
  const cx = momentX / nextMass - bounds.left, cy = momentY / nextMass - bounds.front;
  // Residual imbalance after shifting the complete group as close as possible to deck center.
  const dx = Math.max(0, cx - limits.deck.length / 2, width - cx - limits.deck.length / 2);
  const dy = Math.max(0, cy - limits.deck.width / 2, depth - cy - limits.deck.width / 2);
  const overhang = Math.max(0, width - limits.deck.length) + Math.max(0, depth - limits.deck.width);
  const score = width * depth / deckArea + 1.7 * height / scale + 0.75 * momentZ / nextMass / scale
    + 1.6 * Math.hypot(dx, dy) / scale + 0.8 * overhang / scale - 0.35 * contact / deckArea;
  return { items: layout.items, bounds, weight: layout.weight + weight, mass: nextMass, momentX, momentY, momentZ, contact, score };
}

function collides(item: PackedItem, neighbors: PackedItem[]): boolean {
  const { x, y } = item.position, d = item.dimensions;
  return neighbors.some(p => overlap(x, d.length, p.position.x, p.dimensions.length) > EPS &&
    overlap(y, d.width, p.position.y, p.dimensions.width) > EPS);
}

function candidateLocations(refs: PackedItem[], dims: Dimensions, fixed: boolean): Point[] {
  const points = new Map<string, Point>();
  const add = (x: number, y: number) => { points.set(x.toFixed(4) + '/' + y.toFixed(4), [x, y]); };
  add(0, 0);
  for (const p of refs) {
    const { x, y } = p.position, right = x + p.dimensions.length, back = y + p.dimensions.width;
    const xs = [x, right - dims.length], ys = [y, back - dims.width];
    for (const alignedX of xs) for (const alignedY of ys) add(alignedX, alignedY);
    for (const alignedY of ys) { add(right, alignedY); add(x - dims.length, alignedY); }
    for (const alignedX of xs) { add(alignedX, back); add(alignedX, y - dims.width); }
    // Centering on a supporting carton and edge combinations in a fixed manual layout.
    add((x + right - dims.length) / 2, (y + back - dims.width) / 2);
    if (fixed) { add(0, back); add(right, 0); }
  }
  return [...points.values()];
}

type Choice = { layout: Layout; item: PackedItem; key: string };

function choicesFor(layout: Layout, unit: Unit, limits: Limits, count: number, fixed: boolean): Layout[] {
  if (layout.weight + weightOf(unit.box) > limits.payload + EPS) return [];
  const levels = [...new Set([limits.deck.height, ...layout.items.map(top)])].sort((a, b) => a - b);
  const best: Choice[] = [];
  let graph: Map<string, Bearing> | undefined;
  for (const z of levels) {
    const supports = layout.items.filter(p => Math.abs(top(p) - z) <= EPS);
    for (const dims of unit.poses) {
      if (z + dims.height > limits.height + EPS || dims.length > limits.length + EPS || dims.width > limits.width + EPS) continue;
      const neighbors = layout.items.filter(p => overlap(z, dims.height, p.position.z, p.dimensions.height) > EPS);
      const refs = [...neighbors, ...supports];
      const item: PackedItem = { id: unit.id, box: unit.box, position: { x: 0, y: 0, z }, dimensions: dims, layer: z, isScanned: false, itemType: 'box' };
      for (const [x, y] of candidateLocations(refs, dims, fixed)) {
        item.position = { x, y, z };
        const bounds = boundsWith(layout.bounds, item);
        if (!inBounds(bounds, limits, fixed) || collides(item, neighbors) || !supported(item, supports, limits)) continue;
        const next = nextLayout(layout, item, bounds, sideContact(item, neighbors), limits);
        if (best.length === count && next.score >= best[count - 1].layout.score - EPS) continue;
        if (supports.some(s => s.position.z > limits.deck.height + EPS)) {
          const beneath = supports.filter(s => footprintsMeet(s, item));
          if (beneath.length === 1 && beneath[0].position.z > limits.deck.height + EPS) {
            graph ??= bearings(layout.items);
            if (!carriesNewLoad(item, beneath[0], graph, limits)) continue;
          }
        }
        if (fixed && Math.abs(z - limits.deck.height) <= EPS && !supportedOnDeck(item, limits)) continue;
        if (!fixed && (bounds.right - bounds.left > limits.deck.length || bounds.back - bounds.front > limits.deck.width)) {
          const [dx, dy] = centerShift(next, limits);
          const validOnDeck = (p: PackedItem) => Math.abs(p.position.z - limits.deck.height) > EPS || supportedOnDeck(p, limits, dx, dy);
          if (!validOnDeck(item) || !layout.items.every(validOnDeck)) continue;
        }
        // Mirroring a placement gives the same bounds, height, contact and balance score.
        // Keep a genuinely different option available for the next carton.
        const key = [bounds.right - bounds.left, bounds.back - bounds.front, bounds.top, next.score]
          .map(n => n.toFixed(5)).join('/');
        if (best.some(b => b.key === key)) continue;
        best.push({ layout: next, item: { ...item }, key });
        best.sort((a, b) => a.layout.score - b.layout.score);
        if (best.length > count) best.pop();
      }
    }
    // Broad orders use a low-layer greedy pass; small mixed orders compare all support levels.
    if (count === 1 && best.length) break;
  }
  return best.map(b => ({ ...b.layout, items: [...layout.items, b.item] }));
}

function compareLayouts(a: Layout, b: Layout): number {
  return b.items.length - a.items.length || a.score - b.score;
}

function buildOne(units: Unit[], fixedItems: PackedItem[], limits: Limits, fixed: boolean, beam: number): Layout {
  let initial = emptyLayout();
  for (const item of fixedItems) {
    const next = nextLayout(initial, item, boundsWith(initial.bounds, item), sideContact(item, initial.items), limits);
    initial = { ...next, items: [...initial.items, item] };
  }
  let layouts = [initial];
  for (const unit of units) {
    const survivors: Layout[] = [];
    for (const layout of layouts) {
      const moves = choicesFor(layout, unit, limits, beam, fixed);
      survivors.push(...(moves.length ? moves : [layout]));
    }
    survivors.sort(compareLayouts);
    const signatures = new Set<string>();
    layouts = survivors.filter(state => {
      const b = state.bounds;
      const key = [state.items.length, state.score.toFixed(6), b && (b.right - b.left).toFixed(5),
        b && (b.back - b.front).toFixed(5), b?.top.toFixed(5)].join('/');
      if (signatures.has(key)) return false;
      signatures.add(key);
      return true;
    }).slice(0, beam);
  }
  return layouts[0];
}

function chooseLayout(units: Unit[], fixed: PackedItem[], limits: Limits, anchored: boolean): Layout {
  const mixed = units.some(u => u.poses[0].length !== units[0].poses[0].length || u.poses[0].width !== units[0].poses[0].width ||
      u.poses[0].height !== units[0].poses[0].height || weightOf(u.box) !== weightOf(units[0].box));
  const beam = mixed && units.length <= 14 && fixed.length <= 14 ? 5 : 1;
  const byBase = [...units].sort(comparedByBase);
  let best = buildOne(byBase, fixed, limits, anchored, beam);
  if (beam > 1) {
    const byWeight = [...byBase].sort((a, b) => weightOf(b.box) - weightOf(a.box) || comparedByBase(a, b));
    if (byWeight.some((u, i) => u !== byBase[i])) {
      const alternate = buildOne(byWeight, fixed, limits, anchored, beam);
      if (compareLayouts(alternate, best) < 0) best = alternate;
    }
  }
  return best;
}

function centerShift(layout: Layout, limits: Limits): Point {
  const b = layout.bounds!;
  const shift = (moment: number, start: number, end: number, deck: number, max: number) =>
    clamp(deck / 2 - moment / layout.mass, -start, Math.max(-start, Math.min(max, Math.max(deck, end - start)) - end));
  return [shift(layout.momentX, b.left, b.right, limits.deck.length, limits.length),
    shift(layout.momentY, b.front, b.back, limits.deck.width, limits.width)];
}

function centeredItems(layout: Layout, limits: Limits): PackedItem[] {
  if (!layout.bounds) return [];
  const [dx, dy] = centerShift(layout, limits);
  return layout.items.map(item => ({ ...item, position: { ...item.position, x: item.position.x + dx, y: item.position.y + dy } }));
}

function unavailable(unit: Unit, limits: Limits): PackingError {
  const reason = weightOf(unit.box) > limits.payload
    ? 'the gross pallet weight limit'
    : 'the available dimensions, height or support';
  return new PackingError('Could not place ' + labelOf(unit.box) + ' within ' + reason + '. Choose a different pallet or review the carton.');
}

export function packPallets(
  lines: { box: Carton; quantity: number }[], bases: Base | Base[],
  maxHeight?: number, maxWidth?: number, maxLength?: number, minSupportOverlap?: number
): Pallet[] {
  let pending: Unit[] = [];
  for (const line of lines) {
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 0) throw new PackingError('Check the whole-carton quantity for ' + labelOf(line.box) + '.');
    for (let i = 0; i < line.quantity; i++) pending.push(makeUnit(line.box, false));
  }
  const selected = (Array.isArray(bases) ? bases : [bases]).map(baseInfo);
  if (pending.length && !selected.length) throw new PackingError('Select a pallet for this load.');
  const pallets: Pallet[] = [];
  while (pending.length) {
    const base = selected[Math.min(pallets.length, selected.length - 1)];
    const limits = limitsFor(base, maxHeight, maxWidth, maxLength, minSupportOverlap);
    const plan = chooseLayout(pending, [], limits, false);
    if (!plan.items.length) throw unavailable(pending[0], limits);
    const items = centeredItems(plan, limits);
    const id = pallets.length + 1;
    pallets.push({ id: 'pallet-' + id, name: 'Pallet ' + id, dimensions: base.dimensions,
      tareWeight: base.tareWeight, maxWeight: base.maxWeight, items });
    const assigned = new Set(items.map(it => it.id));
    pending = pending.filter(u => !assigned.has(u.id));
  }
  return pallets;
}

export function inspectPallet(
  pallet: Pallet, maxHeight?: number, maxWidth?: number, maxLength?: number, minSupportOverlap?: number
): { valid: boolean; issues: string[] } {
  const issues = new Set<string>();
  let limits: Limits;
  try { limits = limitsFor(pallet, maxHeight, maxWidth, maxLength, minSupportOverlap); }
  catch (err) { return { valid: false, issues: [err instanceof Error ? err.message : 'Check the pallet configuration.'] }; }
  let total = 0;
  const graph = bearings(pallet.items);
  for (let i = 0; i < pallet.items.length; i++) {
    const it = pallet.items[i], name = labelOf(it.box), weight = weightOf(it.box);
    total += weight;
    if (!validDimensions(it.dimensions) || !Object.values(it.position).every(Number.isFinite) || !Number.isFinite(weight) || weight < 0) {
      issues.add('Check dimensions, position and weight for ' + name + '.');
      continue;
    }
    if (!inBounds(boundsWith(null, it), limits, true) || it.position.z < limits.deck.height - EPS)
      issues.add(name + ' is outside the pallet limits.');
    const others = pallet.items.filter((_, j) => j !== i);
    if (collides(it, others.filter(p => overlap(it.position.z, it.dimensions.height, p.position.z, p.dimensions.height) > EPS)))
      issues.add(name + ' overlaps another carton.');
    const { load, supports } = graph.get(it.id)!;
    const center: Point | undefined = load.mass ? [load.mx / load.mass, load.my / load.mass] : undefined;
    const restsOn = Math.abs(it.position.z - limits.deck.height) <= EPS ? supportedOnDeck(it, limits) :
      supported(it, supports, limits) && supported(it, supports, limits, center);
    if (!restsOn)
      issues.add(name + ' lacks supported area or support under its center of weight.');
  }
  if (total > limits.payload + EPS) issues.add('Gross weight exceeds the selected pallet rating.');
  return { valid: issues.size === 0, issues: [...issues] };
}

export function repackPallet(
  fixedItems: PackedItem[], boxes: Carton[], base: Base,
  maxHeight?: number, maxWidth?: number, maxLength?: number, minSupportOverlap?: number
): PackedItem[] {
  const info = baseInfo(base), limits = limitsFor(info, maxHeight, maxWidth, maxLength, minSupportOverlap);
  const fixedCheck = inspectPallet({ ...info, items: fixedItems }, maxHeight, maxWidth, maxLength, minSupportOverlap);
  if (!fixedCheck.valid) throw new PackingError(fixedCheck.issues.join(' '));
  const units = boxes.map(box => makeUnit(box, true));
  const layout = chooseLayout(units, fixedItems, limits, true);
  if (layout.items.length !== fixedItems.length + units.length) {
    const assigned = new Set(layout.items.map(it => it.id));
    throw unavailable(units.find(u => !assigned.has(u.id))!, limits);
  }
  return layout.items;
}
