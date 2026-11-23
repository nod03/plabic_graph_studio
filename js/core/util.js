/*
 * Plabic Graph Studio — shared namespace and small helpers.
 *
 * Every file in js/core is a plain script (no build step, no modules) so the
 * app works when index.html is opened straight from disk. Each file attaches
 * its functions to the global object PGS. In Node (tests, command-line tool)
 * the same files are loaded with require() and attach to globalThis.PGS.
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});

  function deepClone(x) {
    return JSON.parse(JSON.stringify(x));
  }

  /** All k-element subsets of [1..n] in lexicographic order (as sorted arrays). */
  function* combinations(n, k) {
    if (k < 0 || k > n) return;
    const c = [];
    for (let i = 0; i < k; i++) c.push(i + 1);
    while (true) {
      yield c.slice();
      let i = k - 1;
      while (i >= 0 && c[i] === n - k + i + 1) i--;
      if (i < 0) return;
      c[i]++;
      for (let j = i + 1; j < k; j++) c[j] = c[j - 1] + 1;
    }
  }

  function binomial(n, k) {
    if (k < 0 || k > n) return 0;
    k = Math.min(k, n - k);
    let r = 1;
    for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
    return Math.round(r);
  }

  /** Positive remainder. */
  function mod(a, n) {
    return ((a % n) + n) % n;
  }

  /** Format a subset of [b] the way FWZ do (126) when b <= 9, otherwise {1,2,10}. */
  function formatSet(set, b) {
    const s = Array.from(set).sort((x, y) => x - y);
    if (b <= 9) return s.length ? s.join('') : '∅';
    return '{' + s.join(',') + '}';
  }

  /** Same, for LaTeX: 126 or \{1,2,10\}; empty set as \varnothing. */
  function formatSetLatex(set, b) {
    const s = Array.from(set).sort((x, y) => x - y);
    if (!s.length) return '\\varnothing';
    if (b <= 9) return s.join('');
    return '\\{' + s.join(',') + '\\}';
  }

  function setKey(set) {
    return Array.from(set).sort((x, y) => x - y).join(',');
  }

  function plural(n, word, pluralWord) {
    return n + ' ' + (n === 1 ? word : pluralWord || word + 's');
  }

  /** Distinct strand colours (hex). The first 12 are hand-picked; more are spread around the colour wheel. */
  const PALETTE = [
    '#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#0fa3b1',
    '#f032e6', '#9a6324', '#808000', '#000075', '#d4a017', '#469990',
  ];

  function strandColour(i) {
    if (i >= 1 && i <= PALETTE.length) return PALETTE[i - 1];
    const h = ((i - 1) * 137.508) % 360;
    return hslToHex(h, 0.7, 0.42);
  }

  function hslToHex(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(255 * c).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
  }

  PGS.util = { deepClone, combinations, binomial, mod, formatSet, formatSetLatex, setKey, plural, strandColour, PALETTE };
})(typeof globalThis !== 'undefined' ? globalThis : this);
