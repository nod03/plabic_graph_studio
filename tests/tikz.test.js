/*
 * TikZ export: the code is produced for every example and, when pdflatex is
 * installed, it compiles. Run: node --test "tests/*.test.js"
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PGS = require('../js/core/node.js');

function pictures() {
  const out = [];
  for (const ex of PGS.examples.LIST) {
    const g = PGS.examples.load(ex.key);
    out.push(PGS.tikz.exportGraph(g));
    // face labels, regions bounded by edges, then by strands
    const show = PGS.util.deepClone(g.show);
    show.faceLabels = true;
    show.regions = true;
    show.regionOn = { 1: true, 2: true };
    out.push(PGS.tikz.exportGraph(g, { show }));
    show.edges = false;
    out.push(PGS.tikz.exportGraph(g, { show, scale: 2 }));
  }
  return out;
}

test('TikZ code is produced for every example', () => {
  for (const code of pictures()) {
    assert.match(code, /\\begin\{tikzpicture\}/);
    assert.match(code, /\\end\{tikzpicture\}/);
  }
});

const hasLatex = spawnSync('pdflatex', ['--version']).status === 0;

test('TikZ code compiles with pdflatex', { skip: !hasLatex && 'pdflatex is not installed' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pgs-tikz-'));
  const doc = [
    '\\documentclass{article}',
    '\\usepackage{tikz}',
    '\\usetikzlibrary{decorations.markings, patterns.meta}',
    '\\begin{document}',
    pictures().join('\n\n\\bigskip\n\n'),
    '\\end{document}',
  ].join('\n');
  fs.writeFileSync(path.join(dir, 't.tex'), doc);
  const r = spawnSync('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', 't.tex'], { cwd: dir, encoding: 'utf8' });
  const ok = r.status === 0 && fs.existsSync(path.join(dir, 't.pdf'));
  if (!ok) console.log(r.stdout.split('\n').filter((l) => /^!|error/i.test(l)).slice(0, 10).join('\n'));
  fs.rmSync(dir, { recursive: true, force: true });
  assert.ok(ok, 'pdflatex failed');
});
