/*
 * The geometric plabic graph model (what the editor draws and saves).
 *
 * A graph lives in the closed unit disk (y up). Boundary vertices sit on the
 * unit circle and are labelled 1, 2, ..., b clockwise (FWZ Def 7.1.1),
 * starting from the vertex stored in graph.label1. Internal vertices are
 * white or black. Edges are polylines: straight unless they carry "via"
 * points (used for multiple edges, loops and bent edges).
 *
 * The cyclic order of edges around each vertex (the planar embedding) is read
 * off the drawing: what you see is exactly the graph that is analysed.
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});
  const G = PGS.geom;

  const KINDS = ['boundary', 'white', 'black'];

  function newGraph(opts) {
    opts = opts || {};
    return {
      title: opts.title || 'untitled_graph',
      x: opts.x || 0, // world position of the disk centre (used by the app only)
      y: opts.y || 0,
      r: opts.r || 160, // world radius (used by the app only)
      verts: {},
      edges: {},
      label1: null,
      nextV: 1,
      nextE: 1,
      show: defaultShow(),
    };
  }

  function defaultShow() {
    return {
      graph: true, // the whole graph is visible on the canvas
      collapsed: false, // minimised to its title
      edges: true,
      strands: true,
      strandOff: {}, // label -> true if that strand is hidden
      labels: true,
      faceLabels: false,
      regions: false,
      regionOn: {}, // label -> true if "left of strand label" is shown
      open: { graph: true, strands: false, regions: false }, // which sublists are expanded in the panel
    };
  }

  function vpos(g, vid) {
    const v = g.verts[vid];
    if (v.kind === 'boundary') return [Math.cos(v.a), Math.sin(v.a)];
    return [v.x, v.y];
  }

  function isInternal(g, vid) {
    return g.verts[vid] && g.verts[vid].kind !== 'boundary';
  }

  /** Fresh id with the given prefix, not used by any vertex or edge. */
  function freshId(g, prefix) {
    const key = prefix === 'e' ? 'nextE' : prefix === 'v' ? 'nextV' : 'nextB';
    if (!g[key]) g[key] = 1;
    let id;
    do {
      id = prefix + g[key]++;
    } while (g.verts[id] || g.edges[id]);
    return id;
  }

  function addBoundary(g, angle) {
    const id = freshId(g, 'B'); // internal id; boundary vertices are shown by their labels
    g.verts[id] = { id, kind: 'boundary', a: G.normAngle(angle) };
    if (!g.label1) g.label1 = id;
    return id;
  }

  /** Internal (white or black) vertex. Its id (v1, v2, ...) is shown in reports and kept in files. */
  function addInternal(g, x, y, colour, id) {
    if (!id || g.verts[id]) id = freshId(g, 'v');
    g.verts[id] = { id, kind: colour === 'white' ? 'white' : 'black', x, y };
    return id;
  }

  function addEdge(g, u, v, via) {
    const id = freshId(g, 'e');
    g.edges[id] = { id, u, v, via: via ? via.map((p) => [p[0], p[1]]) : [] };
    return id;
  }

  /** Human-readable name of a vertex: "boundary vertex 3" or "v12 (white)". */
  function vertexName(g, vid, labels) {
    const v = g.verts[vid];
    if (!v) return vid;
    if (v.kind === 'boundary') return 'boundary vertex ' + (labels || labelMap(g))[vid];
    return vid + ' (' + v.kind + ')';
  }

  /** Short name used in edge descriptions: "3" for boundary vertex 3, "v12" otherwise. */
  function shortName(g, vid, labels) {
    const v = g.verts[vid];
    if (!v) return vid;
    if (v.kind === 'boundary') return 'b' + (labels || labelMap(g))[vid];
    return vid;
  }

  function edgeName(g, eid, labels) {
    const e = g.edges[eid];
    if (!e) return eid;
    labels = labels || labelMap(g);
    let s = 'edge ' + shortName(g, e.u, labels) + '–' + shortName(g, e.v, labels);
    const parallel = Object.values(g.edges).filter((f) => (f.u === e.u && f.v === e.v) || (f.u === e.v && f.v === e.u)).length;
    if (parallel > 1) s += ' (one of ' + parallel + ' parallel edges)';
    return s;
  }

  function incidentEdges(g, vid) {
    const out = [];
    for (const id in g.edges) {
      const e = g.edges[id];
      if (e.u === vid) out.push(id);
      if (e.v === vid) out.push(id); // a loop appears twice
    }
    return out;
  }

  function degree(g, vid) {
    return incidentEdges(g, vid).length;
  }

  function removeEdge(g, eid) {
    delete g.edges[eid];
  }

  function removeVertex(g, vid) {
    for (const eid of incidentEdges(g, vid)) delete g.edges[eid];
    const wasBoundary = g.verts[vid] && g.verts[vid].kind === 'boundary';
    if (wasBoundary && g.label1 === vid) {
      // label 1 moves to the next boundary vertex clockwise
      const order = boundaryOrder(g);
      const next = order.length > 1 ? order[1] : null;
      g.label1 = next;
    }
    delete g.verts[vid];
  }

  /** Boundary vertex ids in label order 1..b (clockwise from label1). */
  function boundaryOrder(g) {
    const bs = Object.values(g.verts).filter((v) => v.kind === 'boundary');
    if (!bs.length) return [];
    let start = g.verts[g.label1];
    if (!start || start.kind !== 'boundary') start = bs[0];
    const a0 = start.a;
    bs.sort((p, q) => G.cwDelta(a0, p.a) - G.cwDelta(a0, q.a));
    return bs.map((v) => v.id);
  }

  function labelMap(g) {
    const m = {};
    boundaryOrder(g).forEach((id, i) => (m[id] = i + 1));
    return m;
  }

  /** Polyline of an edge, starting at endpoint `from` (default: e.u). */
  function edgePoints(g, eid, from) {
    const e = g.edges[eid];
    const pts = [vpos(g, e.u)].concat(e.via.map((p) => [p[0], p[1]]), [vpos(g, e.v)]);
    if (from !== undefined && from !== e.u) pts.reverse();
    return pts;
  }

  /** Polyline for one end of an edge (end 0 = from u, end 1 = from v). */
  function endPoints(g, eid, end) {
    const pts = edgePoints(g, eid);
    if (end === 1) pts.reverse();
    return pts;
  }

  /**
   * Edge-ends around a vertex in clockwise order, read from the drawing.
   * Returns [{eid, end, ang}] where `end` is 0 if the vertex is e.u at this end.
   */
  function rotationAt(g, vid) {
    const ends = [];
    for (const id in g.edges) {
      const e = g.edges[id];
      if (e.u === vid) ends.push({ eid: id, end: 0 });
      if (e.v === vid) ends.push({ eid: id, end: 1 });
    }
    for (const x of ends) {
      const pts = endPoints(g, x.eid, x.end);
      x.ang = G.angleOf(G.sub(pts[1], pts[0]));
    }
    // clockwise = decreasing angle
    ends.sort((p, q) => q.ang - p.ang);
    return ends;
  }

  /**
   * Geometric validity problems. Returns a list of {type, message, verts?, edges?}.
   * opts.clearance: minimum distance between non-incident pieces (default ~0).
   */
  function problems(g, opts) {
    opts = opts || {};
    const tol = opts.clearance || 1e-9;
    const out = [];
    const verts = Object.values(g.verts);
    const bverts = verts.filter((v) => v.kind === 'boundary');
    if (!bverts.length) out.push({ type: 'noBoundary', message: 'the graph has no boundary vertices yet' });

    const labels = labelMap(g);
    for (const v of bverts) {
      const d = degree(g, v.id);
      if (d !== 1) {
        out.push({
          type: 'boundaryDegree', verts: [v.id],
          message: 'boundary vertex ' + labels[v.id] + ' has ' + (d === 0 ? 'no edge' : d + ' edges') +
            ' (each boundary vertex needs exactly one edge, FWZ Def 7.1.1)',
        });
      }
    }
    for (const v of verts) {
      if (v.kind === 'boundary') continue;
      if (Math.hypot(v.x, v.y) > 1 - 1e-6) out.push({ type: 'outside', verts: [v.id], message: 'a vertex lies outside the disk' });
    }
    for (const id in g.edges) {
      const e = g.edges[id];
      for (const p of e.via) if (Math.hypot(p[0], p[1]) > 1 - 1e-6) { out.push({ type: 'outside', edges: [id], message: 'an edge leaves the disk' }); break; }
      if (e.u === e.v && e.via.length < 2) out.push({ type: 'badLoop', edges: [id], message: 'a loop edge needs at least two bend points' });
      if (e.u === e.v && g.verts[e.u].kind === 'boundary') out.push({ type: 'badLoop', edges: [id], message: 'a loop at a boundary vertex is not allowed' });
    }
    // coincident vertices
    for (let i = 0; i < verts.length; i++) {
      for (let j = i + 1; j < verts.length; j++) {
        if (G.dist(vpos(g, verts[i].id), vpos(g, verts[j].id)) < 1e-6) {
          out.push({ type: 'coincident', verts: [verts[i].id, verts[j].id], message: 'two vertices are on top of each other' });
        }
      }
    }
    // crossings
    for (const c of findCrossings(g, tol)) out.push(c);

    // every internal vertex must be joined to the boundary (FWZ Def 7.1.1)
    const adj = {};
    for (const v of verts) adj[v.id] = [];
    for (const id in g.edges) {
      const e = g.edges[id];
      adj[e.u].push(e.v);
      adj[e.v].push(e.u);
    }
    const seen = new Set(bverts.map((v) => v.id));
    const stack = bverts.map((v) => v.id);
    while (stack.length) {
      const x = stack.pop();
      for (const y of adj[x]) if (!seen.has(y)) { seen.add(y); stack.push(y); }
    }
    const cut = verts.filter((v) => !seen.has(v.id)).map((v) => v.id);
    if (cut.length) {
      out.push({
        type: 'disconnected', verts: cut,
        message: cut.length + ' internal vertex' + (cut.length > 1 ? 'es are' : ' is') +
          ' not joined to the boundary (FWZ Def 7.1.1 requires a path to a boundary vertex)',
      });
    }
    return out;
  }

  /** All segments of all edges, with metadata. */
  function segments(g) {
    const segs = [];
    for (const id in g.edges) {
      const e = g.edges[id];
      const pts = edgePoints(g, id);
      for (let k = 0; k + 1 < pts.length; k++) {
        segs.push({
          eid: id, k, n: pts.length - 1, p: pts[k], q: pts[k + 1],
          pv: k === 0 ? e.u : null, qv: k === pts.length - 2 ? e.v : null,
        });
      }
    }
    return segs;
  }

  function sharedVertex(s, t) {
    const a = [s.pv, s.qv].filter(Boolean);
    const b = [t.pv, t.qv].filter(Boolean);
    for (const x of a) if (b.includes(x)) return x;
    return null;
  }

  /** Pairs of edges whose drawings meet somewhere other than a shared endpoint. */
  function findCrossings(g, tol) {
    tol = tol || 1e-9;
    const segs = segments(g);
    const out = [];
    const seenPair = new Set();
    const report = (a, b, msg) => {
      const key = a < b ? a + '|' + b : b + '|' + a;
      if (seenPair.has(key)) return;
      seenPair.add(key);
      out.push({ type: 'crossing', edges: a === b ? [a] : [a, b], message: msg });
    };
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      for (let j = i + 1; j < segs.length; j++) {
        const t = segs[j];
        if (s.eid === t.eid && Math.abs(s.k - t.k) === 1) {
          // consecutive pieces of one edge: they share a bend point; must not fold back
          const [a, b] = s.k < t.k ? [s, t] : [t, s];
          const d1 = G.unit(G.sub(a.p, a.q));
          const d2 = G.unit(G.sub(b.q, b.p));
          if (G.dot(d1, d2) > 1 - 1e-9) report(s.eid, t.eid, 'an edge folds back on itself');
          continue;
        }
        const shared = sharedVertex(s, t);
        if (shared) {
          const sp = s.pv === shared ? s.p : s.q;
          const so = s.pv === shared ? s.q : s.p;
          const tp = t.pv === shared ? t.p : t.q;
          const to = t.pv === shared ? t.q : t.p;
          // loops: both ends of one segment at the same vertex are handled by badLoop
          const d1 = G.unit(G.sub(so, sp));
          const d2 = G.unit(G.sub(to, tp));
          if (G.dot(d1, d2) > 1 - 1e-9) report(s.eid, t.eid, 'two edges overlap');
          else if (G.pointSegDist(so, t.p, t.q) < tol || G.pointSegDist(to, s.p, s.q) < tol) report(s.eid, t.eid, 'two edges touch');
          continue;
        }
        if (G.segmentsMeet(s.p, s.q, t.p, t.q, tol)) report(s.eid, t.eid, 'two edges cross');
      }
    }
    // vertices lying on edges they do not belong to
    for (const vid in g.verts) {
      const p = vpos(g, vid);
      for (const s of segs) {
        if (s.pv === vid || s.qv === vid) continue;
        if (G.pointSegDist(p, s.p, s.q) < tol) {
          out.push({ type: 'crossing', edges: [s.eid], verts: [vid], message: 'a vertex lies on an edge' });
        }
      }
    }
    return out;
  }

  /**
   * The combinatorial plabic graph ("spec") read off the drawing:
   *   { b, boundary: [vid in label order], verts: {vid: {kind}}, edges: {eid: {u, v}},
   *     rot: {vid: [[eid, end], ...] clockwise} }
   */
  function toSpec(g) {
    const boundary = boundaryOrder(g);
    const spec = { b: boundary.length, boundary, verts: {}, edges: {}, rot: {} };
    for (const vid in g.verts) spec.verts[vid] = { kind: g.verts[vid].kind };
    for (const eid in g.edges) spec.edges[eid] = { u: g.edges[eid].u, v: g.edges[eid].v };
    for (const vid in g.verts) spec.rot[vid] = rotationAt(g, vid).map((x) => [x.eid, x.end]);
    return spec;
  }

  // ---------------------------------------------------------------------------
  // File format (see docs/FILE_FORMAT.md)
  // ---------------------------------------------------------------------------

  const FORMAT = 'plabic-graph-studio';
  const VERSION = 1;
  const r6 = (x) => Math.round(x * 1e6) / 1e6;

  /** A graph as a plain object for a file. Boundary vertices are written b1..bn by label; internal vertices keep their ids. */
  function graphToData(g, opts) {
    opts = opts || {};
    const order = boundaryOrder(g);
    const rename = {};
    const used = new Set();
    order.forEach((id, i) => { rename[id] = 'b' + (i + 1); used.add(rename[id]); });
    const internal = Object.values(g.verts).filter((v) => v.kind !== 'boundary');
    let k = 0;
    for (const v of internal) {
      let name = v.id;
      if (used.has(name) || /^b\d+$/.test(name)) {
        do { name = 'v' + ++k; } while (g.verts[name] || used.has(name));
      }
      rename[v.id] = name;
      used.add(name);
    }
    const data = {
      title: g.title,
      boundary: order.map((id) => ({ id: rename[id], angle: r6((g.verts[id].a * 180) / Math.PI) })),
      vertices: internal.map((v) => ({ id: rename[v.id], colour: v.kind, x: r6(v.x), y: r6(v.y) })),
      edges: Object.values(g.edges).map((e) => {
        const a = [rename[e.u], rename[e.v]];
        if (e.via.length) a.push(e.via.map((p) => [r6(p[0]), r6(p[1])]));
        return a;
      }),
    };
    if (opts.withView !== false) {
      data.canvas = { x: r6(g.x), y: r6(g.y), r: r6(g.r) };
      data.show = PGS.util.deepClone(g.show);
    }
    return data;
  }

  function workspaceToData(graphs, view) {
    const out = { format: FORMAT, version: VERSION, graphs: graphs.map((g) => graphToData(g)) };
    if (view) out.view = view;
    return out;
  }

  function parseColour(v) {
    const c = String(v.colour || v.color || v.kind || '').toLowerCase();
    if (c === 'white' || c === 'w') return 'white';
    if (c === 'black' || c === 'b' || c === 'k') return 'black';
    throw new Error('vertex ' + v.id + ': colour must be "white" or "black"');
  }

  /**
   * Build a graph from file data. Accepts the full format (coordinates) or the
   * coordinate-free form where each internal vertex lists its neighbours in
   * clockwise order ("around"); then a layout is computed (js/core/layout.js).
   */
  function dataToGraph(d) {
    if (!d || typeof d !== 'object') throw new Error('graph data must be an object');
    const g = newGraph({ title: d.title || 'untitled_graph' });
    if (d.canvas) {
      g.x = +d.canvas.x || 0; g.y = +d.canvas.y || 0; g.r = +d.canvas.r || 160;
    }
    if (d.show) Object.assign(g.show, PGS.util.deepClone(d.show));

    // boundary
    let bdata = d.boundary;
    if (typeof bdata === 'number') {
      const n = bdata;
      bdata = [];
      for (let i = 1; i <= n; i++) bdata.push({ id: 'b' + i });
    }
    if (!Array.isArray(bdata)) throw new Error('"boundary" must be a list (or a number of boundary vertices)');
    const n = bdata.length;
    const idmap = {};
    bdata.forEach((bv, i) => {
      const bid = typeof bv === 'string' ? bv : bv.id || 'b' + (i + 1);
      let ang;
      if (bv && typeof bv === 'object' && bv.angle !== undefined) ang = (+bv.angle * Math.PI) / 180;
      else ang = Math.PI / 2 - (2 * Math.PI * (i + 0.5)) / n; // default: evenly spaced, clockwise, 1 top-right
      const id = addBoundary(g, ang);
      if (i === 0) g.label1 = id;
      if (idmap[bid]) throw new Error('duplicate vertex id ' + bid);
      idmap[bid] = id;
    });
    // check labels increase clockwise
    const order = boundaryOrder(g);
    for (let i = 0; i < n; i++) {
      if (order[i] !== idmap[typeof bdata[i] === 'string' ? bdata[i] : bdata[i].id || 'b' + (i + 1)]) {
        throw new Error('boundary vertices must be listed in clockwise order (label 1, 2, ...); check the angles');
      }
    }

    const vdata = d.vertices || [];
    const needLayout = vdata.some((v) => v.x === undefined || v.y === undefined);
    for (const v of vdata) {
      if (!v.id) throw new Error('every vertex needs an "id"');
      if (idmap[v.id]) throw new Error('duplicate vertex id ' + v.id);
      const colour = parseColour(v);
      idmap[v.id] = addInternal(g, needLayout ? 0 : +v.x, needLayout ? 0 : +v.y, colour, String(v.id));
    }

    const look = (x) => {
      const id = idmap[x];
      if (!id) throw new Error('edge refers to unknown vertex "' + x + '"');
      return id;
    };

    if (!needLayout) {
      for (const e of d.edges || []) {
        let u, v, via;
        if (Array.isArray(e)) { u = e[0]; v = e[1]; via = e[2]; }
        else { u = e.u || e.from; v = e.v || e.to; via = e.via; }
        addEdge(g, look(u), look(v), (via || []).map((p) => [+p[0], +p[1]]));
      }
      return g;
    }

    // coordinate-free form: rotation system given by "around" lists
    const rot = {};
    for (const v of vdata) {
      if (!Array.isArray(v.around)) throw new Error('vertex ' + v.id + ' has no coordinates, so it needs an "around" list (neighbours clockwise)');
      rot[idmap[v.id]] = v.around.map(look);
    }
    const extra = (d.edges || []).map((e) => (Array.isArray(e) ? [look(e[0]), look(e[1])] : [look(e.u || e.from), look(e.v || e.to)]));
    PGS.layout.applyRotationLayout(g, rot, extra);
    return g;
  }

  /**
   * JSON text for a file: readable, with each vertex, edge and boundary
   * entry on one line (anything whose JSON fits in 90 characters stays flat).
   */
  function stringifyFile(obj) {
    return pretty(obj, '') + '\n';
  }

  function pretty(x, ind) {
    const flat = JSON.stringify(x);
    if (flat === undefined) return 'null';
    if (typeof x !== 'object' || x === null || flat.length <= 90) return flat;
    const ind2 = ind + '  ';
    if (Array.isArray(x)) return '[\n' + x.map((v) => ind2 + pretty(v, ind2)).join(',\n') + '\n' + ind + ']';
    const keys = Object.keys(x).filter((k) => x[k] !== undefined);
    return '{\n' + keys.map((k) => ind2 + JSON.stringify(k) + ': ' + pretty(x[k], ind2)).join(',\n') + '\n' + ind + '}';
  }

  /** Parse a file (string or object) into a list of graphs. */
  function parseFile(text) {
    const d = typeof text === 'string' ? JSON.parse(text) : text;
    if (Array.isArray(d.graphs)) {
      if (d.format && d.format !== FORMAT) throw new Error('not a Plabic Graph Studio file (format "' + d.format + '")');
      return { graphs: d.graphs.map(dataToGraph), view: d.view || null };
    }
    if (d.boundary !== undefined) return { graphs: [dataToGraph(d)], view: null };
    throw new Error('no "graphs" list found in the file');
  }

  PGS.model = {
    KINDS, FORMAT, VERSION, newGraph, defaultShow, vpos, isInternal, freshId, addBoundary, addInternal, addEdge, vertexName,
    shortName, edgeName, incidentEdges, degree,
    removeEdge, removeVertex, boundaryOrder, labelMap, edgePoints, endPoints, rotationAt, problems, segments,
    findCrossings, toSpec, graphToData, workspaceToData, dataToGraph, parseFile, stringifyFile,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
