/*
 * Example graphs: worked examples from FWZ Chapter 7, traced from the
 * figures (positions measured from the book; the combinatorics is exact).
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});

  const fig71a = {
    title: 'FWZ_Fig_7.1a',
    note: 'FWZ Figure 7.1(a): trip permutation (3,4,5,1,2); target face labels 12, 23, 34, 45, 15, 24, 14.',
    boundary: [
      { id: 'b1', angle: 117 }, { id: 'b2', angle: 62.6 }, { id: 'b3', angle: -42.9 }, { id: 'b4', angle: -90 }, { id: 'b5', angle: 223 },
    ],
    vertices: [
      { id: 'v1', colour: 'white', x: -0.252, y: 0.588 }, { id: 'v2', colour: 'black', x: 0.252, y: 0.588 },
      { id: 'v3', colour: 'white', x: 0.252, y: 0.08 }, { id: 'v4', colour: 'black', x: -0.252, y: 0.08 },
      { id: 'v5', colour: 'white', x: -0.412, y: -0.332 }, { id: 'v6', colour: 'white', x: 0.412, y: -0.332 },
      { id: 'v7', colour: 'black', x: 0, y: -0.58 },
    ],
    edges: [
      ['b1', 'v1'], ['b2', 'v2'], ['v1', 'v2'], ['v2', 'v3'], ['v3', 'v4'], ['v4', 'v1'], ['v4', 'v5'], ['v3', 'v6'],
      ['v5', 'v7'], ['v6', 'v7'], ['v5', 'b5'], ['v6', 'b3'], ['v7', 'b4'],
    ],
  };

  const fig71b = {
    title: 'FWZ_Fig_7.1b',
    note: 'FWZ Figure 7.1(b) = Figure 7.6 (left): decorated permutation (3,4,5,1,2,6 overline), a white lollipop at 6.',
    boundary: fig71a.boundary.concat([{ id: 'b6', angle: 180 }]),
    vertices: fig71a.vertices.concat([{ id: 'v8', colour: 'white', x: -0.75, y: 0 }]),
    edges: fig71a.edges.concat([['b6', 'v8']]),
  };

  const fig76b = {
    title: 'FWZ_Fig_7.6b',
    note: 'FWZ Figure 7.6 (right): the same decorated permutation (3,4,5,1,2,6 overline) as Figure 7.6 (left).',
    boundary: [
      { id: 'b1', angle: 117.3 }, { id: 'b2', angle: 63.1 }, { id: 'b3', angle: -43 }, { id: 'b4', angle: -90 }, { id: 'b5', angle: 222.9 },
      { id: 'b6', angle: 180 },
    ],
    vertices: [
      { id: 'v1', colour: 'black', x: -0.253, y: 0.582 }, { id: 'v2', colour: 'white', x: 0.249, y: 0.582 },
      { id: 'v3', colour: 'white', x: 0.249, y: 0.084 }, { id: 'v4', colour: 'white', x: -0.253, y: -0.169 },
      { id: 'v5', colour: 'black', x: 0, y: -0.169 }, { id: 'v6', colour: 'black', x: 0.414, y: -0.333 },
      { id: 'v7', colour: 'white', x: 0, y: -0.582 }, { id: 'v8', colour: 'white', x: -0.751, y: 0 },
    ],
    edges: [
      ['b1', 'v1'], ['b2', 'v2'], ['v1', 'v2'], ['v2', 'v3'], ['v1', 'v4'], ['v4', 'v5'], ['v5', 'v3'], ['v3', 'v6'], ['v5', 'v7'],
      ['v7', 'v6'], ['v6', 'b3'], ['v7', 'b4'], ['v4', 'b5'], ['b6', 'v8'],
    ],
  };

  const fig755 = {
    title: 'FWZ_Fig_7.55',
    note: 'FWZ Figure 7.55: decorated permutation (5, 2 underline, 3 overline, 6, 4, 1); target labels 134, 345, 346, 356.',
    boundary: [
      { id: 'b1', angle: 116.8 }, { id: 'b2', angle: 62.8 }, { id: 'b3', angle: 7.4 }, { id: 'b4', angle: -43 }, { id: 'b5', angle: -90 },
      { id: 'b6', angle: 222.5 },
    ],
    vertices: [
      { id: 'v1', colour: 'white', x: -0.408, y: 0.076 }, { id: 'v2', colour: 'black', x: 0.252, y: -0.336 },
      { id: 'v3', colour: 'black', x: 0.252, y: 0.572 }, { id: 'v4', colour: 'white', x: 0.588, y: 0.128 },
    ],
    edges: [['b1', 'v1'], ['b6', 'v1'], ['v1', 'v2'], ['v2', 'b4'], ['v2', 'b5'], ['b2', 'v3'], ['b3', 'v4']],
  };

  const square = {
    title: 'square_Gr24',
    note: 'The square graph for the top cell of Gr(2,4): decorated permutation (3,4,1,2). Try the square move (hold 1).',
    boundary: 4,
    vertices: [
      { id: 'v1', colour: 'white', x: -0.3, y: 0.3 }, { id: 'v2', colour: 'black', x: 0.3, y: 0.3 },
      { id: 'v3', colour: 'white', x: 0.3, y: -0.3 }, { id: 'v4', colour: 'black', x: -0.3, y: -0.3 },
    ],
    edges: [['b1', 'v2'], ['b2', 'v3'], ['b3', 'v4'], ['b4', 'v1'], ['v1', 'v2'], ['v2', 'v3'], ['v3', 'v4'], ['v4', 'v1']],
  };

  const LIST = [
    { key: 'fig71a', label: 'FWZ Figure 7.1(a)', data: fig71a },
    { key: 'fig71b', label: 'FWZ Figure 7.1(b) = Figure 7.6 (left)', data: fig71b },
    { key: 'fig76b', label: 'FWZ Figure 7.6 (right)', data: fig76b },
    { key: 'fig755', label: 'FWZ Figure 7.55', data: fig755 },
    { key: 'square', label: 'Square graph, top cell of Gr(2,4)', data: square },
    { key: 'gr36', label: 'Top cell of Gr(3,6) (bridge decomposition)', decperm: '(4,5,6,1,2,3)', title: 'top_cell_Gr36' },
  ];

  function load(key) {
    const ex = LIST.find((x) => x.key === key);
    if (!ex) throw new Error('no example ' + key);
    if (ex.data) return PGS.model.dataToGraph(PGS.util.deepClone(ex.data));
    return PGS.bridge.build(PGS.perm.parse(ex.decperm), { title: ex.title, tidy: true }).graph;
  }

  PGS.examples = { LIST, load };
})(typeof globalThis !== 'undefined' ? globalThis : this);
