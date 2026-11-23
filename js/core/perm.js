/*
 * Decorated permutations, Grassmann necklaces, positroids, weak separation.
 *
 * A decorated permutation is stored as { b, p, col } where p[i-1] = pi(i)
 * and, for a fixed point pi(i) = i, col[i-1] records the decoration in OPS's
 * convention (OPS Def 4.5 / 6.5):
 *   col = -1  <->  overline  \bar i   <->  white lollipop  (FWZ Def 7.1.20)
 *   col = +1  <->  underline \underline i  <->  black lollipop
 * For non-fixed points col[i-1] = 0.
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});
  const U = PGS.util;

  const OVER = '̅'; // combining overline
  const UNDER = '̲'; // combining low line

  function make(p, col) {
    const b = p.length;
    const c = col ? col.slice() : new Array(b).fill(0);
    for (let i = 0; i < b; i++) if (p[i] !== i + 1) c[i] = 0;
    return { b, p: p.slice(), col: c };
  }

  function validate(dp) {
    const seen = new Set();
    for (let i = 0; i < dp.b; i++) {
      const v = dp.p[i];
      if (!Number.isInteger(v) || v < 1 || v > dp.b) throw new Error('entry ' + v + ' is not in 1..' + dp.b);
      if (seen.has(v)) throw new Error(v + ' appears twice, so this is not a permutation');
      seen.add(v);
      if (v === i + 1 && dp.col[i] !== 1 && dp.col[i] !== -1) {
        throw new Error(
          (i + 1) + ' is a fixed point, so it needs a decoration: write ' + (i + 1) + 'w (overline, white lollipop, OPS col = -1) or ' +
            (i + 1) + 'b (underline, black lollipop, OPS col = +1)'
        );
      }
    }
    return dp;
  }

  /**
   * Parse a decorated permutation typed by a person. Accepted:
   *   (3,4,5,1,2,6w)   3 4 5 1 2 6w   [3,4,5,1,2,\bar{6}]   (5,\underline{2},\overline{3},6,4,1)
   * Fixed points: suffix w / b (white / black lollipop), \bar{i}, \overline{i},
   * \underline{i}, or the combining characters U+0305 / U+0332.
   */
  function parse(text) {
    let s = String(text).trim();
    s = s.replace(/^[\s([{]+/, '').replace(/[\s)\]}]+$/, '');
    if (!s) throw new Error('empty decorated permutation');
    // LaTeX decorations -> suffixes
    s = s.replace(/\\(?:overline|bar)\s*\{?\s*(\d+)\s*\}?/g, '$1w');
    s = s.replace(/\\underline\s*\{?\s*(\d+)\s*\}?/g, '$1b');
    s = s.replace(/\$/g, '');
    const tokens = s.split(/[\s,;]+/).filter(Boolean);
    const p = [];
    const col = [];
    for (const tok0 of tokens) {
      let tok = tok0;
      let c = 0;
      if (/[̄̅]/.test(tok)) c = -1;
      if (/[̲̱]/.test(tok)) c = 1;
      tok = tok.replace(/[̲̱̄̅]/g, '');
      const m = /^(\d+)([wWbBoOuU]?)$/.exec(tok);
      if (!m) throw new Error('could not read "' + tok0 + '" (expected a number, optionally followed by w or b)');
      if (m[2]) c = /[wWoO]/.test(m[2]) ? -1 : 1;
      p.push(parseInt(m[1], 10));
      col.push(c);
    }
    const dp = { b: p.length, p, col };
    for (let i = 0; i < dp.b; i++) if (dp.p[i] !== i + 1 && dp.col[i] !== 0) {
      throw new Error((i + 1) + ' is not a fixed point (pi(' + (i + 1) + ') = ' + dp.p[i] + '), so it cannot be decorated');
    }
    return validate(dp);
  }

  function entryUnicode(dp, i) {
    const v = String(dp.p[i]);
    if (dp.p[i] !== i + 1) return v;
    const mark = dp.col[i] === -1 ? OVER : UNDER;
    return v.split('').map((ch) => ch + mark).join('');
  }

  function entryLatex(dp, i) {
    const v = String(dp.p[i]);
    if (dp.p[i] !== i + 1) return v;
    return dp.col[i] === -1 ? '\\overline{' + v + '}' : '\\underline{' + v + '}';
  }

  function entryAscii(dp, i) {
    const v = String(dp.p[i]);
    if (dp.p[i] !== i + 1) return v;
    return v + (dp.col[i] === -1 ? 'w' : 'b');
  }

  function format(dp, style) {
    const f = style === 'latex' ? entryLatex : style === 'ascii' ? entryAscii : entryUnicode;
    const parts = [];
    for (let i = 0; i < dp.b; i++) parts.push(f(dp, i));
    return '(' + parts.join(style === 'latex' ? ',' : ', ') + ')';
  }

  /** OPS-style description: pi in one-line notation plus the colours of fixed points. */
  function formatOPS(dp) {
    const fixed = [];
    for (let i = 0; i < dp.b; i++) if (dp.p[i] === i + 1) fixed.push('col(' + (i + 1) + ') = ' + (dp.col[i] === -1 ? '-1' : '+1'));
    return 'π = (' + dp.p.join(', ') + ')' + (fixed.length ? ', ' + fixed.join(', ') : '');
  }

  function inverse(dp) {
    const q = new Array(dp.b);
    for (let i = 0; i < dp.b; i++) q[dp.p[i] - 1] = i + 1;
    return q;
  }

  /** Rank of x in the order <_l on [b]: l <_l l+1 <_l ... <_l b <_l 1 <_l ... (FWZ Def 7.13.8). */
  function rank(x, l, b) {
    return U.mod(x - l, b);
  }

  /** The l-anti-excedances of a decorated permutation (FWZ Def 7.13.8). */
  function antiExcedances(dp, l) {
    l = l || 1;
    const inv = inverse(dp);
    const out = [];
    for (let i = 1; i <= dp.b; i++) {
      const j = inv[i - 1];
      if (j === i) {
        if (dp.col[i - 1] === -1) out.push(i);
      } else if (rank(j, l, dp.b) > rank(i, l, dp.b)) out.push(i);
    }
    return out;
  }

  /** Number of anti-excedances a (FWZ Def 7.9.1). */
  function numAnti(dp) {
    return antiExcedances(dp, 1).length;
  }

  /** Grassmann necklace I(pi) = (I_1, ..., I_b), I_l = l-anti-excedances (FWZ Lemma 7.13.9). */
  function necklace(dp) {
    const out = [];
    for (let l = 1; l <= dp.b; l++) out.push(antiExcedances(dp, l));
    return out;
  }

  /** Inverse map of FWZ Lemma 7.13.9: necklace (list of arrays) -> decorated permutation. */
  function fromNecklace(I) {
    const b = I.length;
    const p = new Array(b);
    const col = new Array(b).fill(0);
    for (let i = 1; i <= b; i++) {
      const A = new Set(I[i - 1]);
      const B = new Set(I[i % b]);
      if (A.has(i)) {
        // I_{i+1} = (I_i \ {i}) u {j}, or I_{i+1} = I_i when i is a white fixed point
        const extra = [...B].filter((x) => !A.has(x));
        if (extra.length === 1 && !B.has(i)) p[i - 1] = extra[0];
        else if (extra.length === 0 && B.has(i)) { p[i - 1] = i; col[i - 1] = -1; }
        else throw new Error('not a Grassmann necklace at position ' + i);
      } else {
        if (U.setKey(A) !== U.setKey(B)) throw new Error('not a Grassmann necklace: ' + i + ' is not in I_' + i + ' but I_' + i + ' != I_' + ((i % b) + 1));
        p[i - 1] = i;
        col[i - 1] = 1;
      }
    }
    return validate({ b, p, col });
  }

  /** Is I a Grassmann necklace (FWZ Def 7.13.6)? */
  function isNecklace(I) {
    const b = I.length;
    const a = I[0].length;
    for (let i = 1; i <= b; i++) {
      const A = new Set(I[i - 1]);
      const B = new Set(I[i % b]);
      if (B.size !== a) return false;
      for (const x of A) if (x !== i && !B.has(x)) return false;
    }
    return true;
  }

  /** Affinisation f(1..b) (FWZ Def 7.9.3); returns array f[i-1]. */
  function affine(dp) {
    const f = [];
    for (let i = 1; i <= dp.b; i++) {
      const v = dp.p[i - 1];
      if (v > i) f.push(v);
      else if (v < i) f.push(v + dp.b);
      else f.push(dp.col[i - 1] === -1 ? i + dp.b : i);
    }
    return f;
  }

  function affVal(f, b, i) {
    // f extended by f(i + b) = f(i) + b
    const k = Math.floor((i - 1) / b);
    return f[i - 1 - k * b] + k * b;
  }

  /** Length of the affine permutation = number of alignments (FWZ Def 7.9.8). */
  function affineLength(dp) {
    const f = affine(dp);
    const b = dp.b;
    let n = 0;
    for (let i = 1; i <= b; i++) {
      const fi = f[i - 1];
      for (let j = i + 1; j < i + b; j++) if (fi > affVal(f, b, j)) n++;
    }
    return n;
  }

  /** Number of faces of any reduced plabic graph with this decorated permutation (FWZ Cor 7.10.5). */
  function expectedFaces(dp) {
    const a = numAnti(dp);
    return a * (dp.b - a) - affineLength(dp) + 1;
  }

  /** Gale order I <=_l J (FWZ Def 7.13.12). */
  function galeLeq(I, J, l, b) {
    const si = I.slice().sort((x, y) => rank(x, l, b) - rank(y, l, b));
    const sj = J.slice().sort((x, y) => rank(x, l, b) - rank(y, l, b));
    if (si.length !== sj.length) return false;
    for (let k = 0; k < si.length; k++) if (rank(si[k], l, b) > rank(sj[k], l, b)) return false;
    return true;
  }

  /** Positroid M_I (FWZ Def 7.13.13 = OPS Def 4.2), as a list of sorted arrays; limit guards against huge outputs. */
  function positroid(I, b, opts) {
    opts = opts || {};
    const a = I[0].length;
    const out = [];
    let count = 0;
    for (const J of U.combinations(b, a)) {
      let ok = true;
      for (let l = 1; l <= b && ok; l++) if (!galeLeq(I[l - 1], J, l, b)) ok = false;
      if (ok) {
        count++;
        if (!opts.countOnly) out.push(J);
      }
    }
    return { sets: out, count };
  }

  function inPositroid(I, J, b) {
    for (let l = 1; l <= b; l++) if (!galeLeq(I[l - 1], J, l, b)) return false;
    return true;
  }

  /** Weak separation of two subsets of [b] of the same size (FWZ Def 7.13.1, OPS Def 3.1). */
  function weaklySeparated(I, J) {
    const A = new Set(I);
    const B = new Set(J);
    const diff = [];
    for (const x of A) if (!B.has(x)) diff.push([x, 0]);
    for (const x of B) if (!A.has(x)) diff.push([x, 1]);
    if (diff.length <= 2) return true;
    diff.sort((x, y) => x[0] - y[0]);
    let changes = 0;
    for (let k = 0; k < diff.length; k++) if (diff[k][1] !== diff[(k + 1) % diff.length][1]) changes++;
    return changes <= 2;
  }

  /** A witness a < b' < a' < b'' ... for non-separation, for explanations. */
  function separationWitness(I, J) {
    const A = new Set(I);
    const B = new Set(J);
    const diff = [];
    for (const x of A) if (!B.has(x)) diff.push([x, 'I']);
    for (const x of B) if (!A.has(x)) diff.push([x, 'J']);
    diff.sort((x, y) => x[0] - y[0]);
    // find cyclically ordered x1 (I), y1 (J), x2 (I), y2 (J)
    const n = diff.length;
    for (let s = 0; s < n; s++) {
      if (diff[s][1] !== 'I') continue;
      const seq = [];
      let want = 'J';
      for (let k = 1; k < n && seq.length < 3; k++) {
        const d = diff[(s + k) % n];
        if (d[1] === want) { seq.push(d[0]); want = want === 'J' ? 'I' : 'J'; }
      }
      if (seq.length === 3) return [diff[s][0], seq[0], seq[1], seq[2]];
    }
    return null;
  }

  function isDecorationOfIdentity(f, b) {
    for (let i = 1; i <= b; i++) if (f[i - 1] !== i && f[i - 1] !== i + b) return false;
    return true;
  }

  /**
   * Bridge factorisation (FWZ Def 7.9.13). Each step picks the leftmost pair
   * i < j of non-fixed positions with every position between them fixed and
   * f(i) < f(j) (Lemma 7.9.12), and swaps the values. Returns the list of
   * pairs [i, j] in the order found (sigma_1 first) and the final f.
   */
  function bridgeFactorization(dp) {
    const b = dp.b;
    const f = affine(dp);
    const fixed = (i) => f[i - 1] === i || f[i - 1] === i + b;
    const pairs = [];
    let guard = 0;
    while (!isDecorationOfIdentity(f, b)) {
      if (++guard > b * b * b + 10) throw new Error('bridge factorisation did not terminate');
      const nonFixed = [];
      for (let i = 1; i <= b; i++) if (!fixed(i)) nonFixed.push(i);
      let found = null;
      for (let k = 0; k + 1 < nonFixed.length; k++) {
        const i = nonFixed[k];
        const j = nonFixed[k + 1];
        if (f[i - 1] < f[j - 1]) { found = [i, j]; break; }
      }
      if (!found) throw new Error('no bridge found (Lemma 7.9.12 failed?)');
      const [i, j] = found;
      const t = f[i - 1];
      f[i - 1] = f[j - 1];
      f[j - 1] = t;
      pairs.push(found);
    }
    return { pairs, final: f };
  }

  function equal(a, b) {
    if (a.b !== b.b) return false;
    for (let i = 0; i < a.b; i++) {
      if (a.p[i] !== b.p[i]) return false;
      if (a.p[i] === i + 1 && a.col[i] !== b.col[i]) return false;
    }
    return true;
  }

  PGS.perm = {
    make, validate, parse, format, formatOPS, inverse, rank, antiExcedances, numAnti, necklace, fromNecklace,
    isNecklace, affine, affineLength, expectedFaces, galeLeq, positroid, inPositroid, weaklySeparated,
    separationWitness, bridgeFactorization, equal, isDecorationOfIdentity,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
