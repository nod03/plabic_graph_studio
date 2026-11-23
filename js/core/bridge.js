/*
 * A reduced plabic graph with a given decorated permutation: the bridge
 * decomposition of FWZ Def 7.10.1 (bridge factorisation FWZ Def 7.9.13;
 * reduced with the right decorated trip permutation by FWZ Thm 7.10.3).
 *
 * FWZ draw the graph in a rectangle with vertical lines hanging from the
 * boundary vertices and horizontal bridges (white on the left line i, black
 * on the right line j, sigma_1 at the top). Here the same graph is drawn in
 * the disk: line h runs from boundary vertex h towards the centre, and the
 * bridge (i j) is an arc from line i clockwise to line j. Bridges that do not
 * interfere share a ring, so the drawing stays shallow. The lowest vertex of
 * each line is bivalent; by default these are removed with (M2).
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});
  const M = PGS.model;
  const P = PGS.perm;
  const TAU = 2 * Math.PI;

  function lineAngle(h, b) {
    return Math.PI / 2 - (TAU * (h - 0.5)) / b;
  }

  function polar(r, a) {
    return [r * Math.cos(a), r * Math.sin(a)];
  }

  /**
   * Build the bridge decomposition. opts: {title, keepBivalent, tidy}.
   * Returns {graph, pairs (the bridge factorisation, sigma_1 first), removed (bivalent vertices removed), tidied}.
   */
  function build(dp, opts) {
    opts = opts || {};
    P.validate(dp);
    const b = dp.b;
    const g = M.newGraph({ title: opts.title || 'graph' });
    const bid = [null];
    for (let h = 1; h <= b; h++) bid.push(M.addBoundary(g, lineAngle(h, b)));
    g.label1 = bid[1];

    const fact = P.bridgeFactorization(dp);
    const pairs = fact.pairs;

    // rings: a bridge goes below every earlier bridge whose span meets its own
    const level = [];
    pairs.forEach(([i, j], t) => {
      let l = 1;
      for (let s = 0; s < t; s++) {
        const [i2, j2] = pairs[s];
        if (i2 <= j && i <= j2) l = Math.max(l, level[s] + 1);
      }
      level.push(l);
    });
    const depth = level.length ? Math.max(...level) : 0;
    const rTop = 0.72;
    const rMin = depth > 6 ? 0.12 : 0.2;
    const radius = (l) => (depth <= 1 ? 0.45 : rTop - ((rTop - rMin) * (l - 1)) / (depth - 1));

    // lollipops at the fixed points of the decorated permutation
    for (let h = 1; h <= b; h++) {
      if (dp.p[h - 1] !== h) continue;
      const p = polar(0.8, lineAngle(h, b));
      const w = M.addInternal(g, p[0], p[1], dp.col[h - 1] === -1 ? 'white' : 'black');
      M.addEdge(g, bid[h], w);
    }

    const last = bid.slice();
    pairs.forEach(([i, j], t) => {
      const r = radius(level[t]);
      const ai = lineAngle(i, b);
      const aj = lineAngle(j, b);
      const pw = polar(r, ai);
      const pb = polar(r, aj);
      const W = M.addInternal(g, pw[0], pw[1], 'white');
      const B = M.addInternal(g, pb[0], pb[1], 'black');
      M.addEdge(g, last[i], W);
      M.addEdge(g, last[j], B);
      const sweep = ai - aj; // i < j, so line j is clockwise from line i
      const n = Math.max(2, Math.ceil(sweep / 0.12));
      const via = [];
      for (let k = 1; k < n; k++) via.push(polar(r, ai - (sweep * k) / n));
      M.addEdge(g, W, B, via);
      last[i] = W;
      last[j] = B;
    });

    const removed = [];
    if (!opts.keepBivalent) {
      for (let h = 1; h <= b; h++) {
        const v = last[h];
        if (v && M.isInternal(g, v) && M.degree(g, v) === 2) {
          PGS.moves.m2Remove(g, v);
          removed.push(v);
        }
      }
    }
    let tidied = false;
    if (opts.tidy) tidied = PGS.layout.tidy(g);
    return { graph: g, pairs, levels: level, removed, tidied };
  }

  PGS.bridge = { build, lineAngle };
})(typeof globalThis !== 'undefined' ? globalThis : this);
