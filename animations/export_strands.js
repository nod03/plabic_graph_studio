#!/usr/bin/env node
/*
 * Export one graph from a Plabic Graph Studio file, with its strands, as plain
 * JSON for the Manim script (strand_animation.py).
 *
 * It uses the app's own engine, so the strands are exactly the ones the app
 * draws (trips turn right at black vertices and left at white ones; strand i
 * is the trip that ENDS at boundary vertex i) and get the same colours.
 *
 *   node animations/export_strands.js FILE.json [GRAPH_TITLE] > strands.json
 *
 * Environment variables (optional):
 *   PGS_TIDY=1               apply the app's Edit > Tidy layout first
 *   PGS_STRAND_OFFSET=0.02   distance of the strands from the edges, in disk
 *                            units (the disk has radius 1). By default the
 *                            app's choice: 0.14 x the shortest edge, between
 *                            0.006 and 0.03.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const PGS = require(path.join(__dirname, '..', 'js', 'core', 'node.js'));
const M = PGS.model;
const SG = PGS.strandgeom;

const [file, title] = process.argv.slice(2);
if (!file) {
  console.error('usage: node animations/export_strands.js FILE.json [GRAPH_TITLE]');
  process.exit(1);
}
const graphs = M.parseFile(fs.readFileSync(file, 'utf8')).graphs;
const g = title ? graphs.find((h) => h.title === title) : graphs[0];
if (!g) {
  console.error('no graph called ' + title + '; graphs in the file: ' + graphs.map((h) => h.title).join(', '));
  process.exit(1);
}
if (process.env.PGS_TIDY && process.env.PGS_TIDY !== '0' && !PGS.layout.tidy(g)) {
  console.error('could not tidy the layout of ' + g.title);
  process.exit(1);
}
const A = PGS.analysis.analyse(g);
if (!A.drawable) {
  console.error('the graph cannot be drawn (see `node cli/pgs.js ' + file + ' list`)');
  process.exit(1);
}
const delta = parseFloat(process.env.PGS_STRAND_OFFSET || '');
const ctx = SG.context(g, A, delta > 0 ? { delta } : {});
const C = A.compiled || ctx.C;
const r4 = (p) => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4];

const out = {
  title: g.title,
  reduced: !!(A.red && A.red.reduced),
  decperm: PGS.perm.format(A.decperm),
  boundary: [],
  vertices: [],
  edges: [],
  strands: [],
};
for (const vid in g.verts) {
  const v = g.verts[vid];
  if (v.kind !== 'boundary') out.vertices.push({ id: vid, colour: v.kind, pos: r4(M.vpos(g, vid)) });
}
const bIds = ctx.C.boundary;
bIds.forEach((vid, k) => out.boundary.push({ label: k + 1, pos: r4(M.vpos(g, vid)) }));
for (const eid in g.edges) out.edges.push(M.edgePoints(g, eid).map(r4));
for (const T of A.trips) {
  out.strands.push({
    kind: T.kind,
    from: T.from,
    to: T.to,
    colour: T.kind === 'oneway' ? PGS.util.strandColour(T.to) : '#555555',
    points: SG.strandPoints(ctx, T).map(r4),
  });
}
process.stdout.write(JSON.stringify(out) + '\n');
