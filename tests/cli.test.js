/*
 * Tests of the command-line tool. Run: node --test "tests/*.test.js"
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'cli', 'pgs.js');

function run(args, input) {
  const r = spawnSync(process.execPath, [CLI].concat(args), { cwd: ROOT, input, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('runs a command on an example file', () => {
  const r = run(['examples/fwz_fig_7_1a.json', 'decperm']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /\(3, 4, 5, 1, 2\)/);
});

test('runs several commands on a workspace file', () => {
  const r = run(['examples/fwz_chapter7.json', '-e', 'isreduced FWZ_Fig_7.55', '-e', 'facelabels FWZ_Fig_7.55']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /FWZ_Fig_7.55 is reduced/);
  assert.match(r.out, /134 345 346 356/);
});

test('reads commands from standard input', () => {
  const r = run(['examples/square_gr24.json'], 'necklace\nlist\n');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /\(12, 23, 34, 14\)/);
  assert.match(r.out, /square_Gr24: 4 boundary vertices/);
});

test('makes a graph from a decorated permutation and writes a file that reads back', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pgs-'));
  const out = path.join(dir, 'g.json');
  let r = run(['-e', 'graphfrom_decperm (3,4,5,1,2,6w) my_graph', '-o', out]);
  assert.equal(r.code, 0, r.err);
  assert.ok(fs.existsSync(out));
  r = run([out, 'isreduced']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /my_graph is reduced/);
  assert.match(r.out, /6̅/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('reports errors with a non-zero exit code', () => {
  const r = run(['examples/square_gr24.json', 'decperm', 'no_such_graph']);
  assert.equal(r.code, 1);
  assert.match(r.err, /no graph called/);
});
