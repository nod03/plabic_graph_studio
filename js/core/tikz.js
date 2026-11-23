/*
 * TikZ export. The picture shows what the canvas shows: it follows the
 * graph's visibility settings (edges, strands, boundary labels, face labels,
 * regions). The disk has radius 1 in TikZ units; `scale` sets centimetres.
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});
  const M = PGS.model;
  const SG = PGS.strandgeom;
  const U = PGS.util;

  const num = (x) => {
    const s = (Math.round(x * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
    return s === '-0' ? '0' : s;
  };
  const pt = (p) => '(' + num(p[0]) + ',' + num(p[1]) + ')';

  function pathOf(pts, closed) {
    const parts = pts.map(pt);
    let s = '';
    for (let k = 0; k < parts.length; k++) {
      s += (k ? ' -- ' : '') + parts[k];
      if (k && k % 6 === 0 && k + 1 < parts.length) s += '\n      ';
    }
    return s + (closed ? ' -- cycle' : '');
  }

  function ringsPath(rings) {
    return rings.map((r) => pathOf(SG.simplify(r, 0.0015), true)).join('\n    ');
  }

  function colourName(i) {
    return 'pgsS' + i;
  }

  function hexToRGB(hex) {
    const h = hex.replace('#', '');
    return [0, 2, 4].map((k) => parseInt(h.substr(k, 2), 16)).join(',');
  }

  /**
   * TikZ code for a graph. opts: {scale (cm per disk radius, default 3), show (visibility, default g.show),
   * analysis (optional precomputed analysis)}.
   */
  function exportGraph(g, opts) {
    opts = opts || {};
    const show = opts.show || g.show || M.defaultShow();
    const scale = opts.scale || 3;
    const A = opts.analysis || PGS.analysis.analyse(g);
    const out = [];
    const labels = M.labelMap(g);
    const order = M.boundaryOrder(g);
    const b = order.length;
    const ctx = A.drawable ? SG.context(g, A) : null;

    const strandOn = (i) => show.strands && !(show.strandOff && show.strandOff[i]);
    const regionLabels = [];
    if (show.regions && show.regionOn) for (let i = 1; i <= b; i++) if (show.regionOn[i]) regionLabels.push(i);

    out.push('% ' + g.title + ' (made with Plabic Graph Studio)');
    out.push('% needs \\usepackage{tikz} and \\usetikzlibrary{decorations.markings, patterns.meta} in the preamble');
    out.push('\\begin{tikzpicture}[scale=' + num(scale) + ', line cap=round, line join=round,');
    out.push('  pgsedge/.style={line width=0.9pt},');
    out.push('  pgsstrand/.style={line width=0.7pt},');
    out.push('  pgsclosed/.style={line width=0.7pt, dashed, postaction={decorate},');
    out.push('    decoration={markings, mark=at position 0.5 with {\\arrow{stealth}}}},');
    out.push('  pgsvertex/.style={circle, draw=black, line width=0.6pt, inner sep=0pt, minimum size=4.2pt},');
    out.push('  pgsboundary/.style={circle, fill=black, inner sep=0pt, minimum size=2.6pt}]');
    const used = new Set();
    for (let i = 1; i <= b; i++) if ((ctx && strandOn(i)) || regionLabels.includes(i)) used.add(i);
    for (const i of used) out.push('\\definecolor{' + colourName(i) + '}{RGB}{' + hexToRGB(U.strandColour(i)) + '}');

    // regions (bottom layer)
    if (ctx && regionLabels.length) {
      const plan = SG.regionPlan(ctx, regionLabels, show.edges);
      out.push('% regions to the left of strands ' + regionLabels.join(', '));
      const w = 0.55; // stripe width in mm
      const fillCmds = (set, path) => {
        if (set.length === 1) return ['\\fill[' + colourName(set[0]) + '!28] ' + path + ';'];
        const k = set.length;
        return set.map(
          (c, t) =>
            '\\fill[pattern={Lines[angle=45, distance=' + num(k * w) + 'mm, line width=' + num(w) + 'mm, xshift=' +
            num(t * w * Math.SQRT2) + 'mm]}, pattern color=' + colourName(c) + '] ' + path + ';'
        );
      };
      if (plan.mode === 'faces') {
        for (const item of plan.items) {
          const path = pathOf(SG.simplify(item.poly, 0.0015), true);
          out.push(...fillCmds(item.set, path));
        }
      } else {
        for (const item of plan.items) {
          out.push('\\begin{scope} % left of ' + item.set.join(', ') + (item.outside.length ? '; right of ' + item.outside.join(', ') : ''));
          let depth = 0;
          for (const i of item.inside) {
            out.push('  \\begin{scope}[even odd rule]\\clip ' + ringsPath(plan.regions[i]) + ';');
            depth++;
          }
          for (const i of item.outside) {
            out.push('  \\begin{scope}[even odd rule]\\clip (0,0) circle (1)\n    ' + ringsPath(plan.regions[i]) + ';');
            depth++;
          }
          out.push(...fillCmds(item.set, '(0,0) circle (1)').map((s) => '  ' + s));
          for (let k = 0; k < depth; k++) out.push('  \\end{scope}');
          out.push('\\end{scope}');
        }
      }
    }

    out.push('\\draw[gray, line width=0.6pt] (0,0) circle (1);');

    if (show.edges) {
      out.push('% edges');
      for (const eid in g.edges) out.push('\\draw[pgsedge] ' + pathOf(M.edgePoints(g, eid)) + ';');
    }

    if (ctx && show.strands) {
      out.push('% strands (strand i ends at boundary vertex i)');
      for (const T of A.trips) {
        if (T.kind === 'oneway' && !strandOn(T.to)) continue;
        const raw = SG.strandPoints(ctx, T);
        if (T.kind !== 'oneway') {
          out.push('\\draw[pgsclosed, gray] ' + pathOf(SG.simplify(raw, 0.0012), true) + '; % closed strand');
          continue;
        }
        // arrowhead at the end, where the strand reaches boundary vertex T.to, as on the canvas;
        // 2 mm long and 1.7 mm wide whatever the scale, its tip at the edge of the boundary dot
        const cm = 1 / scale;
        const end = SG.arrowAtEnd(raw, 0.046 * cm, 0.2 * cm);
        const col = colourName(T.to);
        out.push('\\draw[pgsstrand, ' + col + '] ' + pathOf(SG.simplify(end ? end.trimmed : raw, 0.0012)) + '; % strand ' + T.to);
        if (end) out.push('\\fill[' + col + '] ' + pathOf(SG.arrowHead(end.tip, end.dir, 0.2 * cm, 0.085 * cm), true) + ';');
      }
    }

    if (show.edges) {
      out.push('% vertices');
      for (const vid in g.verts) {
        const v = g.verts[vid];
        if (v.kind === 'boundary') continue;
        out.push('\\node[pgsvertex, fill=' + (v.kind === 'white' ? 'white' : 'black') + '] at ' + pt(M.vpos(g, vid)) + ' {};');
      }
    }
    for (const vid of order) out.push('\\node[pgsboundary] at ' + pt(M.vpos(g, vid)) + ' {};');
    if (show.labels) {
      out.push('% boundary labels');
      for (const vid of order) {
        const a = g.verts[vid].a;
        out.push('\\node at ' + pt([1.13 * Math.cos(a), 1.13 * Math.sin(a)]) + ' {$' + labels[vid] + '$};');
      }
    }
    if (ctx && show.faceLabels && A.faceLabels) {
      out.push('% face labels (target labels: i is in the label when the face is to the left of strand i)');
      for (const f of A.C.innerFaces) {
        const lp = SG.faceLabelPoint(ctx, f);
        out.push('\\node[font=\\scriptsize] at ' + pt(lp.point) + ' {$' + U.formatSetLatex(A.faceLabels[f], b) + '$};');
      }
    }
    out.push('\\end{tikzpicture}');
    return out.join('\n');
  }

  PGS.tikz = { exportGraph };
})(typeof globalThis !== 'undefined' ? globalThis : this);
