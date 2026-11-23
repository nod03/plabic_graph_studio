/*
 * Automatic layout ("tidy") that keeps the planar embedding.
 *
 * The method is Tutte's barycentric embedding, made robust for plabic graphs
 * (which may have bivalent vertices, leaves, multiple edges and loops):
 * every edge is subdivided twice, every inner face gets an extra centre
 * vertex joined to all vertices on its boundary, and extra fixed points are
 * put on the boundary circle. Boundary vertices stay where they are. Every
 * free vertex is then placed at the average of its neighbours. Edges are
 * drawn straight when that is still a valid drawing, otherwise they are bent
 * through their subdivision points. The result is checked: the cyclic order
 * of edges at every vertex must be unchanged and no two edges may cross.
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});
  const G = PGS.geom;
  const M = PGS.model;
  const K = PGS.comb;
  const U = PGS.util;
  const TAU = 2 * Math.PI;

  /**
   * Barycentric layout of a combinatorial spec. angles[vid] gives the angle of
   * each boundary vertex. Returns {pos: {vid: [x, y]}, sub: {eid: [p, q]}},
   * where p, q are the subdivision points of the edge from spec.edges[eid].u to .v.
   */
  function tutte(spec, angles) {
    const C = K.compile(spec);
    const nodes = [];
    const addNode = (fixed, p) => {
      nodes.push({ fixed, p: p || [0, 0], nb: [] });
      return nodes.length - 1;
    };
    const link = (x, y) => {
      nodes[x].nb.push(y);
      nodes[y].nb.push(x);
    };
    const idx = {};
    for (const vid in spec.verts) {
      if (spec.verts[vid].kind === 'boundary') {
        const a = angles[vid];
        idx[vid] = addNode(true, [Math.cos(a), Math.sin(a)]);
      } else idx[vid] = addNode(false);
    }
    const sub = {};
    for (const eid in spec.edges) {
      const e = spec.edges[eid];
      sub[eid] = [addNode(false), addNode(false)];
      link(idx[e.u], sub[eid][0]);
      link(sub[eid][0], sub[eid][1]);
      link(sub[eid][1], idx[e.v]);
    }
    const arcNodes = {};
    for (let k = 1; k <= C.b; k++) {
      const a0 = angles[C.boundary[k - 1]];
      const a1 = angles[C.boundary[k % C.b]];
      let sweep = U.mod(a0 - a1, TAU);
      if (sweep < 1e-9) sweep = TAU;
      const m = Math.max(1, Math.round(sweep / 0.25));
      arcNodes[k] = [];
      for (let q = 1; q <= m; q++) {
        const a = a0 - (sweep * q) / (m + 1);
        arcNodes[k].push(addNode(true, [Math.cos(a), Math.sin(a)]));
      }
    }
    for (const fi of C.innerFaces) {
      const c = addNode(false);
      for (const d of C.faces[fi].darts) {
        const dart = C.darts[d];
        link(c, idx[dart.tail]);
        if (dart.arc) for (const x of arcNodes[dart.arcFrom]) link(c, x);
        else for (const x of sub[dart.eid]) link(c, x);
      }
    }
    solveBarycentric(nodes);
    const pos = {};
    for (const vid in idx) pos[vid] = nodes[idx[vid]].p.slice();
    const subPts = {};
    for (const eid in sub) subPts[eid] = sub[eid].map((x) => nodes[x].p.slice());
    return { pos, sub: subPts };
  }

  /** Solve "each free node is the average of its neighbours" by conjugate gradients. */
  function solveBarycentric(nodes) {
    const free = [];
    const row = new Array(nodes.length).fill(-1);
    nodes.forEach((nd, i) => {
      if (!nd.fixed) {
        row[i] = free.length;
        free.push(i);
      }
    });
    const n = free.length;
    if (!n) return;
    const apply = (x) => {
      const y = new Float64Array(n);
      for (let r = 0; r < n; r++) {
        const nd = nodes[free[r]];
        let s = nd.nb.length * x[r];
        for (const j of nd.nb) if (row[j] >= 0) s -= x[row[j]];
        y[r] = s;
      }
      return y;
    };
    for (const coord of [0, 1]) {
      const bvec = new Float64Array(n);
      for (let r = 0; r < n; r++) {
        for (const j of nodes[free[r]].nb) if (row[j] < 0) bvec[r] += nodes[j].p[coord];
      }
      const x = conjugateGradient(apply, bvec, n);
      for (let r = 0; r < n; r++) nodes[free[r]].p[coord] = x[r];
    }
  }

  function conjugateGradient(apply, b, n) {
    const x = new Float64Array(n);
    const r = Float64Array.from(b);
    const p = Float64Array.from(b);
    let rr = 0;
    for (let i = 0; i < n; i++) rr += r[i] * r[i];
    const tol = 1e-24 * Math.max(1, rr);
    for (let it = 0; it < 20 * n + 100 && rr > tol; it++) {
      const Ap = apply(p);
      let pAp = 0;
      for (let i = 0; i < n; i++) pAp += p[i] * Ap[i];
      if (pAp <= 0) break;
      const alpha = rr / pAp;
      let rr2 = 0;
      for (let i = 0; i < n; i++) {
        x[i] += alpha * p[i];
        r[i] -= alpha * Ap[i];
        rr2 += r[i] * r[i];
      }
      const beta = rr2 / rr;
      rr = rr2;
      for (let i = 0; i < n; i++) p[i] = r[i] + beta * p[i];
    }
    return x;
  }

  /** Validity of g as a drawing of `spec`: no crossings and the same cyclic orders. */
  function drawingMatches(g, spec) {
    const probs = M.problems(g).filter((p) => p.type === 'crossing' || p.type === 'coincident' || p.type === 'outside' || p.type === 'badLoop');
    const rot = K.rotationDiff(spec, M.toSpec(g));
    return { ok: !probs.length && !rot.length, probs, rot };
  }

  /**
   * Re-draw g (whose vertex and edge ids match `spec`) with the barycentric
   * layout. Boundary vertices keep their angles. Returns true on success; on
   * failure g is left unchanged and false is returned.
   */
  function applySpecLayout(g, spec) {
    const saved = PGS.util.deepClone({ verts: g.verts, edges: g.edges });
    const angles = {};
    for (const vid of spec.boundary) angles[vid] = g.verts[vid].a;
    let L;
    try {
      L = tutte(spec, angles);
    } catch (err) {
      return false;
    }
    for (const vid in spec.verts) {
      const v = g.verts[vid];
      if (v.kind !== 'boundary') {
        v.x = L.pos[vid][0];
        v.y = L.pos[vid][1];
      }
    }
    g.edges = {};
    for (const eid in spec.edges) g.edges[eid] = { id: eid, u: spec.edges[eid].u, v: spec.edges[eid].v, via: [] };
    // edges whose straight drawing would be degenerate are bent from the start
    const seenPair = {};
    for (const eid in spec.edges) {
      const e = spec.edges[eid];
      const key = e.u < e.v ? e.u + '|' + e.v : e.v + '|' + e.u;
      if (e.u === e.v || seenPair[key]) g.edges[eid].via = L.sub[eid].map((p) => p.slice());
      seenPair[key] = true;
    }
    for (let round = 0; round < 4; round++) {
      const chk = drawingMatches(g, spec);
      if (chk.ok) return true;
      const bend = new Set();
      for (const p of chk.probs) for (const eid of p.edges || []) bend.add(eid);
      for (const vid of chk.rot) for (const eid of M.incidentEdges(g, vid)) bend.add(eid);
      if (round === 3 || !bend.size) for (const eid in g.edges) bend.add(eid);
      for (const eid of bend) if (g.edges[eid]) g.edges[eid].via = L.sub[eid].map((p) => p.slice());
    }
    if (drawingMatches(g, spec).ok) return true;
    g.verts = saved.verts;
    g.edges = saved.edges;
    return false;
  }

  /** Tidy an existing drawing, keeping its embedding. */
  function tidy(g) {
    const spec = M.toSpec(g);
    return applySpecLayout(g, spec);
  }

  /**
   * Build the edges of g from clockwise neighbour lists (coordinate-free
   * files) and lay it out. rot[vid] lists the neighbours of each internal
   * vertex clockwise; extraEdges are edge pairs given in the file (needed
   * only for edges joining two boundary vertices). Multiple edges and loops
   * are matched up so that the embedding is planar.
   */
  function applyRotationLayout(g, rot, extraEdges) {
    extraEdges = extraEdges || [];
    const isB = (vid) => g.verts[vid].kind === 'boundary';
    const groups = new Map(); // "u|v" -> {u, v, A: [positions at u], B: [positions at v]}
    const bUse = {};
    for (const u in rot) {
      rot[u].forEach((v, k) => {
        if (!g.verts[v]) throw new Error('unknown vertex ' + v + ' in the "around" list of ' + u);
        if (isB(v)) {
          if (bUse[v]) throw new Error('boundary vertex ' + v + ' appears in more than one "around" list (it must have exactly one edge)');
          bUse[v] = { u, k };
          return;
        }
        if (!rot[v]) throw new Error('vertex ' + v + ' has no "around" list');
        const key = u < v ? u + '|' + v : v + '|' + u;
        if (!groups.has(key)) groups.set(key, { u: u < v ? u : v, v: u < v ? v : u, A: [], B: [] });
        const gr = groups.get(key);
        if (u === v) gr.A.push(k);
        else if (u === gr.u) gr.A.push(k);
        else gr.B.push(k);
      });
    }
    for (const [, gr] of groups) {
      if (gr.u === gr.v) {
        if (gr.A.length % 2) throw new Error('vertex ' + gr.u + ' lists itself an odd number of times');
      } else if (gr.A.length !== gr.B.length) {
        throw new Error(gr.u + ' lists ' + gr.v + ' ' + gr.A.length + ' time(s) but ' + gr.v + ' lists ' + gr.u + ' ' + gr.B.length + ' time(s)');
      }
    }
    const bbEdges = [];
    for (const e of extraEdges) {
      const [u, v] = e;
      if (isB(u) && isB(v)) {
        if (bUse[u] || bUse[v]) throw new Error('a boundary vertex has more than one edge');
        bUse[u] = { bb: true };
        bUse[v] = { bb: true };
        bbEdges.push([u, v]);
      }
    }
    for (const vid in g.verts) {
      if (isB(vid) && !bUse[vid]) throw new Error('boundary vertex ' + vid + ' has no edge');
    }

    // choices: for each multi-edge group, a pairing of the occurrences
    const multi = [];
    for (const [, gr] of groups) {
      if (gr.u === gr.v) multi.push({ gr, options: matchings(gr.A) });
      else multi.push({ gr, options: permutations(gr.B).map((perm) => gr.A.map((a, t) => [a, perm[t]])) });
    }
    let total = 1;
    for (const m of multi) total *= m.options.length;
    if (total > 20000) throw new Error('too many multiple edges to match up automatically; give coordinates instead');

    const choice = new Array(multi.length).fill(0);
    for (let tries = 0; tries < total; tries++) {
      const spec = buildSpec(g, rot, multi, choice, bUse, bbEdges);
      if (isPlanar(spec)) {
        g.edges = {};
        g.nextE = 1;
        for (const eid in spec.edges) g.edges[eid] = { id: eid, u: spec.edges[eid].u, v: spec.edges[eid].v, via: [] };
        // provisional positions so that applySpecLayout can fall back cleanly
        for (const vid in g.verts) if (!isB(vid)) { g.verts[vid].x = 0; g.verts[vid].y = 0; }
        if (!applySpecLayout(g, spec)) throw new Error('could not find a drawing for this graph');
        return g;
      }
      // next choice
      for (let t = 0; t < choice.length; t++) {
        choice[t]++;
        if (choice[t] < multi[t].options.length) break;
        choice[t] = 0;
      }
    }
    throw new Error(
      'the "around" lists do not describe a planar graph in the disk with boundary labels clockwise; ' +
        'check that every list goes clockwise'
    );
  }

  function buildSpec(g, rot, multi, choice, bUse, bbEdges) {
    const spec = { b: 0, boundary: M.boundaryOrder(g), verts: {}, edges: {}, rot: {} };
    spec.b = spec.boundary.length;
    for (const vid in g.verts) {
      spec.verts[vid] = { kind: g.verts[vid].kind };
      spec.rot[vid] = [];
    }
    for (const u in rot) spec.rot[u] = new Array(rot[u].length);
    let n = 1;
    const newEdge = (u, v) => {
      const id = 'e' + n++;
      spec.edges[id] = { u, v };
      return id;
    };
    multi.forEach((m, t) => {
      const gr = m.gr;
      for (const [a, b] of m.options[choice[t]]) {
        const id = newEdge(gr.u, gr.v);
        spec.rot[gr.u][a] = [id, 0];
        spec.rot[gr.v][b] = [id, 1];
      }
    });
    for (const bv in bUse) {
      const x = bUse[bv];
      if (x.bb) continue;
      const id = newEdge(x.u, bv);
      spec.rot[x.u][x.k] = [id, 0];
      spec.rot[bv] = [[id, 1]];
    }
    for (const [u, v] of bbEdges) {
      const id = newEdge(u, v);
      spec.rot[u] = [[id, 0]];
      spec.rot[v] = [[id, 1]];
    }
    return spec;
  }

  /** Euler's formula for the graph together with the boundary circle. */
  function isPlanar(spec) {
    let C;
    try {
      C = K.compile(spec);
    } catch (err) {
      return false;
    }
    const V = Object.keys(spec.verts).length;
    const E = Object.keys(spec.edges).length + spec.b;
    return V - E + C.faces.length === 2;
  }

  function permutations(arr) {
    if (arr.length <= 1) return [arr.slice()];
    const out = [];
    arr.forEach((x, i) => {
      const rest = arr.slice(0, i).concat(arr.slice(i + 1));
      for (const p of permutations(rest)) out.push([x].concat(p));
    });
    return out;
  }

  /** Perfect matchings of an even-length list (as lists of pairs). */
  function matchings(arr) {
    if (!arr.length) return [[]];
    const [a, ...rest] = arr;
    const out = [];
    rest.forEach((b, i) => {
      const others = rest.slice(0, i).concat(rest.slice(i + 1));
      for (const m of matchings(others)) out.push([[a, b]].concat(m));
    });
    return out;
  }

  PGS.layout = { tutte, applySpecLayout, applyRotationLayout, tidy, drawingMatches, isPlanar };
})(typeof globalThis !== 'undefined' ? globalThis : this);
