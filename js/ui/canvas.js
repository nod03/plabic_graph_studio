/*
 * The canvas: draws every graph as SVG and handles the mouse.
 *
 * World coordinates are screen pixels at zoom 1. A graph g sits in a disk of
 * radius g.r centred at (g.x, g.y); inside it, points use disk coordinates
 * (the unit disk, y up, see js/core/geometry.js). Everything inside the disk
 * is drawn in disk coordinates under one transform, so moving or resizing a
 * graph only changes that transform.
 */
(function (root) {
  'use strict';
  const PGS = root.PGS;
  const G = PGS.geom;
  const M = PGS.model;
  const SG = PGS.strandgeom;
  const U = PGS.util;
  const UI = PGS.ui;
  const NS = 'http://www.w3.org/2000/svg';

  const TOL = 9; // pick tolerance, screen pixels
  const MODE_PARTS = ['vertex', 'edge', 'disk', 'ring', 'label']; // where a click applies a move in M1/M2/M3 mode
  const TAB_H = 26;
  const PX = 1 / 160; // one pixel of a graph of the default radius, in disk units
  const FATAL = { crossing: 1, coincident: 1, outside: 1, badLoop: 1 };
  const RED = '#d43a2f';
  const ORANGE = '#e08a00';
  const GREEN = '#2a9d3f';
  const ACCENT = '#2f6fdb';
  const TITLE_FONT = '600 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  // Colours that change with View > Night mode (the page colours are in css/style.css).
  // Edges, vertices and strands keep their colours, so a graph reads the same in every mode.
  const THEMES = {
    day: { disk: '#ffffff', circle: '#333333', label: '#222222', faceText: '#222222', halo: '#ffffff',
      tab: '#ecece7', tabLine: '#c2c2bc', tabText: '#222222', tabButton: '#666666', handle: '#8a8a85' },
    grey: { disk: '#a7a9ac', circle: '#1f1f1f', label: '#e6e6e3', faceText: '#111111', halo: '#a7a9ac',
      tab: '#55575a', tabLine: '#6a6c70', tabText: '#eeeeea', tabButton: '#c4c4c0', handle: '#a9a9a5' },
    tan: { disk: '#c9b38e', circle: '#2a2118', label: '#efe5d4', faceText: '#1e1810', halo: '#c9b38e',
      tab: '#6b5a45', tabLine: '#82705a', tabText: '#f4ead8', tabButton: '#d6c6ab', handle: '#bcab92' },
  };
  let theme = THEMES.day;

  /** Switch the canvas colours: 'day', 'grey' or 'tan'. */
  function setTheme(name) {
    theme = THEMES[name] || THEMES.day;
    requestRender();
  }

  let app = null;
  let S = null;
  let svg, defs, worldG, graphsG, overlayG;
  const tabs = {}; // uid -> tab geometry in world coordinates
  let drag = null;
  let hover = null; // {hit, move?}
  let pointer = null; // {sp: screen point, wp: world point, shift}
  let renderQueued = false;
  let spaceDown = false;
  let measureCtx = null;
  let titleEditor = null;

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const f4 = (x) => (Math.round(x * 1e4) / 1e4).toString();
  const f2 = (x) => (Math.round(x * 100) / 100).toString();

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function pathD(pts, closed) {
    if (!pts.length) return '';
    let d = 'M' + f4(pts[0][0]) + ' ' + f4(pts[0][1]);
    for (let i = 1; i < pts.length; i++) d += 'L' + f4(pts[i][0]) + ' ' + f4(pts[i][1]);
    return closed ? d + 'Z' : d;
  }

  const CIRCLE_D = 'M1 0A1 1 0 1 0 -1 0A1 1 0 1 0 1 0Z';

  // ---------------------------------------------------------------------------
  // Coordinates and view
  // ---------------------------------------------------------------------------

  function svgPoint(ev) {
    const r = svg.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  }

  function screenToWorld(p) {
    return [(p[0] - S.view.tx) / S.view.z, (p[1] - S.view.ty) / S.view.z];
  }

  function diskToWorld(g, p) {
    return [g.x + g.r * p[0], g.y - g.r * p[1]];
  }

  function worldToDisk(g, w) {
    return [(w[0] - g.x) / g.r, -(w[1] - g.y) / g.r];
  }

  function diskTransform(g) {
    return 'translate(' + f2(g.x) + ' ' + f2(g.y) + ') scale(' + f4(g.r) + ' ' + f4(-g.r) + ')';
  }

  function applyView() {
    worldG.setAttribute('transform', 'translate(' + f2(S.view.tx) + ' ' + f2(S.view.ty) + ') scale(' + S.view.z + ')');
  }

  function viewSize() {
    const r = svg.getBoundingClientRect();
    return [r.width, r.height];
  }

  function zoomAt(sp, factor) {
    const z0 = S.view.z;
    const z1 = clamp(z0 * factor, 0.05, 25);
    const w = screenToWorld(sp);
    S.view.z = z1;
    S.view.tx = sp[0] - w[0] * z1;
    S.view.ty = sp[1] - w[1] * z1;
    applyView();
    app.viewChanged();
  }

  function zoomBy(factor) {
    const [W, H] = viewSize();
    zoomAt([W / 2, H / 2], factor);
  }

  /** World bounding box of a graph, including its tab and labels. */
  function graphBox(g) {
    const m = labelGap(g) + 10;
    const top = g.y - g.r - labelGap(g) - 14 - TAB_H;
    if (g.show.collapsed) {
      const t = tabs[g.uid];
      const w = t ? t.w : 160;
      return [g.x - w / 2, top, g.x + w / 2, top + TAB_H];
    }
    return [g.x - g.r - m, top, g.x + g.r + m, g.y + g.r + m];
  }

  function fitBoxes(boxes, maxZoom) {
    if (!boxes.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of boxes) {
      x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]);
      x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
    }
    const [W, H] = viewSize();
    const z = clamp(Math.min((W * 0.9) / Math.max(1, x1 - x0), (H * 0.86) / Math.max(1, y1 - y0)), 0.05, maxZoom || 2);
    S.view.z = z;
    S.view.tx = W / 2 - ((x0 + x1) / 2) * z;
    S.view.ty = H / 2 - ((y0 + y1) / 2) * z;
    applyView();
    app.viewChanged();
  }

  function zoomToFit() {
    const gs = S.graphs.filter((g) => g.show.graph);
    if (!gs.length) return;
    fitBoxes(gs.map(graphBox), 1.6);
  }

  /** Pan (and if needed zoom out) so that g is in the part of the canvas not covered by the windows. */
  function ensureVisible(g) {
    const b = graphBox(g);
    const [fx0, fy0, fx1, fy1] = freeRect();
    const z = S.view.z;
    const sx0 = b[0] * z + S.view.tx, sy0 = b[1] * z + S.view.ty;
    const sx1 = b[2] * z + S.view.tx, sy1 = b[3] * z + S.view.ty;
    if (sx0 >= fx0 && sy0 >= fy0 && sx1 <= fx1 && sy1 <= fy1) return;
    let zz = z;
    const fw = fx1 - fx0;
    const fh = fy1 - fy0;
    if ((b[2] - b[0]) * z > fw * 0.95 || (b[3] - b[1]) * z > fh * 0.95) {
      zz = clamp(Math.min((fw * 0.92) / (b[2] - b[0]), (fh * 0.92) / (b[3] - b[1])), 0.05, z);
    }
    S.view.z = zz;
    S.view.tx = (fx0 + fx1) / 2 - ((b[0] + b[2]) / 2) * zz;
    S.view.ty = (fy0 + fy1) / 2 - ((b[1] + b[3]) / 2) * zz;
    applyView();
    app.viewChanged();
  }

  /**
   * The part of the canvas (screen rectangle [x0, y0, x1, y1]) not covered by
   * the Visibility window on the left or the console on the right, when they
   * are in their usual places.
   */
  function freeRect() {
    const [W, H] = viewSize();
    const top = svg.getBoundingClientRect().top;
    let left = 0;
    let right = W;
    const vis = document.getElementById('win-vis');
    const con = document.getElementById('win-console');
    if (vis && vis.style.display !== 'none') {
      const r = vis.getBoundingClientRect();
      if (r.left < W * 0.3 && r.right < W * 0.45) left = Math.max(left, r.right + 8);
    }
    if (con && con.style.display !== 'none') {
      const r = con.getBoundingClientRect();
      if (r.right > W * 0.7 && r.left > W * 0.4 && r.top - top < H * 0.75) right = Math.min(right, r.left - 8);
    }
    if (right - left < 380) {
      left = 0;
      right = W;
    }
    return [left, 0, right, H];
  }

  /** Screen point in the middle of the canvas area not covered by the two windows. */
  function freeCentre() {
    const [x0, , x1, H] = freeRect();
    return [(x0 + x1) / 2, H / 2 - 10];
  }

  function viewCentre() {
    return screenToWorld(freeCentre());
  }

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------

  function labelGap(g) {
    return Math.max(13, 0.1 * g.r);
  }

  function measure(text) {
    if (!measureCtx) {
      measureCtx = document.createElement('canvas').getContext('2d');
      measureCtx.font = TITLE_FONT;
    }
    return measureCtx.measureText(text).width;
  }

  /** Graphs in drawing order: the selected graph last (on top). */
  function drawOrder() {
    const out = S.graphs.filter((g) => g.uid !== S.selected);
    const sel = S.graphs.find((g) => g.uid === S.selected);
    if (sel) out.push(sel);
    return out;
  }

  function requestRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(render);
  }

  function render() {
    renderQueued = false;
    if (!svg) return;
    applyView();
    defs.textContent = '';
    graphsG.textContent = '';
    for (const uid in tabs) delete tabs[uid];
    for (const g of drawOrder()) {
      if (!g.show.graph) continue;
      try {
        drawGraph(g);
      } catch (err) {
        console.error(err);
      }
    }
    drawOverlay();
  }

  function minEdgeLength(g) {
    let m = Infinity;
    for (const eid in g.edges) m = Math.min(m, G.polylineLength(M.edgePoints(g, eid)));
    return isFinite(m) ? m : 0.3;
  }

  function styleFor(g, D) {
    const delta = D.ctx ? D.ctx.delta : Math.max(0.006, Math.min(0.03, 0.14 * minEdgeLength(g)));
    return {
      delta,
      edgeW: Math.min(2.1 * PX, 0.75 * delta),
      strandW: Math.min(1.7 * PX, 0.6 * delta),
      vr: clamp(1.3 * delta, 0.006, 4.6 * PX),
      vStroke: Math.min(1.3 * PX, 0.35 * delta),
      circleW: 1.4 * PX,
    };
  }

  /** Drawing data for a graph, cached with its analysis. */
  function drawData(g) {
    const A = app.analyse(g);
    const D = app.drawCache(g);
    if (D.ctx === undefined) {
      D.ctx = null;
      if (A.drawable) {
        try {
          D.ctx = SG.context(g, A);
        } catch (err) {
          console.error(err);
        }
      }
    }
    if (!D.st) D.st = styleFor(g, D);
    if (!D.strands) D.strands = {};
    if (!D.regions) D.regions = {};
    return { A, D, st: D.st };
  }

  function drawGraph(g) {
    const { A, D, st } = drawData(g);
    const sh = g.show;
    const grp = el('g', { 'data-uid': g.uid }, graphsG);
    if (!sh.collapsed) {
      const disk = el('g', { transform: diskTransform(g) }, grp);
      el('circle', { cx: 0, cy: 0, r: 1, fill: theme.disk }, disk);
      if (sh.regions && D.ctx) drawRegions(disk, g, A, D);
      el('circle', { cx: 0, cy: 0, r: 1, fill: 'none', stroke: theme.circle, 'stroke-width': st.circleW }, disk);
      if (sh.edges) drawEdges(disk, g, st);
      if (sh.strands && D.ctx) drawStrands(disk, g, A, D, st);
      drawProblems(disk, g, A, st);
      drawVertices(disk, g, st, sh.edges);
      if (sh.faceLabels && D.ctx) drawFaceLabels(grp, g, A, D);
      if (sh.labels) drawBoundaryLabels(grp, g);
      drawResizeHandle(grp, g);
    }
    drawTab(grp, g);
  }

  function drawEdges(parent, g, st) {
    const grp = el('g', { fill: 'none', stroke: '#1f1f1f', 'stroke-width': st.edgeW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, parent);
    for (const eid in g.edges) el('path', { d: pathD(M.edgePoints(g, eid)) }, grp);
  }

  function drawStrands(parent, g, A, D, st) {
    const sh = g.show;
    const grp = el('g', { fill: 'none', 'stroke-width': st.strandW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, parent);
    // arrowheads: stealth-shaped, at the end of each strand (where it reaches
    // its boundary vertex); a closed strand has no end, so its arrow is halfway
    const ah = Math.max(3.6 * st.strandW, 0.013);
    const len = 1.5 * ah;
    const halfW = 0.65 * ah;
    const head = (tip, dvec) => SG.arrowHead(tip, dvec, len, halfW);
    for (const T of A.trips) {
      if (T.kind === 'oneway' && sh.strandOff[T.to]) continue;
      let pts = D.strands[T.id];
      if (!pts) {
        try {
          pts = D.strands[T.id] = SG.strandPoints(D.ctx, T);
        } catch (err) {
          console.error(err);
          continue;
        }
      }
      if (pts.length < 2) continue;
      const colour = T.kind === 'oneway' ? U.strandColour(T.to) : '#555555';
      const end = T.kind === 'oneway' ? SG.arrowAtEnd(pts, 0.55 * st.vr, len) : null;
      el('path', {
        d: pathD(end ? end.trimmed : pts), stroke: colour,
        'stroke-dasharray': T.kind === 'round' ? f4(4 * st.strandW) + ' ' + f4(3 * st.strandW) : null,
      }, grp);
      let shape;
      if (end) shape = head(end.tip, end.dir);
      else {
        const ar = SG.arrowAt(pts, 0.5);
        shape = head(G.add(ar.point, G.mul(ar.dir, len / 2)), ar.dir);
      }
      el('path', { d: pathD(shape, true), fill: colour, stroke: colour, 'stroke-width': f4(0.25 * st.strandW) }, grp);
    }
  }

  function drawVertices(parent, g, st, showInternal) {
    const grp = el('g', {}, parent);
    for (const vid in g.verts) {
      const v = g.verts[vid];
      const p = M.vpos(g, vid);
      if (v.kind === 'boundary') {
        el('circle', { cx: f4(p[0]), cy: f4(p[1]), r: f4(0.55 * st.vr), fill: '#1f1f1f' }, grp);
      } else if (showInternal) {
        el('circle', {
          cx: f4(p[0]), cy: f4(p[1]), r: f4(st.vr), fill: v.kind === 'white' ? '#ffffff' : '#1f1f1f',
          stroke: '#1f1f1f', 'stroke-width': f4(st.vStroke),
        }, grp);
      }
    }
  }

  function drawProblems(parent, g, A, st) {
    const probs = A.problems || [];
    if (!probs.length) return;
    const grp = el('g', { fill: 'none', 'stroke-linecap': 'round' }, parent);
    for (const p of probs) {
      const colour = FATAL[p.type] || (p.type === 'boundaryDegree' && p.verts && M.degree(g, p.verts[0]) > 1) ? RED : ORANGE;
      for (const eid of p.edges || []) {
        if (!g.edges[eid]) continue;
        el('path', { d: pathD(M.edgePoints(g, eid)), stroke: colour, 'stroke-width': 6 * PX, 'stroke-opacity': 0.45 }, grp);
      }
      for (const vid of p.verts || []) {
        if (!g.verts[vid]) continue;
        const q = M.vpos(g, vid);
        el('circle', { cx: f4(q[0]), cy: f4(q[1]), r: f4(st.vr * 1.9), stroke: colour, 'stroke-width': 2 * PX }, grp);
      }
    }
  }

  function fillFor(g, set) {
    if (set.length === 1) return { fill: U.strandColour(set[0]), 'fill-opacity': 0.28 };
    const id = 'pat-' + g.uid + '-' + set.join('-');
    if (!defs.querySelector('#' + id)) {
      const w = 4 * PX;
      const pat = el('pattern', {
        id, patternUnits: 'userSpaceOnUse', width: f4(w * set.length), height: f4(w * set.length), patternTransform: 'rotate(45)',
      }, defs);
      set.forEach((i, k) => el('rect', { x: f4(k * w), y: 0, width: f4(w), height: f4(w * set.length), fill: U.strandColour(i), 'fill-opacity': 0.42 }, pat));
    }
    return { fill: 'url(#' + id + ')' };
  }

  function drawRegions(parent, g, A, D) {
    const b = M.boundaryOrder(g).length;
    const labels = [];
    for (let i = 1; i <= b; i++) if (g.show.regionOn[i]) labels.push(i);
    if (!labels.length) return;
    const key = labels.join(',') + (g.show.edges ? ':faces' : ':strands');
    let plan = D.regions[key];
    if (!plan) {
      try {
        plan = D.regions[key] = SG.regionPlan(D.ctx, labels, g.show.edges);
      } catch (err) {
        console.error(err);
        return;
      }
    }
    const grp = el('g', {}, parent);
    if (plan.mode === 'faces') {
      for (const it of plan.items) el('path', Object.assign({ d: pathD(it.poly, true), stroke: 'none' }, fillFor(g, it.set)), grp);
      return;
    }
    const made = new Set();
    const clipId = (i, inside) => {
      const id = 'clip-' + g.uid + '-' + (inside ? 'in' : 'out') + '-' + i;
      if (!made.has(id)) {
        made.add(id);
        const cp = el('clipPath', { id }, defs);
        let d = plan.regions[i].map((ring) => pathD(ring, true)).join(' ');
        if (!inside) d = CIRCLE_D + ' ' + d;
        el('path', { d, 'clip-rule': 'evenodd' }, cp);
      }
      return id;
    };
    for (const it of plan.items) {
      let host = grp;
      for (const i of it.inside) host = el('g', { 'clip-path': 'url(#' + clipId(i, true) + ')' }, host);
      for (const j of it.outside) host = el('g', { 'clip-path': 'url(#' + clipId(j, false) + ')' }, host);
      el('circle', Object.assign({ cx: 0, cy: 0, r: 1 }, fillFor(g, it.set)), host);
    }
  }

  function drawFaceLabels(parent, g, A, D) {
    const labels = A.faceLabels || PGS.analysis.faceLabels(A);
    const b = A.C.b;
    if (!D.facePts) {
      D.facePts = {};
      for (const f of A.C.innerFaces) {
        try {
          D.facePts[f] = SG.faceLabelPoint(D.ctx, f);
        } catch (err) {
          D.facePts[f] = null;
        }
      }
    }
    const grp = el('g', { 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: theme.faceText, stroke: theme.halo, 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' }, parent);
    for (const f of A.C.innerFaces) {
      const at = D.facePts[f];
      if (!at) continue;
      const w = diskToWorld(g, at.point);
      const fs = clamp(at.clearance * g.r * 1.15, 7, 12.5);
      const t = el('text', { x: f2(w[0]), y: f2(w[1]), 'font-size': f2(fs) }, grp);
      t.textContent = U.formatSet(labels[f] || [], b);
    }
  }

  function drawBoundaryLabels(parent, g) {
    const R = g.r + labelGap(g);
    const grp = el('g', { 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 13, fill: theme.label }, parent);
    M.boundaryOrder(g).forEach((vid, i) => {
      const a = g.verts[vid].a;
      const t = el('text', { x: f2(g.x + R * Math.cos(a)), y: f2(g.y - R * Math.sin(a)) }, grp);
      t.textContent = String(i + 1);
    });
  }

  function handlePos(g) {
    const R = g.r + labelGap(g) + 16;
    return [g.x + R * Math.SQRT1_2, g.y + R * Math.SQRT1_2];
  }

  function drawResizeHandle(parent, g) {
    if (g.uid !== S.selected) return;
    const [x, y] = handlePos(g);
    const grp = el('g', { stroke: theme.handle, 'stroke-width': 1.6, 'stroke-linecap': 'round' }, parent);
    for (const s of [3, 7, 11]) el('line', { x1: f2(x + 6), y1: f2(y + 6 - s), x2: f2(x + 6 - s), y2: f2(y + 6) }, grp);
  }

  function drawTab(parent, g) {
    const sel = g.uid === S.selected;
    const tw = measure(g.title);
    const w = Math.max(90, tw + 22 + 40);
    const x = g.x - w / 2;
    const y = g.y - g.r - labelGap(g) - 14 - TAB_H;
    const t = { x, y, w, h: TAB_H, titleX0: x + 6, titleX1: x + 12 + tw + 4, minX0: x + w - 42, minX1: x + w - 22, closeX0: x + w - 22, closeX1: x + w - 2 };
    tabs[g.uid] = t;
    const grp = el('g', { 'font-family': 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }, parent);
    el('rect', {
      x: f2(x), y: f2(y), width: f2(w), height: TAB_H, rx: 6,
      fill: sel ? ACCENT : theme.tab, stroke: sel ? ACCENT : theme.tabLine, 'stroke-width': 1,
    }, grp);
    const txt = el('text', { x: f2(x + 11), y: f2(y + TAB_H / 2), 'dominant-baseline': 'central', 'font-size': 13, 'font-weight': 600, fill: sel ? '#ffffff' : theme.tabText }, grp);
    txt.textContent = g.title;
    const btn = (cx, label) => {
      const b = el('text', { x: f2(cx), y: f2(y + TAB_H / 2), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 15, fill: sel ? '#e8eefb' : theme.tabButton }, grp);
      b.textContent = label;
    };
    btn((t.minX0 + t.minX1) / 2, g.show.collapsed ? '+' : '–');
    btn((t.closeX0 + t.closeX1) / 2, '×');
  }

  // ---------------------------------------------------------------------------
  // Overlay: hover highlights, move previews, the edge being drawn
  // ---------------------------------------------------------------------------

  function drawOverlay() {
    if (!overlayG) return;
    overlayG.textContent = '';
    if (drag && drag.type === 'edgeFrom' && drag.moved && pointer) {
      const g = graphByUid(drag.uid);
      if (!g) return;
      const a = diskToWorld(g, M.vpos(g, drag.vid));
      const tgt = drag.target;
      const b = tgt ? diskToWorld(g, M.vpos(g, tgt)) : pointer.wp;
      el('line', {
        x1: f2(a[0]), y1: f2(a[1]), x2: f2(b[0]), y2: f2(b[1]),
        stroke: ACCENT, 'stroke-width': 2, 'stroke-dasharray': '6 4', 'vector-effect': 'non-scaling-stroke',
      }, overlayG);
      if (tgt) el('circle', { cx: f2(b[0]), cy: f2(b[1]), r: 9, fill: 'none', stroke: ACCENT, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }, overlayG);
      return;
    }
    if (drag) return;
    if (!hover) return;
    if (S.mode) {
      const mv = hover.move;
      if (!mv) return;
      const g = mv.g;
      const st = drawData(g).st;
      const colour = mv.ok ? GREEN : RED;
      const grp = el('g', { transform: diskTransform(g), fill: 'none', 'stroke-linecap': 'round' }, overlayG);
      for (const eid of mv.edges || []) {
        if (g.edges[eid]) el('path', { d: pathD(M.edgePoints(g, eid)), stroke: colour, 'stroke-width': 7 * PX, 'stroke-opacity': 0.4 }, grp);
      }
      for (const vid of mv.verts || []) {
        if (!g.verts[vid]) continue;
        const q = M.vpos(g, vid);
        el('circle', { cx: f4(q[0]), cy: f4(q[1]), r: f4(st.vr * 2), stroke: colour, 'stroke-width': 2.6 * PX }, grp);
      }
      if (mv.ok && mv.ghost && mv.ghost.point) {
        const q = mv.ghost.point;
        if (mv.ghost.from) {
          el('line', { x1: f4(mv.ghost.from[0]), y1: f4(mv.ghost.from[1]), x2: f4(q[0]), y2: f4(q[1]), stroke: colour, 'stroke-width': 2 * PX, 'stroke-dasharray': f4(4 * PX) + ' ' + f4(3 * PX) }, grp);
        }
        const white = mv.kind === 'M2insert' ? pointer && pointer.shift : g.verts[mv.verts[0]] && g.verts[mv.verts[0]].kind === 'white';
        el('circle', {
          cx: f4(q[0]), cy: f4(q[1]), r: f4(st.vr), fill: white ? '#ffffff' : '#1f1f1f', 'fill-opacity': 0.75,
          stroke: colour, 'stroke-width': 1.6 * PX,
        }, grp);
      }
      return;
    }
    const h = hover.hit;
    if (!h || !h.g) return;
    const g = h.g;
    if (h.part === 'vertex' && g.verts[h.vid]) {
      const st = drawData(g).st;
      const q = diskToWorld(g, M.vpos(g, h.vid));
      el('circle', { cx: f2(q[0]), cy: f2(q[1]), r: f2(Math.max(st.vr * g.r * 1.8, 7)), fill: 'none', stroke: ACCENT, 'stroke-width': 2, 'stroke-opacity': 0.8 }, overlayG);
    } else if (h.part === 'edge' && g.edges[h.eid] && g.show.edges) {
      const grp = el('g', { transform: diskTransform(g) }, overlayG);
      el('path', { d: pathD(M.edgePoints(g, h.eid)), fill: 'none', stroke: ACCENT, 'stroke-width': 6 * PX, 'stroke-opacity': 0.35, 'stroke-linecap': 'round' }, grp);
    } else if (h.part === 'ring') {
      const q = diskToWorld(g, [Math.cos(h.angle), Math.sin(h.angle)]);
      el('circle', { cx: f2(q[0]), cy: f2(q[1]), r: 5, fill: ACCENT, 'fill-opacity': 0.5 }, overlayG);
    }
  }

  function graphByUid(uid) {
    return S.graphs.find((g) => g.uid === uid) || null;
  }

  // ---------------------------------------------------------------------------
  // Hit testing
  // ---------------------------------------------------------------------------

  /**
   * What is under world point wp? Returns {part, g, ...} with part one of
   * tabClose, tabMin, tabTitle, tab, resize, label, vertex, edge, ring, disk, empty.
   */
  function hitTest(wp) {
    const z = S.view.z;
    const order = drawOrder().reverse();
    for (const g of order) {
      if (!g.show.graph) continue;
      const t = tabs[g.uid];
      if (t && wp[0] >= t.x && wp[0] <= t.x + t.w && wp[1] >= t.y && wp[1] <= t.y + t.h) {
        if (wp[0] >= t.closeX0) return { part: 'tabClose', g };
        if (wp[0] >= t.minX0) return { part: 'tabMin', g };
        if (wp[0] >= t.titleX0 && wp[0] <= t.titleX1) return { part: 'tabTitle', g };
        return { part: 'tab', g };
      }
      if (g.show.collapsed) continue;
      if (g.uid === S.selected && G.dist(wp, handlePos(g)) <= Math.max(11 / z, 7)) return { part: 'resize', g };
      const dp = worldToDisk(g, wp);
      const tolD = TOL / (z * g.r);
      const st = drawData(g).st;
      // vertices (internal ones only when they are drawn, or in a move mode)
      const vtol = Math.max(tolD, st.vr * 1.25);
      let best = null;
      for (const vid in g.verts) {
        const v = g.verts[vid];
        if (v.kind !== 'boundary' && !g.show.edges && !S.mode) continue;
        const d = G.dist(dp, M.vpos(g, vid));
        if (d <= vtol && (!best || d < best.d)) best = { vid, d };
      }
      if (best) return { part: 'vertex', g, vid: best.vid };
      if (g.show.labels) {
        const R = g.r + labelGap(g);
        for (const vid of M.boundaryOrder(g)) {
          const a = g.verts[vid].a;
          if (G.dist(wp, [g.x + R * Math.cos(a), g.y - R * Math.sin(a)]) <= Math.max(10 / z, 8)) return { part: 'label', g, vid };
        }
      }
      if (g.show.edges || S.mode) {
        let be = null;
        for (const eid in g.edges) {
          const pr = G.projectOnPolyline(dp, M.edgePoints(g, eid));
          if (pr.dist <= tolD && (!be || pr.dist < be.d)) be = { eid, d: pr.dist, point: pr.point, seg: pr.seg };
        }
        if (be) return { part: 'edge', g, eid: be.eid, point: be.point, seg: be.seg };
      }
      const r = G.len(dp);
      if (Math.abs(r - 1) <= tolD) return { part: 'ring', g, angle: Math.atan2(dp[1], dp[0]) };
      if (r < 1) return { part: 'disk', g, point: dp };
    }
    return { part: 'empty', g: null };
  }

  // ---------------------------------------------------------------------------
  // Editing helpers (each runs inside app.change, so throwing undoes it)
  // ---------------------------------------------------------------------------

  function label(g, vid) {
    return M.labelMap(g)[vid];
  }

  function vname(g, vid) {
    const v = g.verts[vid];
    if (!v) return vid;
    if (v.kind === 'boundary') return 'boundary vertex ' + label(g, vid);
    return v.kind + ' vertex ' + vid;
  }

  function edgeProblems(g, eid) {
    return M.problems(g).filter((p) => FATAL[p.type] && (p.edges || []).includes(eid));
  }

  function involvedFatal(g, vids, eids) {
    const near = new Set(eids || []);
    for (const v of vids || []) for (const e of M.incidentEdges(g, v)) near.add(e);
    return M.problems(g).filter((p) => FATAL[p.type] && ((p.verts || []).some((v) => vids.includes(v)) || (p.edges || []).some((e) => near.has(e))));
  }

  /** Add an edge u-v, bending it once if a straight edge would hit something. */
  function addEdgeChecked(g, u, v) {
    if (u === v) throw new Error('an edge needs two different vertices: drag from one vertex to another');
    for (const x of [u, v]) {
      if (g.verts[x].kind === 'boundary' && M.degree(g, x) >= 1) {
        throw new Error('boundary vertex ' + label(g, x) + ' already has its edge (each boundary vertex has exactly one edge, FWZ Def 7.1.1)');
      }
    }
    const eid = M.addEdge(g, u, v, []);
    if (!edgeProblems(g, eid).length) return eid;
    const pu = M.vpos(g, u);
    const pv = M.vpos(g, v);
    const mid = G.lerp(pu, pv, 0.5);
    const n = G.leftNormal(G.unit(G.sub(pv, pu)));
    const L = G.dist(pu, pv);
    for (const f of [0.12, 0.2, 0.3, 0.42, 0.55]) {
      for (const s of [1, -1]) {
        const q = G.add(mid, G.mul(n, s * f * L));
        if (G.len(q) > 0.97) continue;
        g.edges[eid].via = [q];
        if (!edgeProblems(g, eid).length) return eid;
      }
    }
    delete g.edges[eid];
    throw new Error(
      'that edge would cross or touch another edge. Draw it to an empty spot first (that makes a new vertex there), ' +
        'or move things out of the way (Shift+drag a vertex or an edge)'
    );
  }

  function checkVertexSpot(g, p) {
    if (G.len(p) > 0.965) throw new Error('that is too close to the boundary circle; internal vertices go inside the disk');
    const st = drawData(g).st;
    for (const vid in g.verts) {
      if (G.dist(p, M.vpos(g, vid)) < Math.max(2.2 * st.vr, 0.02)) throw new Error('that is too close to ' + vname(g, vid));
    }
    for (const eid in g.edges) {
      if (G.projectOnPolyline(p, M.edgePoints(g, eid)).dist < Math.max(1.3 * st.vr, 0.012)) {
        throw new Error('that point is on an edge. To put a vertex on an edge use (M2): hold 2 and click the edge, or right-click the edge');
      }
    }
  }

  function addVertexAt(g, p) {
    const res = app.change('add a vertex', () => {
      checkVertexSpot(g, p);
      return M.addInternal(g, p[0], p[1], 'black');
    });
    if (res) app.status('Added the black vertex ' + res + '. Click it to make it white; drag from it to another vertex to draw an edge.', 'ok');
  }

  function addBoundaryAt(g, angle) {
    const z = S.view.z;
    const minGap = Math.max(0.035, 12 / (g.r * z));
    const res = app.change('add a boundary vertex', () => {
      for (const vid of M.boundaryOrder(g)) {
        const a = g.verts[vid].a;
        if (Math.abs(G.normAngle(a - angle)) < minGap) throw new Error('that is too close to boundary vertex ' + label(g, vid));
      }
      const before = M.boundaryOrder(g).length;
      const id = M.addBoundary(g, angle);
      const lab = label(g, id);
      return { id, lab, shifted: lab <= before };
    });
    if (res) {
      app.status(
        'Added boundary vertex ' + res.lab + (res.shifted ? ' (labels run clockwise from 1, so the later labels moved up by one)' : '') + '.',
        'ok'
      );
    }
  }

  function clickVertex(g, vid) {
    const v = g.verts[vid];
    if (!v) return;
    if (v.kind === 'boundary') {
      app.status('Boundary vertices have no colour. Drag from boundary vertex ' + label(g, vid) + ' to a vertex to draw its edge.', '');
      return;
    }
    const res = app.change('change the colour of ' + vid, () => {
      v.kind = v.kind === 'white' ? 'black' : 'white';
      return v.kind;
    });
    if (res) app.status(vid + ' is now ' + res + '.', 'ok');
  }

  function finishEdge(g, u, wp) {
    const hit = hitTest(wp);
    if (hit.g !== g) {
      app.status('Let go over another vertex of the same graph to draw an edge.', 'err');
      return;
    }
    if (hit.part === 'vertex') {
      const res = app.change('add an edge', () => addEdgeChecked(g, u, hit.vid));
      if (res) app.status('Added an edge from ' + vname(g, u) + ' to ' + vname(g, hit.vid) + '.', 'ok');
      return;
    }
    if (hit.part === 'disk' || hit.part === 'edge') {
      const p = worldToDisk(g, wp);
      const res = app.change('add a vertex and an edge', () => {
        checkVertexSpot(g, p);
        const v = M.addInternal(g, p[0], p[1], 'black');
        addEdgeChecked(g, u, v);
        return v;
      });
      if (res) app.status('Added the black vertex ' + res + ' and an edge to it.', 'ok');
      return;
    }
    if (hit.part === 'ring' || hit.part === 'label') {
      const angle = hit.part === 'ring' ? hit.angle : g.verts[hit.vid].a;
      const res = app.change('add a boundary vertex and an edge', () => {
        let b = hit.part === 'label' ? hit.vid : null;
        if (!b) {
          const minGap = Math.max(0.035, 12 / (g.r * S.view.z));
          for (const vid of M.boundaryOrder(g)) {
            if (Math.abs(G.normAngle(g.verts[vid].a - angle)) < minGap) b = vid;
          }
        }
        if (!b) b = M.addBoundary(g, angle);
        addEdgeChecked(g, u, b);
        return label(g, b);
      });
      if (res) app.status('Joined ' + vname(g, u) + ' to boundary vertex ' + res + '.', 'ok');
      return;
    }
    app.status('Let go over another vertex to draw an edge.', 'err');
  }

  function deleteVertex(g, vid) {
    const name = vname(g, vid);
    const res = app.change('delete ' + name, () => {
      M.removeVertex(g, vid);
      return true;
    });
    if (res) app.status('Deleted ' + name + ' and its edges.', 'ok');
  }

  function deleteEdge(g, eid) {
    const name = M.edgeName(g, eid);
    const res = app.change('delete an edge', () => {
      M.removeEdge(g, eid);
      return true;
    });
    if (res) app.status('Deleted the ' + name + '.', 'ok');
  }

  function straighten(g, eid) {
    const res = app.change('straighten an edge', () => {
      g.edges[eid].via = [];
      const pr = edgeProblems(g, eid);
      if (pr.length) throw new Error('a straight edge here would ' + (pr[0].message.indexOf('overlap') >= 0 ? 'overlap another edge' : 'cross or touch another edge'));
      return true;
    });
    if (res) app.status('Straightened the edge.', 'ok');
  }

  function makeLabelOne(g, vid) {
    const res = app.change('change the labelling', () => {
      g.label1 = vid;
      return true;
    });
    if (res) app.status('This boundary vertex is now 1; the others are numbered clockwise from it.', 'ok');
  }

  function runMove(g, label, fn) {
    const res = app.change(label, fn);
    if (res && res.message) app.status(res.message, 'ok');
    updateHover();
  }

  // ---------------------------------------------------------------------------
  // Context menus
  // ---------------------------------------------------------------------------

  function vertexMenu(g, vid, at) {
    const v = g.verts[vid];
    const items = [{ head: vname(g, vid) }];
    if (v.kind === 'boundary') {
      items.push({ label: 'Make this vertex label 1', action: () => makeLabelOne(g, vid), disabled: g.label1 === vid });
      items.push({ label: 'Delete boundary vertex', key: 'Del', action: () => deleteVertex(g, vid) });
    } else {
      items.push({ label: 'Make ' + (v.kind === 'white' ? 'black' : 'white'), key: 'click', action: () => clickVertex(g, vid) });
      const m2 = PGS.moves.m2RemoveCheck(g, vid);
      items.push({ label: 'Remove this bivalent vertex (M2)', disabled: !!m2, action: () => runMove(g, '(M2) remove ' + vid, () => PGS.moves.m2Remove(g, vid)) });
      items.push({ label: 'Delete vertex', key: 'Del', action: () => deleteVertex(g, vid) });
    }
    return items;
  }

  function edgeMenu(g, eid, at) {
    const e = g.edges[eid];
    const items = [{ head: M.edgeName(g, eid) }];
    items.push({ label: 'Insert a black bivalent vertex (M2)', action: () => runMove(g, '(M2) insert a vertex', () => PGS.moves.m2Insert(g, eid, at, 'black')) });
    items.push({ label: 'Insert a white bivalent vertex (M2)', action: () => runMove(g, '(M2) insert a vertex', () => PGS.moves.m2Insert(g, eid, at, 'white')) });
    const m3 = PGS.moves.m3ContractCheck(g, eid);
    items.push({ label: 'Contract this edge (M3)', disabled: !!m3, action: () => runMove(g, '(M3) contract an edge', () => PGS.moves.m3Contract(g, eid)) });
    items.push('-');
    items.push({ label: 'Straighten edge', disabled: !e.via.length || e.u === e.v, action: () => straighten(g, eid) });
    items.push({ label: 'Delete edge', key: 'Del', action: () => deleteEdge(g, eid) });
    return items;
  }

  function onContextMenu(ev) {
    ev.preventDefault();
    if (drag) return;
    const sp = svgPoint(ev);
    const wp = screenToWorld(sp);
    const hit = hitTest(wp);
    const g = hit.g;
    if (g && S.selected !== g.uid) app.select(g);
    switch (hit.part) {
      case 'tab':
      case 'tabTitle':
      case 'tabMin':
      case 'tabClose':
        UI.showMenu(app.graphMenu(g), ev.clientX, ev.clientY);
        return;
      case 'ring':
        addBoundaryAt(g, hit.angle);
        return;
      case 'disk':
        addVertexAt(g, hit.point);
        return;
      case 'vertex':
      case 'label':
        UI.showMenu(vertexMenu(g, hit.vid), ev.clientX, ev.clientY);
        return;
      case 'edge':
        UI.showMenu(edgeMenu(g, hit.eid, worldToDisk(g, wp)), ev.clientX, ev.clientY);
        return;
      case 'resize':
        return;
      default:
        UI.showMenu(
          [
            { label: 'New empty graph here', action: () => app.newGraph(wp) },
            { label: 'Zoom to fit', key: 'F', action: zoomToFit },
          ],
          ev.clientX,
          ev.clientY
        );
    }
  }

  // ---------------------------------------------------------------------------
  // Title editing
  // ---------------------------------------------------------------------------

  function editTitle(g) {
    closeTitleEditor(true);
    const t = tabs[g.uid];
    if (!t) return;
    const r = svg.getBoundingClientRect();
    const z = S.view.z;
    const inp = document.createElement('input');
    inp.className = 'title-edit';
    inp.value = g.title;
    inp.spellcheck = false;
    inp.style.left = r.left + S.view.tx + t.x * z + 'px';
    inp.style.top = r.top + S.view.ty + t.y * z + 'px';
    inp.style.width = Math.max(180, t.w * z) + 'px';
    inp.style.height = Math.max(26, TAB_H * z) + 'px';
    document.body.appendChild(inp);
    inp.focus();
    inp.select();
    const ed = { inp, uid: g.uid, done: false };
    titleEditor = ed;
    ed.finish = (ok) => {
      if (ed.done) return;
      ed.done = true;
      inp.remove();
      if (titleEditor === ed) titleEditor = null;
      if (ok) app.renameGraph(ed.uid, inp.value);
    };
    inp.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') ed.finish(true);
      else if (ev.key === 'Escape') ed.finish(false);
    });
    inp.addEventListener('keyup', (ev) => ev.stopPropagation());
    inp.addEventListener('blur', () => ed.finish(true));
  }

  function closeTitleEditor(commit) {
    if (titleEditor) titleEditor.finish(commit);
  }

  // ---------------------------------------------------------------------------
  // Pointer handling
  // ---------------------------------------------------------------------------

  function capture(ev) {
    try {
      svg.setPointerCapture(ev.pointerId);
    } catch (err) {
      /* ignore */
    }
  }

  function onPointerDown(ev) {
    closeTitleEditor(true);
    // let the keyboard shortcuts work again after typing in the console
    const ae = document.activeElement;
    if (ae && ae !== document.body && typeof ae.blur === 'function') ae.blur();
    const sp = svgPoint(ev);
    const wp = screenToWorld(sp);
    pointer = { sp, wp, shift: ev.shiftKey };
    if (ev.button === 2) return; // handled by the contextmenu event
    const orig = { tx: S.view.tx, ty: S.view.ty };
    if (ev.button === 1 || (ev.button === 0 && spaceDown)) {
      drag = { type: 'pan', start: sp, orig, moved: false, hit: { part: 'empty' } };
      svg.classList.add('panning');
      capture(ev);
      ev.preventDefault();
      return;
    }
    if (ev.button !== 0) return;
    const hit = hitTest(wp);
    const g = hit.g;
    drag = { type: 'pan', start: sp, orig, hit, uid: g ? g.uid : null, moved: false, shift: ev.shiftKey };
    if (S.mode && MODE_PARTS.includes(hit.part)) drag.type = 'modeClick';
    else {
      switch (hit.part) {
        case 'tabClose':
        case 'tabMin':
          drag.type = 'button';
          break;
        case 'tabTitle':
        case 'tab':
          drag.type = 'tab';
          drag.origPos = [g.x, g.y];
          drag.snap = app.snapshot();
          break;
        case 'resize':
          drag.type = 'resize';
          drag.snap = app.snapshot();
          break;
        case 'label':
          drag.type = 'label';
          drag.snap = app.snapshot();
          drag.order0 = M.boundaryOrder(g);
          drag.k = drag.order0.indexOf(hit.vid) + 1;
          drag.label1 = g.label1;
          break;
        case 'vertex':
          if (ev.shiftKey) {
            drag.type = 'moveVertex';
            drag.snap = app.snapshot();
            drag.vid = hit.vid;
            drag.specBefore = M.toSpec(g);
          } else {
            drag.type = 'edgeFrom';
            drag.vid = hit.vid;
          }
          break;
        case 'edge':
          if (ev.shiftKey) {
            drag.type = 'bend';
            drag.snap = app.snapshot();
            drag.eid = hit.eid;
            drag.specBefore = M.toSpec(g);
            const e = g.edges[hit.eid];
            const dp = worldToDisk(g, wp);
            const tolD = TOL / (S.view.z * g.r);
            let idx = e.via.findIndex((q) => G.dist(q, dp) <= tolD);
            if (idx < 0) {
              const pts = M.edgePoints(g, hit.eid);
              const pr = G.projectOnPolyline(dp, pts);
              idx = pr.seg;
              e.via.splice(idx, 0, pr.point);
            }
            drag.idx = idx;
          }
          break;
        default:
          break;
      }
    }
    if (g && S.selected !== g.uid) app.select(g);
    capture(ev);
    ev.preventDefault();
  }

  function onPointerMove(ev) {
    const sp = svgPoint(ev);
    const wp = screenToWorld(sp);
    pointer = { sp, wp, shift: ev.shiftKey };
    if (!drag) {
      updateHover();
      return;
    }
    const dx = sp[0] - drag.start[0];
    const dy = sp[1] - drag.start[1];
    if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    const g = drag.uid ? graphByUid(drag.uid) : null;
    switch (drag.type) {
      case 'modeClick':
        drag.type = 'pan';
        svg.classList.add('panning');
      // falls through
      case 'pan':
        S.view.tx = drag.orig.tx + dx;
        S.view.ty = drag.orig.ty + dy;
        applyView();
        break;
      case 'tab':
        if (!g) break;
        g.x = drag.origPos[0] + dx / S.view.z;
        g.y = drag.origPos[1] + dy / S.view.z;
        requestRender();
        break;
      case 'resize':
        if (!g) break;
        g.r = clamp(G.dist(wp, [g.x, g.y]) - labelGap(g) - 16, 40, 5000);
        requestRender();
        break;
      case 'label': {
        if (!g) break;
        const order = drag.order0;
        const b = order.length;
        const dp = worldToDisk(g, wp);
        const a = Math.atan2(dp[1], dp[0]);
        let j = 0;
        let bd = Infinity;
        order.forEach((vid, m) => {
          const d = Math.abs(G.normAngle(g.verts[vid].a - a));
          if (d < bd) {
            bd = d;
            j = m;
          }
        });
        const nl = order[U.mod(j - (drag.k - 1), b)];
        if (nl !== g.label1) {
          g.label1 = nl;
          requestRender();
        }
        break;
      }
      case 'moveVertex': {
        if (!g) break;
        const v = g.verts[drag.vid];
        const dp = worldToDisk(g, wp);
        if (v.kind === 'boundary') v.a = boundaryAngle(g, drag.vid, Math.atan2(dp[1], dp[0]));
        else {
          const r = G.len(dp);
          const p = r > 0.985 ? G.mul(dp, 0.985 / r) : dp;
          v.x = p[0];
          v.y = p[1];
        }
        requestRender();
        break;
      }
      case 'bend': {
        if (!g) break;
        const e = g.edges[drag.eid];
        let dp = worldToDisk(g, wp);
        const r = G.len(dp);
        if (r > 0.985) dp = G.mul(dp, 0.985 / r);
        e.via[drag.idx] = dp;
        requestRender();
        break;
      }
      case 'edgeFrom': {
        const hit = hitTest(wp);
        drag.target = hit.g && hit.g.uid === drag.uid && hit.part === 'vertex' && hit.vid !== drag.vid ? hit.vid : null;
        drawOverlay();
        break;
      }
      default:
        break;
    }
  }

  /** Angle for a boundary vertex being dragged: it stays between its neighbours. */
  function boundaryAngle(g, vid, a) {
    const order = M.boundaryOrder(g);
    const b = order.length;
    if (b < 2) return a;
    const i = order.indexOf(vid);
    const prev = g.verts[order[U.mod(i - 1, b)]].a;
    const next = g.verts[order[U.mod(i + 1, b)]].a;
    let span = G.cwDelta(prev, next);
    if (span < 1e-9) span = 2 * Math.PI;
    const margin = Math.min(0.03, span / 4);
    const t = clamp(G.cwDelta(prev, a), margin, span - margin);
    return G.normAngle(prev - t);
  }

  function onPointerUp(ev) {
    if (!drag) return;
    const d = drag;
    drag = null;
    svg.classList.remove('panning');
    try {
      svg.releasePointerCapture(ev.pointerId);
    } catch (err) {
      /* ignore */
    }
    const sp = svgPoint(ev);
    const wp = screenToWorld(sp);
    pointer = { sp, wp, shift: ev.shiftKey };
    const g = d.uid ? graphByUid(d.uid) : null;
    switch (d.type) {
      case 'pan':
        if (d.moved) app.viewChanged();
        break;
      case 'modeClick':
        applyModeClick(ev.shiftKey);
        break;
      case 'button':
        if (!d.moved && g) {
          const h = hitTest(wp);
          if (h.g === g && h.part === d.hit.part) {
            if (h.part === 'tabClose') app.hideGraph(g);
            else app.toggleCollapsed(g);
          }
        }
        break;
      case 'tab':
        if (!g) break;
        if (!d.moved) {
          if (d.hit.part === 'tabTitle') editTitle(g);
        } else app.commit('move ' + g.title, d.snap);
        break;
      case 'resize':
        if (g && d.moved) app.commit('resize ' + g.title, d.snap);
        break;
      case 'label':
        if (g && g.label1 !== d.label1) {
          app.commit('change the labelling', d.snap);
          app.status('Relabelled: the labels still run clockwise from 1.', 'ok');
        }
        break;
      case 'moveVertex':
        if (g && d.moved) finishGeometryDrag(g, d, [d.vid], [], 'move ' + d.vid, 'Moved ' + vname(g, d.vid) + '.');
        break;
      case 'bend':
        if (g) {
          if (!d.moved) {
            // a click without dragging only added a bend point: undo that
            app.restore(d.snap);
            app.afterChange();
          } else finishGeometryDrag(g, d, [], [d.eid], 'bend an edge', 'Bent the edge (right-click it to straighten it again).');
        }
        break;
      case 'edgeFrom':
        if (!g) break;
        if (!d.moved) clickVertex(g, d.vid);
        else finishEdge(g, d.vid, wp);
        break;
      default:
        break;
    }
    updateHover();
    requestRender();
  }

  /** After moving a vertex or bending an edge: keep it if nothing crosses, else put it back. */
  function finishGeometryDrag(g, d, vids, eids, label, okMessage) {
    const bad = involvedFatal(g, vids, eids);
    if (bad.length) {
      app.restore(d.snap);
      app.afterChange();
      app.status('Put it back: ' + bad[0].message + ' there. Moves must keep the drawing free of crossings.', 'err');
      return;
    }
    const changed = PGS.comb.rotationDiff(d.specBefore, M.toSpec(g));
    app.commit(label, d.snap);
    if (changed.length) {
      app.status(okMessage + ' Note: the cyclic order of edges at ' + changed.map((v) => (g.verts[v] ? vname(g, v) : v)).join(', ') + ' changed, so this is a different plabic graph.', '');
    } else app.status(okMessage, 'ok');
  }

  function applyModeClick(shift) {
    updateHover();
    const mv = hover && hover.move;
    if (!mv) {
      app.status('Nothing to do here in ' + S.mode + ' mode. ' + modeHint(S.mode), '');
      return;
    }
    if (!mv.ok || !mv.apply) {
      app.status(mv.reason || 'this move is not possible here', 'err');
      return;
    }
    const g = mv.g;
    runMove(g, moveLabel(mv), () => mv.apply(g, shift ? 'white' : 'black'));
  }

  function moveLabel(mv) {
    return {
      M1: '(M1) square move',
      M2remove: '(M2) remove a bivalent vertex',
      M2insert: '(M2) insert a bivalent vertex',
      M3contract: '(M3) contract an edge',
      M3split: '(M3) uncontract a vertex',
    }[mv.kind] || 'move';
  }

  function modeHint(mode) {
    if (mode === 'M1') return '(M1) square move: point at a square face whose four vertices are trivalent and alternate in colour, then click.';
    if (mode === 'M2') return '(M2): click a bivalent vertex to remove it, or click an edge to insert a black bivalent vertex (Shift+click for white).';
    if (mode === 'M3') return '(M3): click an edge joining two vertices of the same colour to contract it, or point next to a vertex and click to split it in two.';
    return '';
  }

  function describeMove(mv) {
    if (!mv.ok) return 'Not possible: ' + (mv.reason || 'this move does not apply here');
    switch (mv.kind) {
      case 'M1':
        return 'Click: square move (M1) on the face ' + mv.verts.join(', ') + '; the four colours swap.';
      case 'M2remove':
        return 'Click: remove the bivalent vertex ' + mv.verts[0] + ' (M2).';
      case 'M2insert':
        return 'Click: insert a black bivalent vertex here (M2). Shift+click: a white one.';
      case 'M3contract':
        return 'Click: contract the edge ' + mv.verts.join('–') + ' (M3).';
      case 'M3split':
        return 'Click: uncontract ' + mv.verts[0] + ' (M3); the highlighted edges move to the new vertex. Point to another side of the vertex to choose other edges.';
      default:
        return '';
    }
  }

  function updateHover() {
    if (!pointer || drag) return;
    const hit = hitTest(pointer.wp);
    if (S.mode && (MODE_PARTS.includes(hit.part) || hit.part === 'empty')) {
      let mv = null;
      const g = hit.g;
      if (g && !g.show.collapsed && MODE_PARTS.includes(hit.part)) {
        const A = app.analyse(g);
        const dp = worldToDisk(g, pointer.wp);
        const tol = TOL / (g.r * S.view.z);
        try {
          mv = PGS.moves.hover(g, A, S.mode, dp, tol);
        } catch (err) {
          console.error(err);
          mv = null;
        }
        if (mv) mv.g = g;
      }
      hover = { hit, move: mv };
      svg.style.cursor = mv ? (mv.ok ? 'pointer' : 'not-allowed') : 'crosshair';
      app.hint(mv ? describeMove(mv) : modeHint(S.mode));
    } else {
      hover = { hit };
      svg.style.cursor = cursorFor(hit);
      app.hint(hintFor(hit));
    }
    drawOverlay();
  }

  function cursorFor(hit) {
    switch (hit.part) {
      case 'tab':
        return 'move';
      case 'tabTitle':
        return 'text';
      case 'tabMin':
      case 'tabClose':
        return 'pointer';
      case 'resize':
        return 'nwse-resize';
      case 'label':
        return 'grab';
      case 'vertex':
        return 'crosshair';
      case 'ring':
        return 'copy';
      default:
        return spaceDown ? 'grab' : 'default';
    }
  }

  function hintFor(hit) {
    const g = hit.g;
    switch (hit.part) {
      case 'tab':
        return 'Drag to move ' + g.title + '. Right-click for more (delete, duplicate, TikZ, ...).';
      case 'tabTitle':
        return 'Click to rename ' + g.title + '; drag to move it.';
      case 'tabMin':
        return g.show.collapsed ? 'Expand ' + g.title + '.' : 'Minimise ' + g.title + ' to its title.';
      case 'tabClose':
        return 'Hide ' + g.title + ' (show it again from the Visibility window).';
      case 'resize':
        return 'Drag to resize ' + g.title + '.';
      case 'label':
        return 'Drag label ' + label(g, hit.vid) + ' around the circle to rotate the labelling.';
      case 'vertex': {
        const v = g.verts[hit.vid];
        if (!v) return '';
        if (v.kind === 'boundary') return 'Boundary vertex ' + label(g, hit.vid) + ': drag to another vertex to draw its edge; Shift+drag moves it; right-click for more.';
        return v.kind[0].toUpperCase() + v.kind.slice(1) + ' vertex ' + hit.vid + ' (degree ' + M.degree(g, hit.vid) + '): click to change colour; drag to another vertex for an edge; Shift+drag to move; Delete key deletes.';
      }
      case 'edge':
        return 'The ' + M.edgeName(g, hit.eid) + ': Shift+drag to bend it; right-click for more; Delete key deletes it.';
      case 'ring':
        return 'Right-click to add a boundary vertex here.';
      case 'disk':
        return 'Right-click to add a black vertex here. Drag to pan; scroll to zoom. Hold 1, 2 or 3 for the moves.';
      default:
        return '';
    }
  }

  function onWheel(ev) {
    ev.preventDefault();
    closeTitleEditor(true);
    const sp = svgPoint(ev);
    let dy = ev.deltaY;
    if (ev.deltaMode === 1) dy *= 16;
    else if (ev.deltaMode === 2) dy *= 400;
    zoomAt(sp, Math.exp(-dy * (ev.ctrlKey ? 0.01 : 0.0015)));
    if (!drag) updateHover();
  }

  // ---------------------------------------------------------------------------
  // Public interface
  // ---------------------------------------------------------------------------

  function setMode(mode) {
    hover = null;
    svg.classList.toggle('mode', !!mode);
    if (mode) app.hint(modeHint(mode), true);
    updateHover();
    drawOverlay();
  }

  function setSpace(down) {
    spaceDown = down;
    if (!drag) svg.style.cursor = down ? 'grab' : hover && hover.hit ? cursorFor(hover.hit) : 'default';
  }

  function cancelDrag() {
    if (!drag) return false;
    const d = drag;
    drag = null;
    svg.classList.remove('panning');
    if (d.snap && ['tab', 'resize', 'label', 'moveVertex', 'bend'].includes(d.type)) {
      app.restore(d.snap);
      app.afterChange();
    }
    drawOverlay();
    return true;
  }

  /** Delete the vertex or edge under the mouse (Delete key). */
  function deleteHovered() {
    if (drag || S.mode || !hover || !hover.hit) return false;
    const h = hover.hit;
    if (h.part === 'vertex' && h.g.verts[h.vid]) deleteVertex(h.g, h.vid);
    else if (h.part === 'edge' && h.g.edges[h.eid]) deleteEdge(h.g, h.eid);
    else return false;
    updateHover();
    return true;
  }

  function shiftChanged(down) {
    if (pointer) pointer.shift = down;
    if (S.mode === 'M2') drawOverlay();
  }

  function init(a) {
    app = a;
    S = a.S;
    svg = document.getElementById('canvas');
    svg.textContent = '';
    defs = el('defs', {}, svg);
    worldG = el('g', {}, svg);
    graphsG = el('g', {}, worldG);
    overlayG = el('g', { 'pointer-events': 'none' }, worldG);
    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('pointermove', onPointerMove);
    svg.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('pointercancel', () => cancelDrag());
    svg.addEventListener('pointerleave', () => {
      if (!drag) {
        hover = null;
        drawOverlay();
      }
    });
    svg.addEventListener('contextmenu', onContextMenu);
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('dblclick', (ev) => ev.preventDefault());
    applyView();
  }

  Object.assign(PGS.canvas = PGS.canvas || {}, {
    init, render, requestRender, drawOverlay, updateHover, setMode, setSpace, cancelDrag, deleteHovered, shiftChanged,
    zoomToFit, zoomBy, ensureVisible, viewCentre, freeCentre, graphBox, viewSize, editTitle, closeTitleEditor, hitTest,
    worldToDisk, diskToWorld, screenToWorld, addEdgeChecked, checkVertexSpot, setTheme,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
