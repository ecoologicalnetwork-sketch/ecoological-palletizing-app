/* Display-only geometry. All angles are in radians. */
(function (root) {
  'use strict';
  function orientation(yaw, tilt, roll) {
    const a = Math.cos(yaw), b = Math.sin(yaw);
    const c = Math.cos(tilt), d = Math.sin(tilt);
    const e = Math.cos(roll), f = Math.sin(roll);
    return p => {
      const right = a*p.x + b*p.y;
      const along = -b*p.x + a*p.y;
      const up = c*along + d*p.z;
      return {x:e*right+f*up, y:-f*right+e*up, z:-d*along+c*p.z};
    };
  }

  function midpoint(points, start, end) {
    const length = i => Math.hypot(...['x','y','z'].map(k => points[i][k]-points[i-1][k]));
    let total = 0;
    for (let i=start+1; i<=end; i++) total += length(i);
    let remaining = total/2;
    for (let i=start+1; i<=end; i++) {
      const step = length(i);
      if (step && remaining <= step) {
        const a = points[i-1], b = points[i];
        return Object.fromEntries(['x','y','z'].map(k => [k,a[k]+(b[k]-a[k])*remaining/step]));
      }
      remaining -= step;
    }
    return points[start];
  }

  // Learn a positioning feed only from annotated positioning blocks. Scope it
  // to its tool and units. Unmarked programs can use an explicit selection.
  function markPositioning(program) {
    const known = new Map(), moves = [];
    let tool = '', feed, indexPosition = false;
    for (const block of program.blocks) {
      if (/^\s*%/.test(block.raw)) continue;
      const t = block.code.match(/T\s*(\d+)/i);
      if (t) tool = t[1];
      const f = block.code.match(/F\s*(\d*\.?\d+)/i);
      if (f) feed = Number(f[1]);
      const label = block.raw.slice(block.raw.indexOf('(') < 0 ? block.raw.length : block.raw.indexOf('('));
      if (/\(\s*INDEX POSITION\s*\)/i.test(label)) indexPosition = true;
      if (!block.move) continue;
      const marked = indexPosition || /\(\s*(?:START REMOVAL\b|RETRACT\b|TRAVEL\b|INDEX (?:AT|BEFORE|AFTER)\b)/i.test(label);
      const key = tool + '/' + block.unit;
      // Rotary indexing often uses a low feed shared with real cuts.
      const linear = ['X','Y','Z'].some(k => block.before[k] !== block.after[k]);
      if (marked && linear && f && feed > 0) {
        if (!known.has(key)) known.set(key,new Set());
        known.get(key).add(feed);
      }
      moves.push({line:block.line, key, feed, marked, tool});
      indexPosition = false;
    }
    const byLine = new Map(moves.map(m => [m.line,m]));
    for (const p of program.pts.slice(1)) {
      const m = byLine.get(p.line);
      if (!m) continue;
      p.displayTool = m.tool;
      p.positioning = p.type === 'rapid' || m.marked || !!known.get(m.key)?.has(m.feed);
    }
    return program;
  }

  // Bounds are inclusive indices of segment DESTINATIONS.
  function pass(points, selected, range) {
    if (range) return [range[0]+1, range[1]];
    const p = points[selected];
    if (!p || selected < 1) return null;
    const same = q => q && q.section === p.section && q.displayTool === p.displayTool &&
      !!q.positioning === !!p.positioning && (q.type==='rapid') === (p.type==='rapid');
    let first = selected, last = selected;
    while (first > 1 && same(points[first-1])) --first;
    while (last+1 < points.length && same(points[last+1])) ++last;
    return [first,last];
  }
  root.CncNav = {orientation, midpoint, markPositioning, pass};
})(globalThis);
