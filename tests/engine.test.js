/*
 * Tests of the engine against the worked examples of FWZ Chapter 7 and
 * against small non-reduced graphs. Run: node --test tests/
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const PGS = require('../js/core/node.js');

const M = PGS.model;
const P = PGS.perm;
const AN = PGS.analysis;
const U = PGS.util;

function analyseData(data) {
  return AN.analyse(M.dataToGraph(data));
}

function example(key) {
  const g = PGS.examples.load(key);
  return { g, A: AN.analyse(g) };
}

const labelStrings = (A) => AN.labelCollection(A).map((s) => s.join('')).sort();
const necklaceStrings = (dp) => P.necklace(dp).map((s) => s.join(''));
const boundaryFaceLabels = (A) => Array.from({ length: A.C.b }, (_, i) => A.faceLabels[A.C.boundaryFace[i + 1]].join(''));

test('FWZ Figure 7.1(a): trip permutation, labels, faces', () => {
  const { A } = example('fig71a');
  assert.ok(A.valid);
  assert.ok(A.red.reduced);
  assert.equal(P.format(A.decperm, 'ascii'), '(3, 4, 5, 1, 2)');
  assert.deepEqual(labelStrings(A), ['12', '14', '15', '23', '24', '34', '45']);
  assert.equal(A.innerFaceCount, 7);
  assert.equal(A.expectedFaces, 7);
  assert.deepEqual(boundaryFaceLabels(A), necklaceStrings(A.decperm));
  assert.deepEqual(necklaceStrings(A.decperm), ['12', '23', '34', '45', '15']);
});

test('FWZ Figure 7.6: both graphs have decorated permutation (3,4,5,1,2,6 overline)', () => {
  for (const key of ['fig71b', 'fig76b']) {
    const { A } = example(key);
    assert.ok(A.red.reduced, key);
    assert.equal(P.format(A.decperm, 'ascii'), '(3, 4, 5, 1, 2, 6w)', key);
    assert.equal(A.decperm.col[5], -1, 'white lollipop = col(6) = -1 (OPS)');
    assert.deepEqual(necklaceStrings(A.decperm), ['126', '236', '346', '456', '156', '126']);
    assert.deepEqual(boundaryFaceLabels(A), necklaceStrings(A.decperm), key);
    assert.equal(A.innerFaceCount, 7, key);
  }
});

test('FWZ Figure 7.55: (5, 2 underline, 3 overline, 6, 4, 1) and labels 134, 345, 346, 356', () => {
  const { A } = example('fig755');
  assert.ok(A.red.reduced);
  assert.equal(P.format(A.decperm, 'ascii'), '(5, 2b, 3w, 6, 4, 1)');
  assert.deepEqual(labelStrings(A), ['134', '345', '346', '356']);
  assert.deepEqual(necklaceStrings(A.decperm), ['134', '345', '345', '345', '356', '346']);
  assert.deepEqual(boundaryFaceLabels(A), necklaceStrings(A.decperm));
});

test('reduced graphs: face labels are pairwise weakly separated and all of size k', () => {
  for (const key of ['fig71a', 'fig71b', 'fig76b', 'fig755', 'square', 'gr36']) {
    const { A } = example(key);
    const L = AN.labelCollection(A);
    const k = P.numAnti(A.decperm);
    for (const S of L) assert.equal(S.length, k, key);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(P.weaklySeparated(L[i], L[j]), key);
  }
});

test('the square move (M1) on the Gr(2,4) square swaps the labels 13 and 24', () => {
  const { g, A } = example('square');
  const before = labelStrings(A);
  const sq = PGS.moves.squares(A).filter((s) => s.ok);
  assert.equal(sq.length, 1);
  PGS.moves.applyM1(g, sq[0]);
  const B = AN.analyse(g);
  const after = labelStrings(B);
  assert.ok(B.red.reduced);
  assert.ok(P.equal(A.decperm, B.decperm));
  const gone = before.filter((x) => !after.includes(x));
  const added = after.filter((x) => !before.includes(x));
  assert.deepEqual(gone.concat(added).sort(), ['13', '24']);
});

test('moves (M2) and (M3) keep the decorated permutation', () => {
  const { g, A } = example('fig71a');
  const dp = A.decperm;
  // (M2): insert a bivalent vertex in every edge in turn, then remove it again
  for (const eid of Object.keys(g.edges)) {
    const h = U.deepClone(g);
    const pts = M.edgePoints(h, eid);
    const mid = PGS.geom.pointAtFraction(pts, 0.5).point;
    const res = PGS.moves.m2Insert(h, eid, mid, 'white');
    let B = AN.analyse(h);
    assert.ok(B.red.reduced && P.equal(B.decperm, dp), 'M2 insert');
    PGS.moves.m2Remove(h, res.vertex);
    B = AN.analyse(h);
    assert.ok(B.red.reduced && P.equal(B.decperm, dp), 'M2 remove');
  }
  // (M3): uncontract every internal vertex of degree 3 towards each of its edges, then contract back
  for (const vid of Object.keys(g.verts)) {
    if (!M.isInternal(g, vid) || M.degree(g, vid) !== 3) continue;
    for (const x of M.rotationAt(g, vid)) {
      const h = U.deepClone(g);
      const plan = PGS.moves.m3SplitPlan(h, vid, x.ang);
      const res = PGS.moves.m3Split(h, vid, plan);
      let B = AN.analyse(h);
      assert.ok(B.valid && B.red.reduced && P.equal(B.decperm, dp), 'M3 split');
      PGS.moves.m3Contract(h, res.edge);
      B = AN.analyse(h);
      assert.ok(B.valid && B.red.reduced && P.equal(B.decperm, dp), 'M3 contract');
    }
  }
});

test('non-reduced graphs report the right OPS condition', () => {
  const two = [{ id: 'b1', angle: 180 }, { id: 'b2', angle: 0 }];
  const conds = (data) => {
    const A = analyseData(data);
    assert.ok(A.valid, data.title);
    return A.red.reduced ? [] : Array.from(new Set(A.red.failures.map((f) => f.cond))).sort();
  };
  // hollow digon (bicoloured): a bad double crossing, and two fixed points that are not lollipops
  assert.deepEqual(conds({ title: 'digon', boundary: two,
    vertices: [{ id: 'u', colour: 'white', x: -0.3, y: 0 }, { id: 'v', colour: 'black', x: 0.3, y: 0 }],
    edges: [['b1', 'u'], ['u', 'v', [[0, 0.3]]], ['u', 'v', [[0, -0.3]]], ['v', 'b2']] }), [2, 3]);
  // white-white digon: a roundtrip
  assert.deepEqual(conds({ title: 'ww digon', boundary: two,
    vertices: [{ id: 'u', colour: 'white', x: -0.3, y: 0 }, { id: 'v', colour: 'white', x: 0.3, y: 0 }],
    edges: [['b1', 'u'], ['u', 'v', [[0, 0.3]]], ['u', 'v', [[0, -0.3]]], ['v', 'b2']] }), [1]);
  // a black leaf hanging from a white vertex cannot be removed: condition (2)
  assert.deepEqual(conds({ title: 'leaf', boundary: two,
    vertices: [{ id: 'u', colour: 'white', x: 0, y: 0 }, { id: 'l', colour: 'black', x: 0, y: 0.4 }],
    edges: [['b1', 'u'], ['u', 'l'], ['u', 'b2']] }), [2]);
  // a white leaf on a white vertex is contracted (FWZ Def 7.1.6): reduced
  assert.deepEqual(conds({ title: 'white leaf', boundary: two,
    vertices: [{ id: 'u', colour: 'white', x: 0, y: 0 }, { id: 'l', colour: 'white', x: 0, y: 0.4 }],
    edges: [['b1', 'u'], ['u', 'l'], ['u', 'b2']] }), []);
  // two strands crossing twice in the same order: condition (3)
  assert.deepEqual(conds({ title: 'double crossing',
    boundary: [{ id: 'b1', angle: 150 }, { id: 'b2', angle: 30 }, { id: 'b3', angle: -30 }, { id: 'b4', angle: -150 }],
    vertices: [{ id: 'a', colour: 'white', x: -0.4, y: 0.2 }, { id: 'b', colour: 'black', x: -0.4, y: -0.2 },
      { id: 'c', colour: 'white', x: 0.4, y: 0.2 }, { id: 'd', colour: 'black', x: 0.4, y: -0.2 }],
    edges: [['b1', 'a'], ['b4', 'b'], ['b2', 'c'], ['b3', 'd'], ['a', 'b'], ['c', 'd'], ['a', 'c'], ['b', 'd']] }), [3]);
  // all-white square: a roundtrip
  assert.deepEqual(conds({ title: 'white square', boundary: 4,
    vertices: [{ id: 'a', colour: 'white', x: -0.3, y: 0.3 }, { id: 'b', colour: 'white', x: 0.3, y: 0.3 },
      { id: 'c', colour: 'white', x: 0.3, y: -0.3 }, { id: 'd', colour: 'white', x: -0.3, y: -0.3 }],
    edges: [['b4', 'a'], ['b1', 'b'], ['b2', 'c'], ['b3', 'd'], ['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a']] }), [1]);
});

test('decorated permutations, necklaces and positroids', () => {
  const dp = P.parse('(3,4,5,1,2,6w)');
  assert.equal(P.format(dp, 'latex'), '(3,4,5,1,2,\\overline{6})');
  assert.ok(P.equal(P.parse('(3,4,5,1,2,\\overline{6})'), dp));
  assert.ok(P.equal(P.fromNecklace(P.necklace(dp)), dp));
  const dp2 = P.parse('(5,2b,3w,6,4,1)');
  assert.ok(P.equal(P.fromNecklace(P.necklace(dp2)), dp2));
  // top cell of Gr(2,4): the positroid is all six 2-subsets
  const pos = P.positroid(P.necklace(P.parse('(3,4,1,2)')), 4);
  assert.equal(pos.count, 6);
  // FWZ Cor 7.10.5: number of faces
  assert.equal(P.expectedFaces(P.parse('(4,5,6,1,2,3)')), 10);
});

test('graph from a decorated permutation (bridge decomposition) for random permutations', () => {
  let seed = 2024;
  const rng = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let trial = 0; trial < 120; trial++) {
    const b = 1 + Math.floor(rng() * 8);
    const p = Array.from({ length: b }, (_, i) => i + 1);
    for (let i = b - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    const col = p.map((v, i) => (v === i + 1 ? (rng() < 0.5 ? -1 : 1) : 0));
    const dp = P.make(p, col);
    const res = PGS.bridge.build(dp, { tidy: trial % 2 === 0 });
    const A = AN.analyse(res.graph);
    const name = P.format(dp, 'ascii');
    assert.ok(A.valid && A.red.reduced, name);
    assert.ok(P.equal(A.decperm, dp), name);
    assert.equal(A.innerFaceCount, P.expectedFaces(dp), name);
    assert.deepEqual(boundaryFaceLabels(A), necklaceStrings(dp), name);
  }
});

test('files: a workspace survives writing and reading back', () => {
  const graphs = PGS.examples.LIST.map((ex) => PGS.examples.load(ex.key));
  const text = M.stringifyFile(M.workspaceToData(graphs));
  const back = M.parseFile(text).graphs;
  assert.equal(back.length, graphs.length);
  for (let i = 0; i < graphs.length; i++) {
    const A = AN.analyse(graphs[i]);
    const B = AN.analyse(back[i]);
    assert.equal(back[i].title, graphs[i].title);
    assert.ok(P.equal(A.decperm, B.decperm));
    assert.deepEqual(labelStrings(A), labelStrings(B));
  }
});

test('files: a graph given without coordinates gets a drawing', () => {
  const g = M.parseFile({
    title: 'no coordinates', boundary: 4,
    vertices: [
      { id: 'v1', colour: 'white', around: ['b4', 'v2', 'v4'] },
      { id: 'v2', colour: 'black', around: ['b1', 'v3', 'v1'] },
      { id: 'v3', colour: 'white', around: ['b2', 'v4', 'v2'] },
      { id: 'v4', colour: 'black', around: ['b3', 'v1', 'v3'] },
    ],
    edges: [['b1', 'v2'], ['b2', 'v3'], ['b3', 'v4'], ['b4', 'v1'], ['v1', 'v2'], ['v2', 'v3'], ['v3', 'v4'], ['v4', 'v1']],
  }).graphs[0];
  const A = AN.analyse(g);
  assert.ok(A.valid && A.red.reduced);
  assert.equal(P.format(A.decperm, 'ascii'), '(3, 4, 1, 2)');
});

test('files: helpful errors', () => {
  assert.throws(() => M.parseFile('{"graphs": [{"boundary": 2, "vertices": [{"id": "v1", "colour": "red", "x": 0, "y": 0}], "edges": []}]}'), /colour/);
  assert.throws(() => M.parseFile('{"graphs": [{"boundary": 2, "vertices": [], "edges": [["b1", "zz"]]}]}'), /unknown vertex/);
  assert.throws(() => M.parseFile('{"graphs": [{"boundary": [{"id": "b1", "angle": 0}, {"id": "b2", "angle": 90}, {"id": "b3", "angle": 180}], "vertices": [], "edges": []}]}'), /clockwise/);
});

test('console commands', () => {
  const graphs = [PGS.examples.load('fig71a')];
  const env = {
    graphs: () => graphs,
    analyse: (g) => AN.analyse(g),
    addGraph: (g) => {
      graphs.push(g);
      return g.title;
    },
    uniqueTitle: (b) => b + '_' + (graphs.length + 1),
    current: () => null,
  };
  const run = (line) => PGS.commands.run(line, env);
  const text = (res) => res.lines.map((l) => l.text).join('\n');
  let r = run('decperm FWZ_Fig_7.1a');
  assert.ok(r.ok);
  assert.match(text(r), /\(3, 4, 5, 1, 2\)/);
  assert.match(text(r), /\\widetilde\{\\pi\}_G = \(3,4,5,1,2\)/);
  r = run('isreduced FWZ_Fig_7.1a');
  assert.match(text(r), /is reduced/);
  r = run('graphfrom_decperm (3,4,5,1,2) other');
  assert.ok(r.ok);
  assert.equal(graphs.length, 2);
  r = run('isequivalent FWZ_Fig_7.1a other');
  assert.match(text(r), /Move-equivalent: yes/);
  r = run('positroid (3,4,1,2)');
  assert.ok(r.ok);
  r = run('nonsense');
  assert.equal(r.ok, false);
  r = run('tikz FWZ_Fig_7.1a');
  assert.ok(r.lines.some((l) => l.kind === 'code' && /\\begin\{tikzpicture\}/.test(l.text)));
});
