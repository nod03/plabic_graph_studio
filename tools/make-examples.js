#!/usr/bin/env node
/*
 * Write the example files in examples/ from the built-in examples
 * (js/core/examples.js). Run: node tools/make-examples.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const PGS = require('../js/core/node.js');

const M = PGS.model;
const dir = path.join(__dirname, '..', 'examples');
fs.mkdirSync(dir, { recursive: true });

const NAMES = {
  fig71a: 'fwz_fig_7_1a.json',
  fig71b: 'fwz_fig_7_1b.json',
  fig76b: 'fwz_fig_7_6b.json',
  fig755: 'fwz_fig_7_55.json',
  square: 'square_gr24.json',
  gr36: 'top_cell_gr36.json',
};

function radius(g) {
  const n = Object.values(g.verts).filter((v) => v.kind !== 'boundary').length;
  return Math.max(160, Math.min(420, 140 + 7 * n));
}

const all = [];
let x = 0;
for (const ex of PGS.examples.LIST) {
  const g = PGS.examples.load(ex.key);
  g.r = radius(g);
  g.x = 0;
  g.y = 0;
  fs.writeFileSync(path.join(dir, NAMES[ex.key]), M.stringifyFile(M.workspaceToData([g])));
  const h = PGS.util.deepClone(g);
  if (all.length) x += all[all.length - 1].r + 90 + h.r;
  h.x = x;
  all.push(h);
}
fs.writeFileSync(path.join(dir, 'fwz_chapter7.json'), M.stringifyFile(M.workspaceToData(all)));

// The same square graph written without coordinates: each internal vertex
// lists its neighbours clockwise, and the program works out a drawing.
const coordFree = {
  format: 'plabic-graph-studio',
  version: 1,
  graphs: [
    {
      title: 'square_no_coordinates',
      boundary: 4,
      vertices: [
        { id: 'v1', colour: 'white', around: ['b4', 'v2', 'v4'] },
        { id: 'v2', colour: 'black', around: ['b1', 'v3', 'v1'] },
        { id: 'v3', colour: 'white', around: ['b2', 'v4', 'v2'] },
        { id: 'v4', colour: 'black', around: ['b3', 'v1', 'v3'] },
      ],
      edges: [['b1', 'v2'], ['b2', 'v3'], ['b3', 'v4'], ['b4', 'v1'], ['v1', 'v2'], ['v2', 'v3'], ['v3', 'v4'], ['v4', 'v1']],
    },
  ],
};
fs.writeFileSync(path.join(dir, 'square_no_coordinates.json'), M.stringifyFile(coordFree));

for (const f of fs.readdirSync(dir).sort()) {
  const parsed = M.parseFile(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const g of parsed.graphs) {
    const A = PGS.analysis.analyse(g);
    console.log(f.padEnd(28) + g.title.padEnd(24) + (A.valid && A.red.reduced ? 'reduced ' + PGS.perm.format(A.decperm, 'ascii') : 'NOT VALID/REDUCED'));
  }
}
