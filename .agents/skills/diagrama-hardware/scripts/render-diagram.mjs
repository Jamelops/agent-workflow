#!/usr/bin/env node
/**
 * render-diagram.mjs — geometric self-check + SVG→PNG render for the diagrama-hardware skill.
 *
 * Usage:
 *   node render-diagram.mjs input.svg [output.png] [--width N] [--force] [--no-render] [--json]
 *
 * What it does, in this order:
 *   1. Parses the SVG (translate-only on <g>; content of <defs>/<symbol>/<marker> is ignored).
 *   2. Runs geometric checks:
 *        FAIL  content outside the viewBox / box over box / wire crossing a box interior /
 *              meaningful element leaking out of its panel
 *        WARN  viewBox slack > 48 / gap between boxes < 16 / label over someone else's box /
 *              label over label / loose wire end / arrowhead too close to the edge
 *   3. If there is no FAIL (or with --force), renders the PNG:
 *        tries  npx @resvg/resvg-js-cli  →  resvg  →  magick
 *
 * Exit: 0 clean or only WARN · 2 has a FAIL · 3 parse/file error ·
 *       4 no renderer installed (every attempt was "command not found") ·
 *       5 a renderer exists and ran, but rejected the SVG — its real stderr is printed
 *         above and the defect is in the file, not in the environment.
 *
 * Conventions the SVG must follow for the check to work (see references/layout-engine.md):
 *   - Real elements marked with class: "panel" "box" "wire" "pin" "label".
 *   - A box's <text> gets data-owner="<box id>".
 *   - A symbol's <use> gets data-w and data-h with the area it occupies.
 *   - <g> only with transform translate(x,y) or translate(x y). No scale/rotate on a group with
 *     a checked element inside.
 *   - A connector is a <line>, <polyline> or <path> with only M/L/H/V (no curves).
 */

import { readFileSync, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, extname } from 'node:path';

// ---------- args ----------
const argv = process.argv.slice(2);
if (argv.length === 0 || argv[0].startsWith('--')) {
  console.error('usage: node render-diagram.mjs input.svg [output.png] [--width N] [--force] [--no-render] [--json]');
  process.exit(3);
}
const inPath = argv[0];
let outPath = argv[1] && !argv[1].startsWith('--') ? argv[1] : inPath.replace(/\.svg$/i, '') + '.png';
const opt = {
  width: 1600,
  force: argv.includes('--force'),
  noRender: argv.includes('--no-render'),
  json: argv.includes('--json'),
};
const wIdx = argv.indexOf('--width');
if (wIdx !== -1 && argv[wIdx + 1]) opt.width = parseInt(argv[wIdx + 1], 10);

if (!existsSync(inPath)) { console.error(`file not found: ${inPath}`); process.exit(3); }
const src = readFileSync(inPath, 'utf8');

// ---------- viewBox ----------
const vbM = src.match(/\bviewBox\s*=\s*"([-\d.\s]+)"/);
if (!vbM) { console.error('SVG without a viewBox — layout-engine.md requires a computed viewBox.'); process.exit(3); }
const [vbX, vbY, vbW, vbH] = vbM[1].trim().split(/[\s,]+/).map(Number);

// ---------- mini-parser: tag sequence, translate stack ----------
const attrRe = /([\w:-]+)\s*=\s*"([^"]*)"/g;
function attrs(s) { const o = {}; let m; while ((m = attrRe.exec(s))) o[m[1]] = m[2]; return o; }
function translateOf(tf) {
  if (!tf) return [0, 0];
  const m = tf.match(/translate\(\s*([-\d.]+)[\s,]+([-\d.]+)\s*\)/) || tf.match(/translate\(\s*([-\d.]+)\s*\)/);
  if (!m) return [0, 0];
  return [parseFloat(m[1]), m[2] !== undefined ? parseFloat(m[2]) : 0];
}
function num(v, d = 0) { const n = parseFloat(v); return Number.isFinite(n) ? n : d; }

const tagRe = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"]|"[^"]*")*?)(\/?)>/g;
const SKIP = new Set(['defs', 'symbol', 'marker', 'linearGradient', 'radialGradient', 'clipPath', 'mask', 'pattern']);
const CONTAINERS = new Set(['g', 'svg', 'a']);

const stack = [[0, 0]];              // accumulated translate
let skipDepth = 0;
const reportLater = [];              // [level, msg] collected during the parse
const boxes = [], wires = [], labels = [], pins = [], allBB = [], arrows = [], panels = [];
const panelStack = [];               // active panel(s), to check content bounds
const fontStack = [{ size: 12, mono: false }];

function curOff() { let x = 0, y = 0; for (const [dx, dy] of stack) { x += dx; y += dy; } return [x, y]; }
function curFont() { return fontStack[fontStack.length - 1]; }

let m;
while ((m = tagRe.exec(src))) {
  const [, close, rawName, attrStr, selfClose] = m;
  const name = rawName;
  const isClose = close === '/';
  const isSelf = selfClose === '/';

  if (isClose) {
    if (SKIP.has(name)) { if (skipDepth > 0) skipDepth--; continue; }
    if (CONTAINERS.has(name)) {
      if (stack.length > 1) stack.pop();
      if (fontStack.length > 1) fontStack.pop();
      if (panelStack.length) panelStack.pop();
    }
    continue;
  }
  if (skipDepth > 0) { if (SKIP.has(name) && !isSelf) skipDepth++; continue; }
  if (SKIP.has(name)) { if (!isSelf) skipDepth++; continue; }

  const a = attrs(attrStr);

  if (CONTAINERS.has(name)) {
    if (!isSelf) {
      stack.push(translateOf(a.transform));
      const f = { ...curFont() };
      if (a['font-size']) f.size = num(a['font-size'], f.size);
      if (a['font-family']) f.mono = /mono/i.test(a['font-family']);
      fontStack.push(f);
      const gcls = (a.class || '').split(/\s+/);
      if (gcls.includes('panel') && (a['data-w'] || a['data-h'])) {
        const [px, py] = curOff();
        const p = { id: a.id || `panel@${px.toFixed(0)},${py.toFixed(0)}`,
                    x1: px, y1: py, x2: px + num(a['data-w']), y2: py + num(a['data-h']), depth: stack.length };
        panels.push(p); panelStack.push(p);
      } else {
        panelStack.push(null);
      }
    }
    continue;
  }

  // leaf
  const [ox, oy] = curOff();
  const [lx, ly] = translateOf(a.transform);
  const gx = ox + lx, gy = oy + ly;
  const cls = (a.class || '').split(/\s+/);
  let bb = null, segs = null;

  if (name === 'rect') {
    const x = gx + num(a.x), y = gy + num(a.y), w = num(a.width), h = num(a.height);
    bb = { x1: x, y1: y, x2: x + w, y2: y + h };
  } else if (name === 'circle') {
    const cx = gx + num(a.cx), cy = gy + num(a.cy), r = num(a.r);
    bb = { x1: cx - r, y1: cy - r, x2: cx + r, y2: cy + r };
    if (cls.includes('pin')) pins.push({ x: cx, y: cy });
  } else if (name === 'ellipse') {
    const cx = gx + num(a.cx), cy = gy + num(a.cy), rx = num(a.rx), ry = num(a.ry);
    bb = { x1: cx - rx, y1: cy - ry, x2: cx + rx, y2: cy + ry };
  } else if (name === 'line') {
    const x1 = gx + num(a.x1), y1 = gy + num(a.y1), x2 = gx + num(a.x2), y2 = gy + num(a.y2);
    bb = { x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) };
    segs = [[x1, y1, x2, y2]];
  } else if (name === 'polyline' || name === 'polygon') {
    const pts = (a.points || '').trim().split(/[\s,]+/).map(Number);
    const P = [];
    for (let i = 0; i + 1 < pts.length; i += 2) P.push([gx + pts[i], gy + pts[i + 1]]);
    if (P.length) {
      bb = { x1: Math.min(...P.map(p => p[0])), y1: Math.min(...P.map(p => p[1])),
             x2: Math.max(...P.map(p => p[0])), y2: Math.max(...P.map(p => p[1])) };
      segs = [];
      for (let i = 0; i + 1 < P.length; i++) segs.push([...P[i], ...P[i + 1]]);
      if (name === 'polygon' && P.length > 2) segs.push([...P[P.length - 1], ...P[0]]);
    }
  } else if (name === 'path') {
    const d = a.d || '';
    if (/[csqtaCSQTA]/.test(d)) {
      // a curve in a path — if it is a wire, it breaks the convention; still try the rough bbox
      if (cls.includes('wire')) reportLater.push(['WARN', `path with a curve used as a wire (${d.slice(0, 30)}…) — connectors must be M/L/H/V only`]);
    }
    const P = parseLinPath(d, gx, gy);
    if (P.length) {
      bb = { x1: Math.min(...P.map(p => p[0])), y1: Math.min(...P.map(p => p[1])),
             x2: Math.max(...P.map(p => p[0])), y2: Math.max(...P.map(p => p[1])) };
      segs = [];
      for (let i = 0; i + 1 < P.length; i++) segs.push([...P[i], ...P[i + 1]]);
    }
  } else if (name === 'use') {
    const x = gx + num(a.x), y = gy + num(a.y);
    const w = num(a['data-w'], num(a.width)), h = num(a['data-h'], num(a.height));
    if (!a['data-w'] && !a.width) reportLater.push(['WARN', `<use href="${a.href || a['xlink:href'] || '?'}"> without data-w/data-h — bbox cannot be checked`]);
    bb = { x1: x, y1: y, x2: x + (w || 0), y2: y + (h || 0) };
    if (cls.includes('pin')) pins.push({ x: x + (w || 0) / 2, y: y + (h || 0) / 2 });
  } else if (name === 'text') {
    const f = curFont();
    const size = a['font-size'] ? num(a['font-size'], f.size) : f.size;
    const mono = a['font-family'] ? /mono/i.test(a['font-family']) : f.mono;
    const txt = grabText(src, tagRe.lastIndex);
    const charAdv = size * (mono ? 0.60 : 0.52);
    const w = Math.max(1, txt.length) * charAdv;
    const anchor = a['text-anchor'] || 'start';
    const x = gx + num(a.x);
    let x1 = x;
    if (anchor === 'middle') x1 = x - w / 2;
    else if (anchor === 'end') x1 = x - w;
    const y = gy + num(a.y);
    bb = { x1, y1: y - size * 0.80, x2: x1 + w, y2: y + size * 0.25 };
    if (cls.includes('label') || cls.includes('panel-title'))
      labels.push({ bb, owner: a['data-owner'] || null, txt });
  }

  if (bb) {
    const panel = [...panelStack].reverse().find(Boolean) || null;
    allBB.push({ name, cls, bb, panel });
    if (cls.includes('box')) boxes.push({ id: a.id || null, bb });
    if (cls.includes('wire') && segs) wires.push({ id: a.id || null, segs });
    if (a['marker-end'] && segs && segs.length) {
      const last = segs[segs.length - 1];
      arrows.push({ x: last[2], y: last[3] });
    }
  }
}

// ---------- helpers ----------
function parseLinPath(d, ox, oy) {
  const toks = d.match(/[MLHVmlhvZz]|[-+]?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [];
  const P = []; let cx = 0, cy = 0, i = 0, start = null;
  while (i < toks.length) {
    const c = toks[i++];
    const rel = c === c.toLowerCase() && c.toLowerCase() !== 'z';
    if (c === 'M' || c === 'm') {
      const x = parseFloat(toks[i++]), y = parseFloat(toks[i++]);
      cx = rel ? cx + x : x; cy = rel ? cy + y : y; start = [cx, cy]; P.push([ox + cx, oy + cy]);
    } else if (c === 'L' || c === 'l') {
      const x = parseFloat(toks[i++]), y = parseFloat(toks[i++]);
      cx = rel ? cx + x : x; cy = rel ? cy + y : y; P.push([ox + cx, oy + cy]);
    } else if (c === 'H' || c === 'h') {
      const x = parseFloat(toks[i++]); cx = rel ? cx + x : x; P.push([ox + cx, oy + cy]);
    } else if (c === 'V' || c === 'v') {
      const y = parseFloat(toks[i++]); cy = rel ? cy + y : y; P.push([ox + cx, oy + cy]);
    } else if (c === 'Z' || c === 'z') {
      if (start) P.push([ox + start[0], oy + start[1]]);
    }
  }
  return P;
}
function grabText(s, from) {
  const end = s.indexOf('</text>', from);
  if (end === -1) return '';
  return decodeEntities(s.slice(from, end).replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}
function decodeEntities(t) {
  return t
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => cp(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => cp(parseInt(d, 10)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp|mdash|ndash|minus|times|deg|micro|plusmn);/g,
      (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
                   mdash: '—', ndash: '–', minus: '−', times: '×', deg: '°', micro: 'µ', plusmn: '±' }[n]));
  function cp(n) { try { return String.fromCodePoint(n); } catch { return '?'; } }
}
function overlapArea(a, b) {
  const x = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
  const y = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  return x * y;
}
function gap(a, b) {
  const dx = Math.max(a.x1 - b.x2, b.x1 - a.x2, 0);
  const dy = Math.max(a.y1 - b.y2, b.y1 - a.y2, 0);
  if (dx === 0 && dy === 0) return -1;          // overlap
  return Math.max(dx, dy);
}
// Liang–Barsky: length of the segment inside the rectangle (0 if it does not enter)
function segInRect(x1, y1, x2, y2, r) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - r.x1, r.x2 - x1, y1 - r.y1, r.y2 - y1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return 0; }
    else {
      const t = q[i] / p[i];
      if (p[i] < 0) { if (t > t1) return 0; if (t > t0) t0 = t; }
      else { if (t < t0) return 0; if (t < t1) t1 = t; }
    }
  }
  if (t1 <= t0) return 0;
  return Math.hypot(dx, dy) * (t1 - t0);
}

// ---------- checks ----------
const fails = [], warns = [];
for (const [lvl, msg] of reportLater) (lvl === 'FAIL' ? fails : warns).push(msg);

// 1. content inside the viewBox + slack
let maxX = 0, maxY = 0;
for (const e of allBB) {
  maxX = Math.max(maxX, e.bb.x2); maxY = Math.max(maxY, e.bb.y2);
  if (e.bb.x2 > vbX + vbW + 0.5 || e.bb.y2 > vbY + vbH + 0.5 || e.bb.x1 < vbX - 0.5 || e.bb.y1 < vbY - 0.5)
    fails.push(`<${e.name} class="${e.cls.join(' ')}"> leaves the viewBox (bbox ${fmt(e.bb)} vs viewBox ${vbW}×${vbH})`);
}
if (fails.length === 0) {
  if (vbX + vbW - maxX > 48) warns.push(`horizontal viewBox slack = ${(vbX + vbW - maxX).toFixed(0)}px (> 48) — width guessed too large; W should be ~${Math.ceil(maxX) + 24}`);
  if (vbY + vbH - maxY > 48) warns.push(`vertical viewBox slack = ${(vbY + vbH - maxY).toFixed(0)}px (> 48) — height guessed too large; H should be ~${Math.ceil(maxY) + 24}`);
}

// 1b. content inside its own panel (self-explaining file: nothing leaks out of the panel)
const MEANINGFUL = ['box', 'component', 'detail', 'panel-title', 'label', 'wire'];
for (const e of allBB) {
  if (!e.panel) continue;
  if (e.cls.some(c => ['panel-bg', 'panel-frame'].includes(c))) continue;
  if (!e.cls.some(c => MEANINGFUL.includes(c))) continue;
  const p = e.panel, tol = 4;
  const over = e.bb.x2 > p.x2 - tol || e.bb.x1 < p.x1 + tol || e.bb.y2 > p.y2 - tol || e.bb.y1 < p.y1 + tol;
  if (!over) continue;
  const how = `<${e.name} class="${e.cls.join(' ')}"> leaks out of panel #${p.id} (bbox ${fmt(e.bb)} vs panel ${fmt(p)})`;
  if (e.cls.some(c => ['box', 'component', 'detail', 'panel-title'].includes(c))) fails.push(how);
  else warns.push(how);
}

// 2. box × box
for (let i = 0; i < boxes.length; i++)
  for (let j = i + 1; j < boxes.length; j++) {
    const A = boxes[i], B = boxes[j];
    if (overlapArea(A.bb, B.bb) > 0.5) fails.push(`box #${A.id || i} overlaps box #${B.id || j} (${fmt(A.bb)} ∩ ${fmt(B.bb)})`);
    else if (gap(A.bb, B.bb) >= 0 && gap(A.bb, B.bb) < 16) warns.push(`gap between box #${A.id || i} and #${B.id || j} = ${gap(A.bb, B.bb).toFixed(1)}px (< 16)`);
  }

// 3. wire × box interior (rectangle inset by 2px to allow a pin on the edge)
for (const w of wires)
  for (const b of boxes) {
    const r = { x1: b.bb.x1 + 2, y1: b.bb.y1 + 2, x2: b.bb.x2 - 2, y2: b.bb.y2 - 2 };
    if (r.x2 <= r.x1 || r.y2 <= r.y1) continue;
    for (const [x1, y1, x2, y2] of w.segs)
      if (segInRect(x1, y1, x2, y2, r) > 1)
        fails.push(`wire #${w.id || '?'} crosses the interior of box #${b.id || '?'} — detour with an L-shaped route (clearance ≥ 8px)`);
  }

// 4. label × someone else's box  (WARN — estimate)
for (const L of labels)
  for (const b of boxes)
    if (b.id && L.owner !== b.id && overlapArea(L.bb, b.bb) > 2)
      warns.push(`label "${clip(L.txt)}" falls on box #${b.id} (it is not its data-owner) — check the PNG`);

// 5. label × label
for (let i = 0; i < labels.length; i++)
  for (let j = i + 1; j < labels.length; j++)
    if (overlapArea(labels[i].bb, labels[j].bb) > 4)
      warns.push(`labels "${clip(labels[i].txt)}" and "${clip(labels[j].txt)}" overlap`);

// 6. loose wire end (WARN) — OK if it lands on a pin, on the edge/interior of a box
//    or component, or on another wire (bus T-junction)
const compBB = allBB.filter(e => e.cls.includes('component')).map(e => e.bb);
for (const w of wires) {
  const ends = [w.segs[0].slice(0, 2), w.segs[w.segs.length - 1].slice(2, 4)];
  for (const [ex, ey] of ends) {
    const near = pins.some(p => Math.hypot(p.x - ex, p.y - ey) <= 6)
      || boxes.some(b => onEdge(ex, ey, b.bb, 4))
      || compBB.some(c => ex >= c.x1 - 4 && ex <= c.x2 + 4 && ey >= c.y1 - 4 && ey <= c.y2 + 4)
      || wires.some(o => o !== w && o.segs.some(s => ptOnSeg(ex, ey, s, 3)));
    if (!near) warns.push(`end of wire #${w.id || '?'} at (${ex.toFixed(0)},${ey.toFixed(0)}) does not hit a pin / edge / component / other wire`);
  }
}
// 7. arrowhead too close to the edge
for (const p of arrows)
  if (p.x < vbX + 8 || p.y < vbY + 8 || p.x > vbX + vbW - 8 || p.y > vbY + vbH - 8)
    warns.push(`arrowhead at (${p.x.toFixed(0)},${p.y.toFixed(0)}) is < 8px from the viewBox edge`);

function fmt(b) { return `[${b.x1.toFixed(0)},${b.y1.toFixed(0)} → ${b.x2.toFixed(0)},${b.y2.toFixed(0)}]`; }
function clip(s) { return (s || '').length > 24 ? s.slice(0, 24) + '…' : (s || ''); }
function ptOnSeg(px, py, [x1, y1, x2, y2], tol) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1) <= tol;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)) <= tol;
}
function onEdge(x, y, b, tol) {
  const nx = x >= b.x1 - tol && x <= b.x2 + tol, ny = y >= b.y1 - tol && y <= b.y2 + tol;
  return (nx && ny) && (Math.abs(x - b.x1) <= tol || Math.abs(x - b.x2) <= tol || Math.abs(y - b.y1) <= tol || Math.abs(y - b.y2) <= tol);
}

// ---------- report ----------
const summary = {
  input: inPath, viewBox: [vbW, vbH], elements: allBB.length,
  boxes: boxes.length, wires: wires.length, labels: labels.length, pins: pins.length,
  fail: fails, warn: warns,
};
if (opt.json) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(`\n  ${basename(inPath)} — viewBox ${vbW}×${vbH} · ${allBB.length} elements (${boxes.length} boxes, ${wires.length} wires, ${labels.length} labels, ${pins.length} pins)`);
  if (!fails.length && !warns.length) console.log('  ✓ geometric check clean\n');
  for (const f of fails) console.log(`  ✗ FAIL  ${f}`);
  for (const w of warns) console.log(`  !  WARN  ${w}`);
  if (fails.length || warns.length) console.log('');
}

// ---------- render ----------
let renderCode = 0;
if (opt.noRender) {
  console.log('  (--no-render: PNG not generated)');
} else if (fails.length && !opt.force) {
  console.log('  PNG NOT generated — fix the FAILs or run with --force to inspect it anyway.');
  renderCode = 0;
} else {
  const r = renderPng(inPath, outPath, opt.width);
  if (!r.ok && r.ran) {
    // a renderer exists and ran, but did not produce the PNG — the defect is in the SVG, not the environment.
    console.error(`  the renderer "${r.cmd}" ran but produced no PNG (exit ${r.status ?? '?'}):`);
    console.error(indent(r.stderr || r.stdout || '(no output captured)'));
    console.error('  → this is an error in the SVG content, NOT a missing renderer. Fix the SVG above and run again.');
    process.exit(5);
  }
  if (!r.ok) {
    console.error('  no renderer installed — npx @resvg/resvg-js-cli · resvg · magick all returned "command not found".');
    process.exit(4);
  }
  const kb = (statSync(outPath).size / 1024).toFixed(0);
  console.log(`  → ${outPath} (${kb} KB, ${opt.width}px)`);
}

process.exit(fails.length ? 2 : 0);

function indent(s) { return String(s).split('\n').map(l => '    ' + l).join('\n'); }

// Tells "the binary does not even exist" apart from "the binary ran and failed". With shell:true on
// Windows, a missing command does not become ENOENT — it becomes status 1/127 + "not recognized" on stderr.
function looksMissing(r) {
  if (r.error && r.error.code === 'ENOENT') return true;
  if (r.status === 127) return true;
  const s = ((r.stderr || '') + (r.stdout || '')).toLowerCase();
  return /not recognized as an internal or external command|command not found|: not found|no such file or directory/.test(s);
}

function renderPng(svg, png, width) {
  const tries = [
    ['npx', ['--yes', '@resvg/resvg-js-cli', '--fit-width', String(width), svg, png]],
    ['resvg', ['--width', String(width), svg, png]],
    ['magick', ['-density', '200', '-background', 'white', svg, png]],
  ];
  let ran = null;   // first attempt that actually ran (the binary exists) and still failed
  for (const [cmd, args] of tries) {
    const r = spawnSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32' });
    if (!r.error && r.status === 0 && existsSync(png) && statSync(png).size > 0) {
      console.log(`  render: ${cmd}`);
      return { ok: true, cmd };
    }
    if (!looksMissing(r) && !ran) {
      ran = { cmd, status: r.status, stderr: (r.stderr || '').trim(), stdout: (r.stdout || '').trim() };
    }
  }
  return ran ? { ok: false, ran: true, ...ran } : { ok: false, ran: false };
}
