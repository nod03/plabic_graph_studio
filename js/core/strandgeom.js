/*
 * Drawing strands, faces and regions (geometry only; used by the canvas and
 * by the TikZ export).
 *
 * Strands are drawn as in OPS Def 6.2 / Figure 1: each strand runs beside the
 * edges of its trip, on its LEFT near a white endpoint and on its RIGHT near a
 * black endpoint, so the two strands of an edge cross at the midpoint when the
 * ends have different colours and stay parallel when they have the same
 * colour. Strands start and end exactly at boundary vertices. Around each
 * vertex a strand turns the corner (sharpest left at white, right at black).
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});
  const G = PGS.geom;
  const M = PGS.model;
  const TAU = Math.PI * 2;

  function sideSign(kind) {
    return kind === 'white' ? 1 : kind === 'black' ? -1 : 0;
  }

  function smooth(x) {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  }

  function polyInfo(P) {
    const cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + G.dist(P[i - 1], P[i]));
    return { P, cum, L: cum[cum.length - 1] };
  }

  function segAt(pi, s) {
    const n = pi.cum.length;
    for (let i = 0; i + 1 < n; i++) if (s <= pi.cum[i + 1] || i + 2 === n) return i;
    return 0;
  }

  function pointAt(pi, s) {
    const i = segAt(pi, s);
    const l = pi.cum[i + 1] - pi.cum[i];
    const t = l < 1e-12 ? 0 : (s - pi.cum[i]) / l;
    return G.lerp(pi.P[i], pi.P[i + 1], Math.max(0, Math.min(1, t)));
  }

  function tangentAt(pi, s) {
    const i = segAt(pi, s);
    return G.unit(G.sub(pi.P[i + 1], pi.P[i]));
  }

  function offsetPoint(pi, s, o) {
    for (let i = 1; i < pi.P.length - 1; i++) {
      if (Math.abs(s - pi.cum[i]) < 1e-9) {
        const n1 = G.leftNormal(G.unit(G.sub(pi.P[i], pi.P[i - 1])));
        const n2 = G.leftNormal(G.unit(G.sub(pi.P[i + 1], pi.P[i])));
        const dd = 1 + G.dot(n1, n2);
        const m = dd < 0.25 ? n1 : G.mul(G.add(n1, n2), 1 / dd);
        return G.add(pi.P[i], G.mul(m, o));
      }
    }
    return G.add(pointAt(pi, s), G.mul(G.leftNormal(tangentAt(pi, s)), o));
  }

  /**
   * Drawing context for one analysed graph. opts.delta overrides the strand
   * offset; opts.maxDelta caps it (disk units, the disk has radius 1).
   */
  function context(g, A, opts) {
    opts = opts || {};
    const C = A.C;
    let minEdge = Infinity;
    const lens = {};
    for (const eid in g.edges) {
      const L = G.polylineLength(M.edgePoints(g, eid));
      lens[eid] = L;
      minEdge = Math.min(minEdge, L);
    }
    if (!isFinite(minEdge)) minEdge = 0.3;
    const delta = opts.delta || Math.max(0.006, Math.min(opts.maxDelta || 0.03, 0.14 * minEdge));
    // corner clearance per vertex: enough room for the narrowest wedge
    const rho = {};
    for (const vid in C.rot) {
      if (C.verts[vid].kind === 'boundary') continue;
      const r = C.rot[vid];
      let minAngle = TAU;
      const angs = r.map((d) => dartAngle(g, C, d));
      for (let k = 0; k < angs.length && angs.length > 1; k++) {
        const a = G.cwDelta(angs[k], angs[(k + 1) % angs.length]);
        minAngle = Math.min(minAngle, a < 1e-9 ? TAU : a);
      }
      let minLen = Infinity;
      for (const d of r) minLen = Math.min(minLen, lens[C.darts[d].eid]);
      const want = (1.3 * delta) / Math.sin(Math.min(minAngle, Math.PI) / 2);
      rho[vid] = Math.max(2.2 * delta, Math.min(want, 6 * delta));
      if (isFinite(minLen)) rho[vid] = Math.min(rho[vid], 0.38 * minLen);
    }
    return { g, A, C, delta, rho, step: Math.max(0.01, 2 * delta) };
  }

  /** Direction angle of the first segment of a dart (leaving its tail). */
  function dartAngle(g, C, d) {
    const dart = C.darts[d];
    const P = M.endPoints(g, dart.eid, dart.end);
    return G.angleOf(G.sub(P[1], P[0]));
  }

  /** The strand piece beside one dart: {pts, tStart, tEnd}. */
  function dartPiece(ctx, d) {
    const { g, C, delta } = ctx;
    const dart = C.darts[d];
    const P = M.endPoints(g, dart.eid, dart.end);
    const pi = polyInfo(P);
    const ku = C.verts[dart.tail].kind;
    const kv = C.verts[dart.head].kind;
    const su = sideSign(ku);
    const sv = sideSign(kv);
    const s0 = ku === 'boundary' ? 0 : Math.min(ctx.rho[dart.tail], 0.4 * pi.L);
    const s1 = kv === 'boundary' ? pi.L : pi.L - Math.min(ctx.rho[dart.head], 0.4 * pi.L);
    const span = Math.max(1e-9, s1 - s0);
    const off = (s) => delta * (su + (sv - su) * smooth((s - s0) / span));
    let n = Math.max(2, Math.ceil(span / ctx.step));
    if (su !== sv) n = Math.max(n, 14);
    const ss = [];
    for (let k = 0; k <= n; k++) ss.push(s0 + (span * k) / n);
    for (let i = 1; i < P.length - 1; i++) if (pi.cum[i] > s0 + 1e-9 && pi.cum[i] < s1 - 1e-9) ss.push(pi.cum[i]);
    ss.sort((a, b) => a - b);
    const pts = [];
    for (const s of ss) {
      if (pts.length && Math.abs(s - pts[pts.length - 1].s) < 1e-9) continue;
      pts.push({ s, p: offsetPoint(pi, s, off(s)) });
    }
    return { pts: pts.map((x) => x.p), tStart: tangentAt(pi, s0), tEnd: tangentAt(pi, s1), head: dart.head, d };
  }

  /** Corner curve at the vertex between two consecutive pieces of a strand. */
  function cornerPoints(ctx, a, b) {
    const { g, C, delta } = ctx;
    const v = a.head;
    const kind = C.verts[v].kind;
    if (kind === 'boundary') return [];
    const vp = M.vpos(g, v);
    const E = a.pts[a.pts.length - 1];
    const S = b.pts[0];
    const thA = dartAngle(g, C, C.twin[a.d]);
    const thB = dartAngle(g, C, b.d);
    let alpha = kind === 'white' ? G.cwDelta(thA, thB) : G.cwDelta(thB, thA);
    if (alpha < 1e-9) alpha = TAU;
    const extra = alpha > Math.PI ? (2.6 * delta * (alpha - Math.PI)) / Math.PI : 0;
    const kE = Math.max(0, G.dot(G.sub(vp, E), a.tEnd)) + extra;
    const kS = Math.max(0, G.dot(G.sub(S, vp), b.tStart)) + extra;
    const B1 = G.add(E, G.mul(a.tEnd, kE));
    const B2 = G.sub(S, G.mul(b.tStart, kS));
    const out = [];
    const N = alpha > Math.PI ? 16 : 10;
    for (let k = 1; k < N; k++) {
      const t = k / N;
      const u = 1 - t;
      out.push([
        u * u * u * E[0] + 3 * u * u * t * B1[0] + 3 * u * t * t * B2[0] + t * t * t * S[0],
        u * u * u * E[1] + 3 * u * u * t * B1[1] + 3 * u * t * t * B2[1] + t * t * t * S[1],
      ]);
    }
    return out;
  }

  /** Points of the strand of trip T (closed for roundtrips; first point repeated). */
  function strandPoints(ctx, T) {
    const pieces = T.darts.map((d) => dartPiece(ctx, d));
    const pts = [];
    const n = pieces.length;
    for (let j = 0; j < n; j++) {
      pts.push(...pieces[j].pts);
      if (j + 1 < n) pts.push(...cornerPoints(ctx, pieces[j], pieces[j + 1]));
      else if (T.kind === 'round') {
        pts.push(...cornerPoints(ctx, pieces[j], pieces[0]));
        pts.push(pieces[0].pts[0]);
      }
    }
    return pts;
  }

  /** Point and direction at a fraction of the way along a polyline (for arrowheads). */
  function arrowAt(pts, frac) {
    const at = G.pointAtFraction(pts, frac);
    const i = at.seg;
    const dir = G.unit(G.sub(pts[Math.min(i + 1, pts.length - 1)], pts[i]));
    return { point: at.point, dir };
  }

  /** The point at distance d before the end of a polyline, and the segment it lies on (null if too short). */
  function pointFromEnd(pts, d) {
    let rest = d;
    for (let i = pts.length - 1; i > 0; i--) {
      const a = pts[i - 1];
      const b = pts[i];
      const l = G.dist(a, b);
      if (l > 0 && l >= rest) return { point: G.add(b, G.mul(G.sub(a, b), rest / l)), seg: i - 1 };
      rest -= l;
    }
    return null;
  }

  /**
   * An arrowhead at the end of a strand: its tip lies `setback` before the
   * end (so that it stops at the boundary vertex's dot) and it is `len` long.
   * Returns { tip, dir, trimmed } where `trimmed` is the strand cut off inside
   * the head (so the line does not poke out past the tip), or null if the
   * strand is too short.
   */
  function arrowAtEnd(pts, setback, len) {
    const tip = pointFromEnd(pts, setback);
    const base = pointFromEnd(pts, setback + len);
    const cut = pointFromEnd(pts, setback + 0.6 * len);
    if (!tip || !base || !cut) return null;
    const dir = G.unit(G.sub(tip.point, base.point));
    return { tip: tip.point, dir, trimmed: pts.slice(0, cut.seg + 1).concat([cut.point]) };
  }

  /** A stealth-shaped arrowhead (polygon: tip, wing, notch, wing) with its tip at `tip`, pointing along `dir`. */
  function arrowHead(tip, dir, len, halfW) {
    const n = G.leftNormal(dir);
    const base = G.sub(tip, G.mul(dir, len));
    return [tip, G.add(base, G.mul(n, halfW)), G.add(base, G.mul(dir, 0.3 * len)), G.sub(base, G.mul(n, halfW))];
  }

  function boundaryAngleOf(g, C, label) {
    return g.verts[C.boundary[label - 1]].a;
  }

  /** Counterclockwise arc points from angle a0 sweeping by `sweep` (> 0). */
  function ccwArc(a0, sweep) {
    return G.arcPoints(a0, a0 + sweep, 0.04);
  }

  function fullCircle() {
    return G.arcPoints(0, TAU, 0.04).slice(0, -1);
  }

  /**
   * The region to the left of strand T, bounded by the strand itself (used
   * when edges are hidden). Returns a list of rings for the even-odd rule.
   */
  function strandRegion(ctx, T) {
    const { g, C } = ctx;
    const pts = strandPoints(ctx, T);
    if (T.from !== T.to) {
      const at = boundaryAngleOf(g, C, T.to);
      const as = boundaryAngleOf(g, C, T.from);
      let sweep = ((as - at) % TAU + TAU) % TAU;
      if (sweep < 1e-9) sweep = TAU;
      const arc = ccwArc(at, sweep);
      return [pts.concat(arc.slice(1, -1))];
    }
    const first = C.darts[T.darts[0]].head;
    if (C.verts[first].kind === 'white') return [fullCircle(), pts];
    return [pts];
  }

  /** Polygon of a face (counterclockwise for inner faces). */
  function facePolygon(ctx, f) {
    const { g, C } = ctx;
    const out = [];
    for (const d of C.faces[f].darts) {
      const dart = C.darts[d];
      let seg;
      if (dart.arc) {
        const a0 = g.verts[dart.tail].a;
        const a1 = g.verts[dart.head].a;
        if (dart.cw) {
          let sweep = ((a0 - a1) % TAU + TAU) % TAU;
          if (sweep < 1e-9) sweep = TAU;
          seg = G.arcPoints(a0, a0 - sweep, 0.04);
        } else {
          let sweep = ((a1 - a0) % TAU + TAU) % TAU;
          if (sweep < 1e-9) sweep = TAU;
          seg = G.arcPoints(a0, a0 + sweep, 0.04);
        }
      } else seg = M.endPoints(g, dart.eid, dart.end);
      for (let k = 0; k + 1 < seg.length; k++) out.push(seg[k]);
    }
    return out;
  }

  /** A good place for a face label: {point, clearance}. */
  function faceLabelPoint(ctx, f) {
    return G.labelPoint(facePolygon(ctx, f));
  }

  /** Even-odd point-in-rings test. */
  function inRings(p, rings) {
    let inside = false;
    for (const ring of rings) if (parityIn(p, ring)) inside = !inside;
    return inside;
  }

  function parityIn(p, pts) {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i];
      const b = pts[j];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }

  /**
   * What to fill for the "left of strand i" regions of the given labels.
   * With edges shown, regions are unions of faces (bounded by the edges the
   * strands follow): {mode: 'faces', items: [{set, poly}]}.
   * With edges hidden, regions are bounded by the strands themselves:
   * {mode: 'clip', regions: {label: rings}, items: [{set, inside: [label], outside: [label]}]},
   * one item for each combination of regions that actually occurs.
   */
  function regionPlan(ctx, labels, edgesShown) {
    const { A, g } = ctx;
    labels = labels.filter((i) => A.strandOf && A.strandOf[i] !== undefined);
    if (!labels.length) return { mode: edgesShown ? 'faces' : 'clip', items: [], regions: {} };
    const faceSet = (f) => labels.filter((i) => A.sides[A.strandOf[i]][f] === true);
    if (edgesShown) {
      const items = [];
      for (const f of A.C.innerFaces) {
        const set = faceSet(f);
        if (set.length) items.push({ set, poly: facePolygon(ctx, f), face: f });
      }
      return { mode: 'faces', items };
    }
    const regions = {};
    for (const i of labels) regions[i] = strandRegion(ctx, A.trips[A.strandOf[i]]);
    const sets = new Map();
    const note = (set) => {
      if (set.length) sets.set(set.join(','), set);
    };
    for (const f of A.C.innerFaces) note(faceSet(f));
    for (const vid in g.verts) {
      if (g.verts[vid].kind === 'boundary') continue;
      const p = M.vpos(g, vid);
      note(labels.filter((i) => inRings(p, regions[i])));
    }
    const items = [];
    for (const set of sets.values()) items.push({ set, inside: set, outside: labels.filter((i) => !set.includes(i)) });
    return { mode: 'clip', regions, items };
  }

  /** Ramer-Douglas-Peucker simplification of a polyline. */
  function simplify(pts, tol) {
    if (pts.length <= 2) return pts.slice();
    const keep = new Array(pts.length).fill(false);
    keep[0] = keep[pts.length - 1] = true;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let best = -1;
      let bd = tol;
      for (let k = a + 1; k < b; k++) {
        const d = G.pointSegDist(pts[k], pts[a], pts[b]);
        if (d > bd) {
          bd = d;
          best = k;
        }
      }
      if (best >= 0) {
        keep[best] = true;
        stack.push([a, best], [best, b]);
      }
    }
    return pts.filter((p, k) => keep[k]);
  }

  PGS.strandgeom = {
    regionPlan, simplify,
    context, dartPiece, strandPoints, arrowAt, arrowAtEnd, arrowHead, strandRegion, facePolygon, faceLabelPoint, fullCircle, inRings, sideSign,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
