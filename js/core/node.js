/*
 * Load the engine in Node.js (the browser loads the same files with <script>
 * tags, see index.html). Usage: const PGS = require('./js/core/node.js');
 */
'use strict';
const path = require('path');

const FILES = [
  'util', 'geometry', 'model', 'comb', 'perm', 'analysis', 'strandgeom', 'layout', 'moves', 'bridge', 'tikz', 'commands', 'examples',
];

for (const f of FILES) require(path.join(__dirname, f + '.js'));

module.exports = globalThis.PGS;
