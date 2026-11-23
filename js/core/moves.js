/*
 * Local moves (M1), (M2), (M3) of FWZ Def 7.1.5, done on the drawing.
 *
 *  (M1) square move: change the colours of the four vertices of a
 *       quadrilateral face whose colours alternate and which are trivalent.
 *  (M2) remove a bivalent vertex and merge its two edges, or insert a
 *       bivalent vertex in the middle of an edge.
 *  (M3) contract an edge joining two internal vertices of the same colour
 *       (each endpoint must have another edge: "hanging edges positive",
 *       FWZ Fig 7.4), or uncontract a vertex into two vertices of its colour.
 *
 * Every move is checked on the drawing: after the move no edges may cross
 * and the cyclic order of edges at the changed vertices must be the one the
 * move prescribes. If the current drawing does not allow that, the move is
 * refused with an explanation (moving vertices or tidying the layout helps).
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});
  const G = PGS.geom;
  const M = PGS.model;

  const clone = (x) => PGS.util.deepClone(x);
  const FATAL = { crossing: 1, coincident: 1, outside: 1, badLoop: 1 };

  function otherEnd(g, eid, vid) {
    const e = g.edges[eid];
    return e.u === vid ? e.v : e.u;
  }

  /** Fatal drawing problems that involve the given vertices or their edges. */
  function localProblems(h, vids) {
    const near = new Set();
    for (const v of vids) for (const eid of M.incidentEdges(h, v)) near.add(eid);
    return M.problems(h).filter((p) => {
      if (!FATAL[p.type]) return false;
      if ((p.verts || []).some((v) => vids.includes(v))) return true;
      return (p.edges || []).some((e) => near.has(e));
    });
  }

  function cyclicEqual(a, b) {
    if (a.length !== b.length) return false;
    if (!a.length) return true;
    const k = b.indexOf(a[0]);
    if (k < 0) return false;
    for (let i = 0; i < a.length; i++) if (b[(k + i) % b.length] !== a[i]) return false;
    return true;
  }

  const endKey = (x) => x.eid + ':' + x.end;

  function replaceGraph(g, h) {
    for (const k of Object.keys(g)) delete g[k];
    Object.assign(g, h);
  }

  // ---------------------------------------------------------------------------
  // (M1)
  // ---------------------------------------------------------------------------

  /** Quadrilateral inner faces of an analysed graph, with whether (M1) applies. */
  function squares(A) {
    const out = [];
    if (!A || !A.C) return out;
    const C = A.C;
    for (const f of C.innerFaces) {
      const darts = C.faces[f].darts;
      if (darts.length !== 4 || darts.some((d) => C.darts[d].arc)) continue;
      const verts = darts.map((d) => C.darts[d].tail);
      if (new Set(verts).size !== 4) continue;
      let reason = null;
      for (let k = 0; k < 4 && !reason; k++) {
        const v = verts[k];
        if (C.verts[v].kind === 'boundary') reason = 'a vertex of this face is a boundary vertex';
        else if (C.graphDeg[v] !== 3) reason = 'the square move needs all four vertices to be trivalent (' + v + ' has degree ' + C.graphDeg[v] + ')';
        else if (C.verts[v].kind === C.verts[verts[(k + 1) % 4]].kind) reason = 'the square move needs the colours to alternate around the face';
      }
      out.push({ face: f, verts, edges: darts.map((d) => C.darts[d].eid), ok: !reason, reason });
    }
    return out;
  }

  function applyM1(g, sq) {
    if (!sq.ok) throw new Error(sq.reason);
    for (const v of sq.verts) g.verts[v].kind = g.verts[v].kind === 'white' ? 'black' : 'white';
    return { verts: sq.verts, message: '(M1) square move: swapped the colours of ' + sq.verts.join(', ') };
  }

  // ---------------------------------------------------------------------------
  // (M2)
  // ---------------------------------------------------------------------------

  function m2RemoveCheck(g, vid) {
    const v = g.verts[vid];
    if (!v || v.kind === 'boundary') return '(M2) removes an internal vertex';
    const inc = M.incidentEdges(g, vid);
    if (inc.length !== 2) return '(M2) removes a vertex of degree 2; this one has degree ' + inc.length;
    if (inc[0] === inc[1]) return 'this vertex has only a loop';
    return null;
  }

  /** Remove a bivalent vertex, merging its edges along the same path. Returns the new edge id. */
  function m2Remove(g, vid) {
    const reason = m2RemoveCheck(g, vid);
    if (reason) throw new Error(reason);
    const [e1, e2] = M.incidentEdges(g, vid);
    const u = otherEnd(g, e1, vid);
    const w = otherEnd(g, e2, vid);
    const p1 = M.edgePoints(g, e1, u); // u ... vid
    const p2 = M.edgePoints(g, e2, vid); // vid ... w
    const path = p1.concat(p2.slice(1));
    delete g.edges[e1];
    delete g.edges[e2];
    delete g.verts[vid];
    const id = M.addEdge(g, u, w, path.slice(1, -1));
    return { edge: id, verts: [u, w], message: '(M2) removed the bivalent vertex ' + vid };
  }

  /** Where an inserted vertex would go: {point, seg, t} on the edge, away from its ends. */
  function m2InsertPoint(g, eid, point) {
    const pts = M.edgePoints(g, eid);
    const L = G.polylineLength(pts);
    const pr = G.projectOnPolyline(point, pts);
    const s = Math.max(0.2 * L, Math.min(0.8 * L, pr.s));
    return G.pointAtLength(pts, s);
  }

  /** Insert a bivalent vertex of the given colour into an edge, near `point`. */
  function m2Insert(g, eid, point, colour) {
    const e = g.edges[eid];
    if (!e) throw new Error('no such edge');
    const pts = M.edgePoints(g, eid);
    const at = m2InsertPoint(g, eid, point);
    const q = at.point;
    const first = pts.slice(0, at.seg + 1);
    if (G.dist(first[first.length - 1], q) > 1e-9) first.push(q);
    const second = [q];
    let k = at.seg + 1;
    if (k < pts.length && G.dist(pts[k], q) < 1e-9) k++;
    for (; k < pts.length; k++) second.push(pts[k]);
    const vid = M.addInternal(g, q[0], q[1], colour === 'white' ? 'white' : 'black');
    delete g.edges[eid];
    M.addEdge(g, e.u, vid, first.slice(1, -1));
    M.addEdge(g, vid, e.v, second.slice(1, -1));
    return { vertex: vid, verts: [vid], message: '(M2) inserted the bivalent ' + g.verts[vid].kind + ' vertex ' + vid };
  }

  // ---------------------------------------------------------------------------
  // (M3)
  // ---------------------------------------------------------------------------

  function m3ContractCheck(g, eid) {
    const e = g.edges[eid];
    if (!e) return 'no such edge';
    if (e.u === e.v) return 'a loop cannot be contracted';
    const ku = g.verts[e.u].kind;
    const kv = g.verts[e.v].kind;
    if (ku === 'boundary' || kv === 'boundary') return '(M3) contracts an edge between two internal vertices';
    if (ku !== kv) return '(M3) contracts an edge whose two endpoints have the same colour';
    if (M.degree(g, e.u) < 2 || M.degree(g, e.v) < 2) {
      return 'contracting a leaf edge is not an (M3) move (FWZ Def 7.1.6): each endpoint needs another edge';
    }
    return null;
  }

  /** Contract a same-coloured edge. Returns {vertex, message}; throws if the drawing does not allow it. */
  function m3Contract(g, eid) {
    const reason = m3ContractCheck(g, eid);
    if (reason) throw new Error(reason);
    const e = g.edges[eid];
    const u = e.u;
    const v = e.v;
    const kind = g.verts[u].kind;
    const ru = M.rotationAt(g, u);
    const rv = M.rotationAt(g, v);
    const iu = ru.findIndex((x) => x.eid === eid && x.end === 0);
    const iv = rv.findIndex((x) => x.eid === eid && x.end === 1);
    const expected = [];
    for (let t = 1; t < ru.length; t++) expected.push(endKey(ru[(iu + t) % ru.length]));
    for (let t = 1; t < rv.length; t++) expected.push(endKey(rv[(iv + t) % rv.length]));

    const pts = M.edgePoints(g, eid);
    const cands = [G.pointAtFraction(pts, 0.5).point, M.vpos(g, u), M.vpos(g, v), G.pointAtFraction(pts, 0.3).point, G.pointAtFraction(pts, 0.7).point];
    for (const p of cands) {
      for (const loopSide of [1, -1]) {
        const h = clone(g);
        const nid = M.freshId(h, 'v');
        h.verts[nid] = { id: nid, kind, x: p[0], y: p[1] };
        delete h.edges[eid];
        for (const f of Object.values(h.edges)) {
          if (f.u === u || f.u === v) f.u = nid;
          if (f.v === u || f.v === v) f.v = nid;
        }
        delete h.verts[u];
        delete h.verts[v];
        let hasLoop = false;
        for (const f of Object.values(h.edges)) {
          if (f.u === nid && f.v === nid && f.via.length < 2) {
            hasLoop = true;
            const q = f.via[0] || G.add(p, [0.1, 0]);
            const dir = G.sub(q, p);
            const n = G.mul(G.leftNormal(dir), 0.3 * loopSide);
            f.via = [G.add(G.lerp(p, q, 0.6), n), q, G.sub(G.lerp(p, q, 0.6), n)];
          }
        }
        const rot = M.rotationAt(h, nid).map(endKey);
        if (!localProblems(h, [nid]).length && cyclicEqual(rot, expected)) {
          const keep = { nextV: h.nextV };
          replaceGraph(g, h);
          g.nextV = keep.nextV;
          return { vertex: nid, verts: [nid], message: '(M3) contracted the edge ' + u + '–' + v + ' into ' + nid };
        }
        if (!hasLoop) break;
      }
    }
    throw new Error(
      'contracting this edge would make edges cross in the current drawing; move ' + u + ' and ' + v +
        ' closer together (Shift+drag) or use Edit > Tidy layout, then try again'
    );
  }

  /**
   * Plan an uncontraction of vertex vid: the edges pointing towards angle
   * `dir` go to the new vertex. Returns {inB: [bool per rotation entry], rot} or null.
   */
  function m3SplitPlan(g, vid, dir) {
    const v = g.verts[vid];
    if (!v || v.kind === 'boundary') return null;
    const r = M.rotationAt(g, vid);
    const d = r.length;
    if (d < 2) return null;
    const diff = r.map((x) => Math.abs(G.normAngle(x.ang - dir)));
    const inB = diff.map((x) => x < Math.PI / 2);
    let count = inB.filter(Boolean).length;
    if (count === 0) {
      let best = 0;
      diff.forEach((x, k) => {
        if (x < diff[best]) best = k;
      });
      inB[best] = true;
      count = 1;
    }
    while (count >= d) {
      let worst = -1;
      diff.forEach((x, k) => {
        if (inB[k] && (worst < 0 || x > diff[worst])) worst = k;
      });
      inB[worst] = false;
      count--;
    }
    return { inB, rot: r };
  }

  /** Uncontract vid according to a plan from m3SplitPlan. Returns {verts: [vid, new], edge}. */
  function m3Split(g, vid, plan, opts) {
    opts = opts || {};
    const { inB, rot } = plan;
    const d = rot.length;
    const kind = g.verts[vid].kind;
    // cyclic intervals: A_1..A_p start right after the last B; B_1..B_q right after the last A
    let startA = -1;
    let startB = -1;
    for (let k = 0; k < d; k++) {
      const prev = (k - 1 + d) % d;
      if (!inB[k] && inB[prev]) startA = k;
      if (inB[k] && !inB[prev]) startB = k;
    }
    const A = [];
    const B = [];
    for (let t = 0; t < d; t++) {
      const x = rot[(startA + t) % d];
      if (!inB[(startA + t) % d]) A.push(x);
    }
    for (let t = 0; t < d; t++) {
      const x = rot[(startB + t) % d];
      if (inB[(startB + t) % d]) B.push(x);
    }
    const z = M.vpos(g, vid);
    const dirOf = (x) => {
      const pts = M.endPoints(g, x.eid, x.end);
      return G.unit(G.sub(pts[1], pts[0]));
    };
    let mb = [0, 0];
    let ma = [0, 0];
    for (const x of B) mb = G.add(mb, dirOf(x));
    for (const x of A) ma = G.add(ma, dirOf(x));
    let w = G.unit(G.sub(G.unit(mb), G.unit(ma)));
    if (G.len(w) < 1e-9) w = G.unit(mb);
    if (G.len(w) < 1e-9) w = [1, 0];
    let minLen = Infinity;
    for (const x of rot) {
      const pts = M.endPoints(g, x.eid, x.end);
      minLen = Math.min(minLen, G.dist(pts[0], pts[1]));
    }
    for (const frac of opts.fracs || [0.4, 0.3, 0.2, 0.13, 0.08]) {
      const h = clone(g);
      const nid = M.freshId(h, 'v');
      const p2 = G.add(z, G.mul(w, frac * minLen));
      h.verts[nid] = { id: nid, kind, x: p2[0], y: p2[1] };
      for (const x of B) {
        const f = h.edges[x.eid];
        if (x.end === 0) f.u = nid;
        else f.v = nid;
      }
      const ne = M.freshId(h, 'e');
      h.edges[ne] = { id: ne, u: vid, v: nid, via: [] };
      const exp1 = A.map(endKey).concat([ne + ':0']);
      const exp2 = B.map(endKey).concat([ne + ':1']);
      const r1 = M.rotationAt(h, vid).map(endKey);
      const r2 = M.rotationAt(h, nid).map(endKey);
      if (!localProblems(h, [vid, nid]).length && cyclicEqual(r1, exp1) && cyclicEqual(r2, exp2)) {
        if (opts.dryRun) return { verts: [vid, nid], edge: ne, point: p2, graph: h };
        replaceGraph(g, h);
        return { verts: [vid, nid], edge: ne, point: p2, message: '(M3) uncontracted ' + vid + ' into ' + vid + ' and ' + nid };
      }
    }
    throw new Error('there is no room to uncontract this vertex here; move its neighbours away or tidy the layout');
  }

  // ---------------------------------------------------------------------------
  // Hover: what would a click do in move mode?
  // ---------------------------------------------------------------------------

  function nearestVertex(g, p, tol, filter) {
    let best = null;
    for (const vid in g.verts) {
      if (filter && !filter(vid)) continue;
      const d = G.dist(p, M.vpos(g, vid));
      if (d <= tol && (!best || d < best.d)) best = { vid, d };
    }
    return best;
  }

  function nearestEdge(g, p, tol, filter) {
    let best = null;
    for (const eid in g.edges) {
      if (filter && !filter(eid)) continue;
      const pr = G.projectOnPolyline(p, M.edgePoints(g, eid));
      if (pr.dist <= tol && (!best || pr.dist < best.d)) best = { eid, d: pr.dist, point: pr.point };
    }
    return best;
  }

  /**
   * The move a click at disk point p would make in the given mode ('M1',
   * 'M2', 'M3'). Returns null (nothing nearby) or
   *   {kind, ok, reason?, verts: [...], edges: [...], ghost?: {...}, apply(g) -> result}
   */
  function hover(g, A, mode, p, tol) {
    if (mode === 'M1') {
      if (!A || !A.drawable) return null;
      const ctx = PGS.strandgeom.context(g, A);
      for (const sq of squares(A)) {
        if (G.pointInPolygon(p, PGS.strandgeom.facePolygon(ctx, sq.face))) {
          return { kind: 'M1', ok: sq.ok, reason: sq.reason, verts: sq.verts, edges: sq.edges, apply: (h) => applyM1(h, sq) };
        }
      }
      return null;
    }
    if (mode === 'M2') {
      const nv = nearestVertex(g, p, tol, (vid) => M.isInternal(g, vid) && M.degree(g, vid) === 2);
      if (nv) {
        const reason = m2RemoveCheck(g, nv.vid);
        return { kind: 'M2remove', ok: !reason, reason, verts: [nv.vid], edges: M.incidentEdges(g, nv.vid), apply: (h) => m2Remove(h, nv.vid) };
      }
      const anyV = nearestVertex(g, p, tol);
      if (anyV && M.isInternal(g, anyV.vid)) {
        return { kind: 'M2remove', ok: false, reason: m2RemoveCheck(g, anyV.vid), verts: [anyV.vid], edges: [] };
      }
      const ne = nearestEdge(g, p, tol);
      if (ne) {
        const at = m2InsertPoint(g, ne.eid, p);
        const e = g.edges[ne.eid];
        return {
          kind: 'M2insert', ok: true, verts: [e.u, e.v], edges: [ne.eid], ghost: { point: at.point },
          apply: (h, colour) => m2Insert(h, ne.eid, p, colour),
        };
      }
      return null;
    }
    if (mode === 'M3') {
      const nv = nearestVertex(g, p, tol * 0.9);
      if (nv && M.isInternal(g, nv.vid)) {
        const vp = M.vpos(g, nv.vid);
        const off = G.sub(p, vp);
        const dir = G.len(off) < 1e-9 ? 0 : G.angleOf(off);
        const plan = m3SplitPlan(g, nv.vid, dir);
        if (!plan) {
          return { kind: 'M3split', ok: false, reason: 'uncontracting needs a vertex of degree at least 2 (FWZ Def 7.1.5, d1, d2 > 0)', verts: [nv.vid], edges: [] };
        }
        let preview = null;
        let reason = null;
        try {
          preview = m3Split(g, nv.vid, plan, { dryRun: true });
        } catch (err) {
          reason = err.message;
        }
        const moved = plan.rot.filter((x, k) => plan.inB[k]).map((x) => x.eid);
        return {
          kind: 'M3split', ok: !!preview, reason, verts: [nv.vid], edges: moved,
          ghost: preview ? { point: preview.point, from: M.vpos(g, nv.vid) } : null,
          apply: (h) => m3Split(h, nv.vid, plan),
        };
      }
      const ne = nearestEdge(g, p, tol);
      if (ne) {
        const reason = m3ContractCheck(g, ne.eid);
        const e = g.edges[ne.eid];
        return { kind: 'M3contract', ok: !reason, reason, verts: [e.u, e.v], edges: [ne.eid], apply: (h) => m3Contract(h, ne.eid) };
      }
      return null;
    }
    return null;
  }

  PGS.moves = {
    squares, applyM1, m2RemoveCheck, m2Remove, m2Insert, m2InsertPoint, m3ContractCheck, m3Contract, m3SplitPlan, m3Split,
    hover, nearestVertex, nearestEdge, cyclicEqual,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
