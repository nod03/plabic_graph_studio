/*
 * Combinatorial plabic graphs.
 *
 * A "spec" is the combinatorial content of a drawing:
 *   { b, boundary: [vid in label order], verts: {vid: {kind}}, edges: {eid: {u, v}},
 *     rot: {vid: [[eid, end], ...]} }   // edge-ends around each vertex, clockwise
 * where end = 0 means "the u-end of the edge" and end = 1 "the v-end".
 *
 * compile(spec) turns it into darts (directed half-edges) with the boundary
 * circle added as arcs, and traces the faces.
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});

  function cloneSpec(s) {
    return PGS.util.deepClone(s);
  }

  /**
   * Compile a spec. Darts 0..2m-1 are graph darts (dart 2k+end leaves the
   * `end` endpoint of the k-th edge); arc darts follow.
   */
  function compile(spec) {
    const C = {
      spec, b: spec.b, boundary: spec.boundary.slice(), labelOf: {}, verts: spec.verts,
      darts: [], twin: [], rot: {}, rotIdx: [], edgeDarts: {}, graphDeg: {},
    };
    spec.boundary.forEach((vid, i) => (C.labelOf[vid] = i + 1));
    const eids = Object.keys(spec.edges);
    eids.forEach((eid) => {
      const e = spec.edges[eid];
      const d0 = C.darts.length;
      C.darts.push({ tail: e.u, head: e.v, eid, end: 0, arc: false });
      C.darts.push({ tail: e.v, head: e.u, eid, end: 1, arc: false });
      C.twin[d0] = d0 + 1;
      C.twin[d0 + 1] = d0;
      C.edgeDarts[eid] = [d0, d0 + 1];
    });
    const dartOf = (eid, end) => C.edgeDarts[eid][end];
    for (const vid in spec.verts) {
      const r = (spec.rot[vid] || []).map(([eid, end]) => dartOf(eid, end));
      C.graphDeg[vid] = r.length;
      C.rot[vid] = r;
    }
    // boundary arcs: cw arc from label i to label i+1, and its ccw twin
    const b = spec.b;
    C.cwArc = [];
    C.ccwArc = [];
    for (let i = 0; i < b; i++) {
      const p = spec.boundary[i];
      const q = spec.boundary[(i + 1) % b];
      const dc = C.darts.length;
      C.darts.push({ tail: p, head: q, eid: null, arc: true, arcFrom: i + 1, cw: true });
      C.darts.push({ tail: q, head: p, eid: null, arc: true, arcFrom: i + 1, cw: false });
      C.twin[dc] = dc + 1;
      C.twin[dc + 1] = dc;
      C.cwArc[i + 1] = dc; // arc between labels i+1 and i+2 (clockwise), outer side
      C.ccwArc[i + 1] = dc + 1; // same arc, inner side
    }
    // rotation at a boundary vertex (clockwise): [cw arc out, graph edge(s), ccw arc out]
    for (let i = 0; i < b; i++) {
      const vid = spec.boundary[i];
      const cwOut = C.cwArc[i + 1];
      const ccwOut = C.ccwArc[((i - 1 + b) % b) + 1];
      C.rot[vid] = [cwOut].concat(C.rot[vid], [ccwOut]);
    }
    for (const vid in C.rot) C.rot[vid].forEach((d, k) => (C.rotIdx[d] = k));

    // faces: the face to the left of dart d continues with the dart just
    // clockwise of twin(d) at the head of d
    C.next = [];
    for (let d = 0; d < C.darts.length; d++) {
      const t = C.twin[d];
      const v = C.darts[d].head;
      const r = C.rot[v];
      C.next[d] = r[(C.rotIdx[t] + 1) % r.length];
    }
    C.faceOf = new Array(C.darts.length).fill(-1);
    C.faces = [];
    for (let d = 0; d < C.darts.length; d++) {
      if (C.faceOf[d] >= 0) continue;
      const f = { darts: [], outer: false };
      let x = d;
      let guard = 0;
      while (C.faceOf[x] < 0) {
        C.faceOf[x] = C.faces.length;
        f.darts.push(x);
        if (C.darts[x].arc && C.darts[x].cw) f.outer = true;
        x = C.next[x];
        if (++guard > C.darts.length + 5) throw new Error('face tracing failed');
      }
      C.faces.push(f);
    }
    // inner faces get consecutive numbers
    C.innerFaces = [];
    C.faces.forEach((f, i) => {
      if (!f.outer) C.innerFaces.push(i);
    });
    // boundary face at label i = face touching the arc from label i-1 to label i (OPS p. 12)
    C.boundaryFace = [];
    for (let i = 1; i <= b; i++) {
      const arcFrom = ((i - 2 + b) % b) + 1;
      C.boundaryFace[i] = C.faceOf[C.ccwArc[arcFrom]];
    }
    return C;
  }

  function colourOf(C, vid) {
    return C.verts[vid].kind;
  }

  function isBoundary(C, vid) {
    return C.verts[vid].kind === 'boundary';
  }

  /** An edge is "bicoloured" if both ends are internal and of different colours (Postnikov 2006, p. 47). */
  function isBicoloured(C, eid) {
    const e = C.spec.edges[eid];
    const ku = C.verts[e.u].kind;
    const kv = C.verts[e.v].kind;
    return ku !== 'boundary' && kv !== 'boundary' && ku !== kv;
  }

  // ---------------------------------------------------------------------------
  // Operations on specs (used to remove leaves as in FWZ Def 7.1.6)
  // ---------------------------------------------------------------------------

  function otherEnd(spec, eid, end) {
    const e = spec.edges[eid];
    return end === 0 ? e.v : e.u;
  }

  /** Remove a bivalent internal vertex (move M2). Returns the id of the merged edge. */
  function specRemoveBivalent(spec, vid) {
    const r = spec.rot[vid];
    if (!r || r.length !== 2) throw new Error('not bivalent');
    const [[e1, end1], [e2, end2]] = r;
    if (e1 === e2) throw new Error('loop at a bivalent vertex');
    const u = otherEnd(spec, e1, end1);
    const w = otherEnd(spec, e2, end2);
    const uEnd = 1 - end1; // the end of e1 at u
    const wEnd = 1 - end2;
    // new edge e1 runs from u (end 0) to w (end 1)
    spec.edges[e1] = { u, v: w };
    spec.rot[u] = spec.rot[u].map(([x, en]) => (x === e1 && en === uEnd ? [e1, 0] : [x, en]));
    spec.rot[w] = spec.rot[w].map(([x, en]) => (x === e2 && en === wEnd ? [e1, 1] : [x, en]));
    delete spec.edges[e2];
    delete spec.rot[vid];
    delete spec.verts[vid];
    return e1;
  }

  /** Delete a leaf (internal degree-1 vertex) together with its edge. */
  function specDeleteLeaf(spec, vid) {
    const [[eid, end]] = spec.rot[vid];
    const u = otherEnd(spec, eid, end);
    spec.rot[u] = spec.rot[u].filter(([x]) => x !== eid);
    delete spec.edges[eid];
    delete spec.rot[vid];
    delete spec.verts[vid];
  }

  /** Internal degree-1 vertices that are not lollipops (their neighbour is internal). */
  function leaves(spec) {
    const out = [];
    for (const vid in spec.verts) {
      if (spec.verts[vid].kind === 'boundary') continue;
      const r = spec.rot[vid];
      if (r.length !== 1) continue;
      const u = otherEnd(spec, r[0][0], r[0][1]);
      if (spec.verts[u].kind !== 'boundary') out.push(vid);
    }
    return out;
  }

  /**
   * FWZ Def 7.1.6, second paragraph: repeatedly contract leaf edges whose ends
   * have the same colour and delete bivalent vertices (M2). Returns
   * {spec, removed, stuckLeaves} where stuckLeaves are leaves that could not
   * be removed (then the graph is not reduced).
   */
  function removeLeaves(spec0) {
    const spec = cloneSpec(spec0);
    let removed = 0;
    let changed = true;
    while (changed) {
      changed = false;
      for (const vid of leaves(spec)) {
        if (!spec.verts[vid]) continue;
        const [[eid, end]] = spec.rot[vid];
        const u = otherEnd(spec, eid, end);
        if (spec.verts[u].kind === spec.verts[vid].kind) {
          specDeleteLeaf(spec, vid);
          removed++;
          changed = true;
        }
      }
      for (const vid of Object.keys(spec.verts)) {
        if (!spec.verts[vid] || spec.verts[vid].kind === 'boundary') continue;
        const r = spec.rot[vid];
        if (r.length === 2 && r[0][0] !== r[1][0]) {
          specRemoveBivalent(spec, vid);
          removed++;
          changed = true;
        }
      }
    }
    return { spec, removed, stuckLeaves: leaves(spec) };
  }

  /** Compare two rotation systems (same vertex and edge ids); returns list of vertices that differ. */
  function rotationDiff(specA, specB) {
    const diff = [];
    const key = (x) => x[0] + ':' + x[1];
    for (const vid in specA.rot) {
      const a = (specA.rot[vid] || []).map(key);
      const b = ((specB.rot && specB.rot[vid]) || []).map(key);
      if (a.length !== b.length) { diff.push(vid); continue; }
      if (!a.length) continue;
      const k = b.indexOf(a[0]);
      let ok = k >= 0;
      for (let i = 0; ok && i < a.length; i++) if (b[(k + i) % b.length] !== a[i]) ok = false;
      if (!ok) diff.push(vid);
    }
    for (const vid in specB.rot) if (!(vid in specA.rot)) diff.push(vid);
    return diff;
  }

  PGS.comb = { compile, cloneSpec, colourOf, isBoundary, isBicoloured, otherEnd, specRemoveBivalent, specDeleteLeaf, leaves, removeLeaves, rotationDiff };
})(typeof globalThis !== 'undefined' ? globalThis : this);
