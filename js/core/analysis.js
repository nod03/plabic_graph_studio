/*
 * Trips, strands, reducedness, decorated permutations and face labels.
 *
 * Conventions (see docs/MANUAL.md, "Conventions"):
 *  - Trips follow FWZ Def 7.1.8: sharpest right turn at black vertices,
 *    sharpest left turn at white vertices, U-turn at vertices of degree 1.
 *    OPS Def 6.2 draws the same paths as strands.
 *  - "Strand i" is the strand that ENDS at boundary vertex i (OPS p. 11).
 *  - Reducedness: FWZ Def 7.1.6 (leaves are first removed as in its second
 *    paragraph), tested with the bad-features criterion of FWZ Thm 7.8.5 /
 *    Postnikov 2006 Thm 13.2, reported as OPS's three strand conditions.
 *    "Essential" (self-)intersections are those at edges whose two endpoints
 *    are internal vertices of different colours (Postnikov 2006 p. 47).
 *  - Face labels are target labels: a face is labelled by the set of i such
 *    that it lies to the left of strand i (OPS Def 6.5 ff., FWZ Thm 7.13.16).
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});
  const U = PGS.util;
  const K = PGS.comb;

  // ---------------------------------------------------------------------------
  // Trips
  // ---------------------------------------------------------------------------

  /** Rules of the road (FWZ Def 7.1.8): the dart a trip takes after arriving along dart d. */
  function nextTripDart(C, d) {
    const v = C.darts[d].head;
    const r = C.rot[v];
    const t = C.twin[d];
    const n = r.length;
    if (n === 1) return t; // U-turn at a vertex of degree 1
    const k = C.rotIdx[t];
    // rot is clockwise: white = sharpest left turn = next half-edge clockwise
    return C.verts[v].kind === 'white' ? r[(k + 1) % n] : r[(k - 1 + n) % n];
  }

  function graphDartCount(C) {
    return 2 * Object.keys(C.spec.edges).length;
  }

  /**
   * All trips of a compiled graph: one-way trips from each boundary vertex
   * (in label order), then roundtrips. Returns {trips, tripOf, posOf}.
   */
  function computeTrips(C) {
    const nd = graphDartCount(C);
    const tripOf = new Array(nd).fill(-1);
    const posOf = new Array(nd).fill(-1);
    const trips = [];
    for (let i = 1; i <= C.b; i++) {
      const vid = C.boundary[i - 1];
      const out = C.rot[vid].filter((d) => !C.darts[d].arc);
      if (out.length !== 1) continue;
      const T = { id: trips.length, kind: 'oneway', from: i, to: null, darts: [] };
      let d = out[0];
      let guard = 0;
      for (;;) {
        if (tripOf[d] >= 0) throw new Error('trip tracing failed');
        tripOf[d] = T.id;
        posOf[d] = T.darts.length;
        T.darts.push(d);
        const h = C.darts[d].head;
        if (C.verts[h].kind === 'boundary') {
          T.to = C.labelOf[h];
          break;
        }
        d = nextTripDart(C, d);
        if (++guard > nd + 2) throw new Error('trip tracing failed');
      }
      trips.push(T);
    }
    for (let d0 = 0; d0 < nd; d0++) {
      if (tripOf[d0] >= 0) continue;
      const T = { id: trips.length, kind: 'round', from: null, to: null, darts: [] };
      let d = d0;
      let guard = 0;
      do {
        tripOf[d] = T.id;
        posOf[d] = T.darts.length;
        T.darts.push(d);
        d = nextTripDart(C, d);
        if (++guard > nd + 2) throw new Error('roundtrip tracing failed');
      } while (d !== d0);
      trips.push(T);
    }
    return { trips, tripOf, posOf };
  }

  /** Vertices visited by a trip, in order (for messages). */
  function tripVertices(C, T) {
    const out = [];
    if (T.darts.length) out.push(C.darts[T.darts[0]].tail);
    for (const d of T.darts) out.push(C.darts[d].head);
    return out;
  }

  // ---------------------------------------------------------------------------
  // Which faces lie to the left of a strand
  // ---------------------------------------------------------------------------

  /** Face adjacency across graph edges: adj[f] = [[g, eid], ...]. */
  function faceAdjacency(C) {
    const adj = C.faces.map(() => []);
    for (const eid in C.edgeDarts) {
      const [d0, d1] = C.edgeDarts[eid];
      const f0 = C.faceOf[d0];
      const f1 = C.faceOf[d1];
      adj[f0].push([f1, eid]);
      adj[f1].push([f0, eid]);
    }
    return adj;
  }

  /**
   * For a one-way trip T from s to t: side[f] = true if face f lies to the
   * left of the strand, false if to the right (null for the outer face).
   *
   * Method: the boundary arc from label k to k+1 lies to the left of a strand
   * from s to t exactly when k is in the cyclic interval [s, t-1] (the strand
   * separates the disk into the part containing the clockwise arc from s to t,
   * on its left, and the rest). If s = t the strand is a loop at s, which is
   * clockwise (everything on its left) if the vertex next to s is white and
   * counterclockwise if it is black (OPS Def 6.5). Crossing a graph edge that
   * the strand runs along exactly once changes the side; crossing an edge it
   * runs along twice (once each way) or not at all does not.
   */
  function tripSides(C, T, adj) {
    adj = adj || faceAdjacency(C);
    const side = new Array(C.faces.length).fill(null);
    const uses = {};
    for (const d of T.darts) {
      const e = C.darts[d].eid;
      uses[e] = (uses[e] || 0) + 1;
    }
    const b = C.b;
    let arcLeft;
    if (T.from !== T.to) {
      const len = U.mod(T.to - T.from, b);
      arcLeft = (k) => U.mod(k - T.from, b) < len;
    } else {
      const h = C.darts[T.darts[0]].head;
      const white = C.verts[h].kind === 'white';
      arcLeft = () => white;
    }
    const queue = [];
    let conflict = false;
    for (let k = 1; k <= b; k++) {
      const f = C.faceOf[C.ccwArc[k]];
      const val = arcLeft(k);
      if (side[f] === null) {
        side[f] = val;
        queue.push(f);
      } else if (side[f] !== val) conflict = true;
    }
    for (let qi = 0; qi < queue.length; qi++) {
      const f = queue[qi];
      for (const [g, eid] of adj[f]) {
        const val = (uses[eid] || 0) % 2 === 1 ? !side[f] : side[f];
        if (side[g] === null) {
          side[g] = val;
          queue.push(g);
        } else if (side[g] !== val) conflict = true;
      }
    }
    return { side, conflict };
  }

  // ---------------------------------------------------------------------------
  // Leaves (FWZ Def 7.1.6, second paragraph)
  // ---------------------------------------------------------------------------

  /**
   * Remove leaves as FWZ Def 7.1.6 allows: contract a leaf edge whose ends
   * have the same colour, and delete (M2) a bivalent vertex that a leaf hangs
   * from so that the leaf meets a new neighbour. Only what is needed is
   * changed, so the result stays close to the drawing. Returns
   * {spec, chain, log, stuck} where chain[eid] lists the original edges that
   * a (possibly merged) edge stands for, and stuck lists leaves that cannot
   * be removed (then the graph is not reduced).
   */
  function leafProcess(spec0) {
    const spec = K.cloneSpec(spec0);
    const chain = {};
    for (const eid in spec.edges) chain[eid] = [eid];
    const log = [];
    let changed = true;
    let guard = 0;
    while (changed) {
      changed = false;
      if (++guard > 10000) throw new Error('leaf removal did not terminate');
      for (const w of K.leaves(spec)) {
        if (!spec.verts[w] || spec.rot[w].length !== 1) continue;
        const [eid, end] = spec.rot[w][0];
        const u = K.otherEnd(spec, eid, end);
        if (spec.verts[u].kind === 'boundary') continue; // it has become a lollipop
        if (spec.verts[u].kind === spec.verts[w].kind) {
          K.specDeleteLeaf(spec, w);
          log.push({ op: 'contract', leaf: w, into: u, edges: chain[eid] });
          delete chain[eid];
          changed = true;
        } else if (spec.rot[u].length === 2 && spec.rot[u][0][0] !== spec.rot[u][1][0]) {
          const merged = removeBivalentTracked(spec, u, chain);
          log.push({ op: 'M2', vertex: u, edge: merged });
          changed = true;
        }
      }
    }
    return { spec, chain, log, stuck: K.leaves(spec) };
  }

  /** M2 removal that also keeps chain[eid] = original edges from spec.edges[eid].u to .v. */
  function removeBivalentTracked(spec, vid, chain) {
    const [[e1, end1], [e2, end2]] = spec.rot[vid];
    // chain of e1 oriented towards vid, chain of e2 oriented away from vid
    const c1 = end1 === 1 ? chain[e1].slice() : chain[e1].slice().reverse();
    const c2 = end2 === 0 ? chain[e2].slice() : chain[e2].slice().reverse();
    const merged = K.specRemoveBivalent(spec, vid);
    chain[merged] = c1.concat(c2);
    if (merged !== e2) delete chain[e2];
    return merged;
  }

  // ---------------------------------------------------------------------------
  // Reducedness (FWZ Def 7.1.6, Thm 7.8.5; Postnikov 2006 Thm 13.2; OPS p. 11)
  // ---------------------------------------------------------------------------

  /**
   * Test whether a (valid) plabic graph is reduced. `names` provides
   * vertex(vid) and edge(u, v) strings for messages.
   * Returns {
   *   reduced, hadLeaves, leafLog, stuck: [{leaf, nbr, edges}],
   *   roundtrips: [{verts, edges}], selfInt: [{strand, edges, u, v}],
   *   badDouble: [{strands: [i, j], e1: {...}, e2: {...}}], fixedNotLollipop: [i],
   *   failures: [{cond, text}], spec (leafless), decperm (if reduced)
   * }
   */
  function reducedness(spec0, names) {
    names = names || defaultNames();
    const res = {
      reduced: false, hadLeaves: K.leaves(spec0).length > 0, leafLog: [], stuck: [], roundtrips: [], selfInt: [],
      badDouble: [], fixedNotLollipop: [], failures: [], spec: null, decperm: null,
    };
    const lp = leafProcess(spec0);
    res.leafLog = lp.log;
    res.spec = lp.spec;
    const chainOf = (eid) => lp.chain[eid] || [eid];

    if (lp.stuck.length) {
      for (const w of lp.stuck) {
        const [eid, end] = lp.spec.rot[w][0];
        const u = K.otherEnd(lp.spec, eid, end);
        res.stuck.push({ leaf: w, nbr: u, edges: chainOf(eid) });
        res.failures.push({
          cond: 2, rank: 2,
          text:
            'the leaf ' + names.vertex(w) + ' hangs from ' + names.vertex(u) +
            ', which has the other colour, and FWZ Def 7.1.6 cannot remove it; the strand that runs around the leaf ' +
            'crosses itself on that edge',
        });
      }
      return res;
    }

    const C = K.compile(lp.spec);
    const { trips, tripOf, posOf } = computeTrips(C);
    const strandName = (T) => (T.kind === 'oneway' ? 'strand ' + T.to : 'a closed strand');
    const edgeText = (eid) => {
      const e = lp.spec.edges[eid];
      return names.edge(e.u, e.v, chainOf(eid));
    };

    // (1) no closed strands (roundtrips)
    for (const T of trips) {
      if (T.kind !== 'round') continue;
      const verts = tripVertices(C, T);
      const edges = [];
      for (const d of T.darts) edges.push(...chainOf(C.darts[d].eid));
      res.roundtrips.push({ verts, edges });
      const shown = Array.from(new Set(verts)).map(names.vertex);
      res.failures.push({
        cond: 1, rank: 1,
        text: 'there is a closed strand in the interior (a roundtrip, FWZ Def 7.1.8) passing ' + listText(shown, 6),
      });
    }

    // (2) no essential self-intersections
    for (const eid in C.edgeDarts) {
      if (!K.isBicoloured(C, eid)) continue;
      const [d0, d1] = C.edgeDarts[eid];
      if (tripOf[d0] !== tripOf[d1]) continue;
      const T = trips[tripOf[d0]];
      if (T.kind === 'round') continue; // already reported under (1)
      const e = lp.spec.edges[eid];
      res.selfInt.push({ strand: T.to, edges: chainOf(eid), u: e.u, v: e.v });
      res.failures.push({
        cond: 2, rank: 2,
        text: strandName(T) + ' passes through itself at ' + edgeText(eid) +
          ' (it runs along this edge in both directions: an essential self-intersection, FWZ Def 7.8.2)',
      });
    }

    // fixed points must be lollipops (Postnikov 2006 Thm 13.2 (4); FWZ Prop 7.1.17).
    // OPS allow a strand that starts and ends at i only as a simple loop around a lollipop.
    for (const T of trips) {
      if (T.kind !== 'oneway' || T.from !== T.to) continue;
      const w = C.darts[T.darts[0]].head;
      const lolli = C.verts[w].kind !== 'boundary' && C.rot[w].length === 1;
      if (!lolli) {
        res.fixedNotLollipop.push(T.to);
        res.failures.push({
          cond: 2, rank: 4,
          text: 'strand ' + T.to + ' starts and ends at boundary vertex ' + T.to +
            ' but is not a simple loop around a lollipop (Postnikov 2006 Thm 13.2 (4), FWZ Prop 7.1.17)',
        });
      }
    }

    // (3) no bad double crossings
    const pairs = new Map();
    for (const eid in C.edgeDarts) {
      if (!K.isBicoloured(C, eid)) continue;
      const [d0, d1] = C.edgeDarts[eid];
      let a = tripOf[d0];
      let b = tripOf[d1];
      if (a === b) continue;
      if (trips[a].kind === 'round' || trips[b].kind === 'round') continue;
      let pa = posOf[d0];
      let pb = posOf[d1];
      if (a > b) {
        [a, b] = [b, a];
        [pa, pb] = [pb, pa];
      }
      const key = a + ',' + b;
      if (!pairs.has(key)) pairs.set(key, []);
      pairs.get(key).push({ pa, pb, eid });
    }
    for (const [key, list] of pairs) {
      if (list.length < 2) continue;
      list.sort((x, y) => x.pa - y.pa);
      for (let k = 0; k + 1 < list.length; k++) {
        if (list[k].pb < list[k + 1].pb) {
          const [a, b] = key.split(',').map(Number);
          const A = trips[a];
          const B = trips[b];
          const e1 = list[k].eid;
          const e2 = list[k + 1].eid;
          res.badDouble.push({
            strands: [A.to, B.to],
            e1: { edges: chainOf(e1), u: lp.spec.edges[e1].u, v: lp.spec.edges[e1].v },
            e2: { edges: chainOf(e2), u: lp.spec.edges[e2].u, v: lp.spec.edges[e2].v },
          });
          res.failures.push({
            cond: 3, rank: 3,
            text: 'strands ' + A.to + ' and ' + B.to + ' cross at ' + edgeText(e1) + ' and again at ' + edgeText(e2) +
              ', and both strands run from the first crossing to the second (a bad double crossing, FWZ Def 7.8.2)',
          });
          break; // one witness per pair of strands
        }
      }
    }

    res.failures.sort((x, y) => x.rank - y.rank);
    res.reduced = res.failures.length === 0;
    if (res.reduced) {
      // decorated trip permutation (FWZ Def 7.1.20, Remark 7.1.21)
      const p = new Array(C.b);
      const col = new Array(C.b).fill(0);
      for (const T of trips) {
        p[T.from - 1] = T.to;
        if (T.from === T.to) col[T.from - 1] = C.verts[C.darts[T.darts[0]].head].kind === 'white' ? -1 : 1;
      }
      res.decperm = PGS.perm.make(p, col);
    }
    return res;
  }

  function listText(items, max) {
    if (items.length <= max) return items.join(', ');
    return items.slice(0, max).join(', ') + ' and ' + (items.length - max) + ' more';
  }

  function defaultNames() {
    return {
      vertex: (vid) => String(vid),
      edge: (u, v) => 'the edge ' + u + '–' + v,
    };
  }

  /** Names used in messages, for a geometric graph g. */
  function graphNames(g) {
    const M = PGS.model;
    const labels = M.labelMap(g);
    const vname = (vid) => {
      const v = g.verts[vid];
      if (!v) return String(vid);
      if (v.kind === 'boundary') return 'boundary vertex ' + labels[vid];
      return v.kind + ' vertex ' + vid;
    };
    const short = (vid) => M.shortName(g, vid, labels);
    const parallel = (eid) => {
      const e = g.edges[eid];
      if (!e) return 1;
      return Object.values(g.edges).filter((f) => (f.u === e.u && f.v === e.v) || (f.u === e.v && f.v === e.u)).length;
    };
    return {
      vertex: vname,
      edge: (u, v, chain) => {
        let s = 'the edge ' + short(u) + '–' + short(v);
        if (chain && chain.length > 1) s += ' (after removing leaves, this edge stands for the path of edges ' + chain.join(', ') + ')';
        else if (chain && chain.length === 1 && parallel(chain[0]) > 1) s += ' (edge ' + chain[0] + ', one of ' + parallel(chain[0]) + ' parallel edges)';
        return s;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Whole-graph analysis
  // ---------------------------------------------------------------------------

  const FATAL = { crossing: 1, coincident: 1, outside: 1, badLoop: 1 };

  function isFatal(p, g) {
    if (FATAL[p.type]) return true;
    if (p.type === 'boundaryDegree') return PGS.model.degree(g, p.verts[0]) > 1;
    return false;
  }

  /**
   * Analyse a geometric graph. Returns an object with
   *   problems, fatal (problems that stop the analysis), drawable, valid,
   *   spec, C, trips, tripOf, posOf, strandOf[label] (trip ending at label),
   *   sides[tripId] (face sides, one-way trips), and when valid:
   *   tripPerm, red (reducedness), decperm (if reduced), faceLabels (inner face -> sorted labels),
   *   expectedFaces, innerFaceCount.
   */
  function analyse(g) {
    const M = PGS.model;
    const A = { graph: g, problems: M.problems(g), drawable: false, valid: false, warnings: [] };
    A.fatal = A.problems.filter((p) => isFatal(p, g));
    if (A.fatal.length) return A;
    try {
      A.spec = M.toSpec(g);
      A.C = K.compile(A.spec);
      const tr = computeTrips(A.C);
      A.trips = tr.trips;
      A.tripOf = tr.tripOf;
      A.posOf = tr.posOf;
    } catch (err) {
      A.fatal = [{ type: 'internal', message: 'could not trace the graph: ' + err.message }];
      return A;
    }
    A.drawable = true;
    A.strandOf = {};
    for (const T of A.trips) if (T.kind === 'oneway') A.strandOf[T.to] = T.id;
    A.adj = faceAdjacency(A.C);
    A.sides = {};
    for (const T of A.trips) {
      if (T.kind !== 'oneway') continue;
      const s = tripSides(A.C, T, A.adj);
      A.sides[T.id] = s.side;
      if (s.conflict) A.warnings.push('the sides of strand ' + T.to + ' could not be determined consistently');
    }
    A.innerFaceCount = A.C.innerFaces.length;
    A.valid = A.problems.length === 0;
    if (!A.valid) return A;

    A.names = graphNames(g);
    A.tripPerm = new Array(A.C.b);
    for (const T of A.trips) if (T.kind === 'oneway') A.tripPerm[T.from - 1] = T.to;
    A.red = reducedness(A.spec, A.names);
    A.decperm = A.red.reduced ? A.red.decperm : null;
    A.faceLabels = faceLabels(A);
    if (A.decperm) A.expectedFaces = PGS.perm.expectedFaces(A.decperm);
    return A;
  }

  /** Target face labels: inner face index -> sorted list of i with the face left of strand i. */
  function faceLabels(A) {
    const out = {};
    for (const f of A.C.innerFaces) out[f] = [];
    for (let i = 1; i <= A.C.b; i++) {
      const t = A.strandOf[i];
      if (t === undefined) continue;
      const side = A.sides[t];
      for (const f of A.C.innerFaces) if (side[f] === true) out[f].push(i);
    }
    return out;
  }

  /** Distinct face labels as sorted arrays, sorted by size then lexicographically. */
  function labelCollection(A) {
    const seen = new Map();
    for (const f in A.faceLabels) {
      const L = A.faceLabels[f];
      seen.set(U.setKey(L), L);
    }
    return Array.from(seen.values()).sort((x, y) => x.length - y.length || cmpLex(x, y));
  }

  function cmpLex(x, y) {
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
    return x.length - y.length;
  }

  /** Inner face indices in a stable display order: boundary faces by label first, then the rest. */
  function orderedFaces(A) {
    const out = [];
    const seen = new Set();
    for (let i = 1; i <= A.C.b; i++) {
      const f = A.C.boundaryFace[i];
      if (!seen.has(f)) {
        seen.add(f);
        out.push(f);
      }
    }
    for (const f of A.C.innerFaces) if (!seen.has(f)) out.push(f);
    return out;
  }

  PGS.analysis = {
    nextTripDart, computeTrips, tripVertices, faceAdjacency, tripSides, leafProcess, reducedness, analyse, faceLabels,
    labelCollection, orderedFaces, graphNames, cmpLex,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
