/*
 * Console commands, shared by the app's console and the command-line tool.
 *
 * run(line, env) returns {ok, lines: [{text, kind}]}, kind one of
 * 'out', 'err', 'latex', 'code', 'note'. env provides:
 *   graphs()          list of graphs
 *   analyse(g)        analysis of a graph (may be cached)
 *   addGraph(g)       add a new graph; returns its title
 *   uniqueTitle(base) an unused title
 *   current()         the selected graph, if any (optional)
 *   clear()           clear the console (optional)
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});
  const U = PGS.util;
  const P = PGS.perm;
  const AN = PGS.analysis;

  // ---------------------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------------------

  function tokenize(line) {
    const out = [];
    let cur = '';
    let depth = 0;
    let quote = null;
    let had = false;
    for (const ch of line) {
      if (quote) {
        if (ch === quote) quote = null;
        else cur += ch;
        continue;
      }
      if ((ch === '"' || ch === "'") && depth === 0) {
        quote = ch;
        had = true;
        continue;
      }
      if ('([{'.includes(ch)) depth++;
      if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
      if (/\s/.test(ch) && depth === 0) {
        if (cur || had) out.push(cur);
        cur = '';
        had = false;
        continue;
      }
      cur += ch;
    }
    if (cur || had) out.push(cur);
    return out;
  }

  class CmdError extends Error {}

  function out(lines, text, kind) {
    lines.push({ text, kind: kind || 'out' });
  }

  function stripBraces(s) {
    const m = /^\{(.*)\}$/.exec(s);
    return m ? m[1].trim() : s;
  }

  function findGraph(env, name) {
    const graphs = env.graphs();
    if (name === undefined || name === null || name === '') {
      const cur = env.current && env.current();
      if (cur) return cur;
      if (graphs.length === 1) return graphs[0];
      throw new CmdError('which graph? Give its title, e.g. ' + (graphs[0] ? graphs[0].title : 'untitled_graph_1'));
    }
    name = stripBraces(name);
    let g = graphs.find((x) => x.title === name);
    if (!g) g = graphs.find((x) => x.title.toLowerCase() === name.toLowerCase());
    if (!g) {
      const pre = graphs.filter((x) => x.title.toLowerCase().startsWith(name.toLowerCase()));
      if (pre.length === 1) g = pre[0];
    }
    if (!g) {
      const names = graphs.map((x) => x.title);
      throw new CmdError('there is no graph called "' + name + '"' + (names.length ? '; the graphs are: ' + names.join(', ') : ' (there are no graphs yet)'));
    }
    return g;
  }

  /** A graph or a decorated permutation typed in brackets. Returns {g, A} or {dp}. */
  function graphOrPerm(env, arg) {
    if (arg && /^[([]/.test(arg.trim())) {
      try {
        return { dp: P.parse(arg) };
      } catch (err) {
        throw new CmdError('could not read the decorated permutation: ' + err.message);
      }
    }
    const g = findGraph(env, arg);
    return { g, A: env.analyse(g) };
  }

  function needValid(g, A) {
    if (A.valid) return;
    const msgs = (A.fatal && A.fatal.length ? A.fatal : A.problems).map((p) => p.message);
    throw new CmdError(g.title + ' is not a complete plabic graph yet: ' + uniq(msgs).join('; '));
  }

  function uniq(a) {
    return Array.from(new Set(a));
  }

  function needReduced(g, A, what) {
    needValid(g, A);
    if (!A.red.reduced) {
      throw new CmdError(
        g.title + ' is not reduced, so it has no ' + what + ' (FWZ Def 7.1.20 defines the decorated trip permutation for reduced graphs). ' +
          'Type "isreduced ' + quoteName(g.title) + '" to see why.'
      );
    }
  }

  function quoteName(t) {
    return /\s/.test(t) ? '"' + t + '"' : t;
  }

  const fmtSet = (s, b) => U.formatSet(s, b);
  const fmtSetL = (s, b) => U.formatSetLatex(s, b);

  function necklaceText(I, b) {
    return '(' + I.map((s) => fmtSet(s, b)).join(', ') + ')';
  }

  function necklaceLatex(I, b) {
    return '(' + I.map((s) => fmtSetL(s, b)).join(', ') + ')';
  }

  function dpOf(env, arg, what) {
    const x = graphOrPerm(env, arg);
    if (x.dp) return { dp: x.dp, source: P.format(x.dp) };
    needReduced(x.g, x.A, what);
    return { dp: x.A.decperm, source: x.g.title, g: x.g, A: x.A };
  }

  // ---------------------------------------------------------------------------
  // commands
  // ---------------------------------------------------------------------------

  const HELP = [
    ['isreduced G', 'is G reduced? If not, which of the OPS strand conditions fails, and where'],
    ['isequivalent G H', 'are G and H move-equivalent, and are they strongly equivalent?'],
    ['decperm G', 'the decorated trip permutation of G'],
    ['necklace G', 'the Grassmann necklace of G (or of a decorated permutation)'],
    ['positroid G', 'the positroid of G (or of a decorated permutation)'],
    ['facelabels G', 'the face labels of G (target labels: i is in a label when the face is left of strand i)'],
    ['graphfrom_decperm P [title]', 'a reduced plabic graph with decorated permutation P (bridge decomposition, FWZ Def 7.10.1)'],
    ['trips G', 'the trips (strands) of G, vertex by vertex'],
    ['weaksep G', 'check that the face labels form a maximal weakly separated collection (FWZ Thm 7.13.16)'],
    ['tikz G [scale]', 'TikZ code for G as it is shown (scale = radius in cm, default 3)'],
    ['list', 'list all graphs'],
    ['clear', 'clear the console'],
    ['help', 'this list'],
  ];

  const COMMANDS = {
    help(args, env, lines) {
      out(lines, 'Commands (G, H are graph titles; put a title in quotes if it has spaces; if you leave out G the selected graph is used):');
      for (const [c, d] of HELP) out(lines, '  ' + c.padEnd(30) + d);
      out(lines, 'A decorated permutation is written like (3,4,5,1,2,6w): a fixed point i is written iw for the overline (white lollipop, OPS col(i) = -1) or ib for the underline (black lollipop, col(i) = +1). \\overline{6} and \\underline{6} also work.', 'note');
    },

    list(args, env, lines) {
      const gs = env.graphs();
      if (!gs.length) return out(lines, 'There are no graphs yet. Use Edit > New empty graph, or graphfrom_decperm.');
      for (const g of gs) {
        const A = env.analyse(g);
        const nb = PGS.model.boundaryOrder(g).length;
        const ni = Object.values(g.verts).filter((v) => v.kind !== 'boundary').length;
        let s = g.title + ': ' + U.plural(nb, 'boundary vertex', 'boundary vertices') + ', ' + U.plural(ni, 'internal vertex', 'internal vertices') + ', ' + U.plural(Object.keys(g.edges).length, 'edge');
        if (!A.valid) s += ', not complete yet';
        else if (A.red.reduced) s += ', reduced, ' + P.format(A.decperm);
        else s += ', not reduced';
        out(lines, s);
      }
    },

    isreduced(args, env, lines) {
      const g = findGraph(env, args[0]);
      const A = env.analyse(g);
      needValid(g, A);
      const R = A.red;
      const leafNote = () => {
        if (!R.leafLog.length) return;
        const c = R.leafLog.filter((x) => x.op === 'contract').length;
        const m = R.leafLog.filter((x) => x.op === 'M2').length;
        out(lines, 'It has leaves, so first (FWZ Def 7.1.6) ' + U.plural(c, 'leaf edge') + ' with both ends of the same colour ' + (c === 1 ? 'was' : 'were') + ' contracted' + (m ? ' and ' + U.plural(m, 'bivalent vertex', 'bivalent vertices') + ' removed by (M2)' : '') + '.', 'note');
      };
      if (R.reduced) {
        out(lines, g.title + ' is reduced.');
        leafNote();
        out(lines, 'Its decorated permutation is ' + P.format(A.decperm) + ' and it has ' + U.plural(A.innerFaceCount, 'face') + '.');
        const exp = A.expectedFaces;
        if (exp === A.innerFaceCount) {
          const k = P.numAnti(A.decperm);
          out(lines, 'Check: k(n-k) - l(pi_aff) + 1 = ' + exp + ' faces with k = ' + k + ', n = ' + A.C.b + ', as FWZ Cor 7.10.5 predicts (FWZ write a, b for k, n).', 'note');
        } else {
          out(lines, 'Warning: FWZ Cor 7.10.5 predicts ' + exp + ' faces, but the graph has ' + A.innerFaceCount + '. Please report this.', 'err');
        }
        return;
      }
      out(lines, g.title + ' is not reduced.');
      leafNote();
      const conds = { 1: 'no strand is a closed loop', 2: 'no strand passes through itself', 3: 'no two strands cross twice in the same order' };
      for (const f of R.failures) out(lines, '  OPS condition (' + f.cond + ') [' + conds[f.cond] + '] fails: ' + f.text + '.');
      out(lines, 'The conditions are those of OPS p. 11 (= Postnikov 2006 Thm 13.2 = the bad features of FWZ Thm 7.8.5).', 'note');
    },

    decperm(args, env, lines) {
      const g = findGraph(env, args[0]);
      const A = env.analyse(g);
      needValid(g, A);
      if (!A.red.reduced) {
        out(lines, g.title + ' is not reduced, so FWZ Def 7.1.20 does not give it a decorated permutation.');
        out(lines, 'Its trip permutation (FWZ Def 7.1.14) is pi_G = (' + A.tripPerm.join(', ') + ').');
        return;
      }
      const dp = A.decperm;
      out(lines, 'decorated permutation of ' + g.title + ': ' + P.format(dp));
      out(lines, '$\\widetilde{\\pi}_G = ' + P.format(dp, 'latex') + '$', 'latex');
      out(lines, 'OPS form (Def 6.5): ' + P.formatOPS(dp).replace('π', 'pi') + '; typed form: ' + P.format(dp, 'ascii'), 'note');
    },

    necklace(args, env, lines) {
      const { dp, source, A } = dpOf(env, args[0], 'Grassmann necklace');
      const I = P.necklace(dp);
      out(lines, 'Grassmann necklace of ' + source + ': ' + necklaceText(I, dp.b));
      out(lines, '$\\mathcal{I} = ' + necklaceLatex(I, dp.b) + '$', 'latex');
      out(lines, 'I_l is the set of l-anti-excedances (FWZ Lemma 7.13.9); it is the label of the boundary face between l-1 and l (OPS p. 12).', 'note');
      if (A) {
        for (let i = 1; i <= dp.b; i++) {
          const lab = A.faceLabels[A.C.boundaryFace[i]];
          if (U.setKey(lab) !== U.setKey(I[i - 1])) out(lines, 'Warning: the boundary face at ' + i + ' is labelled ' + fmtSet(lab, dp.b) + '. Please report this.', 'err');
        }
      }
    },

    positroid(args, env, lines) {
      const showAll = args.includes('all');
      const rest = args.filter((x) => x !== 'all');
      const { dp, source } = dpOf(env, rest[0], 'positroid');
      const I = P.necklace(dp);
      const res = P.positroid(I, dp.b);
      const a = I[0].length;
      out(lines, 'positroid M_I of ' + source + ' (FWZ Def 7.13.13): ' + res.count + ' of the ' + U.binomial(dp.b, a) + ' sets of size ' + a + ' in [' + dp.b + ']' + (res.count === U.binomial(dp.b, a) ? ' (all of them)' : ''));
      const LIMIT = 400;
      const sets = showAll ? res.sets : res.sets.slice(0, LIMIT);
      out(lines, sets.map((s) => fmtSet(s, dp.b)).join(' '));
      if (sets.length < res.sets.length) out(lines, '... and ' + (res.sets.length - sets.length) + ' more (type "positroid ' + (rest[0] ? rest[0] + ' ' : '') + 'all" to see them all)', 'note');
      out(lines, '$\\mathcal{M}_{\\mathcal{I}} = \\lbrace ' + sets.map((s) => fmtSetL(s, dp.b)).join(', ') + (sets.length < res.sets.length ? ', \\dots' : '') + ' \\rbrace$', 'latex');
    },

    facelabels(args, env, lines) {
      const g = findGraph(env, args[0]);
      const A = env.analyse(g);
      needValid(g, A);
      const b = A.C.b;
      const L = AN.labelCollection(A);
      if (!A.red.reduced) out(lines, 'Warning: ' + g.title + ' is not reduced, so its strands need not divide the disk into two sides (OPS p. 11) and these labels may not be meaningful.', 'err');
      out(lines, 'face labels of ' + g.title + ' (' + U.plural(A.innerFaceCount, 'face') + '): ' + L.map((s) => fmtSet(s, b)).join(' '));
      out(lines, '$\\mathcal{F}(G) = \\lbrace ' + L.map((s) => fmtSetL(s, b)).join(', ') + ' \\rbrace$', 'latex');
      out(lines, 'Target labels: i is in the label of a face when the face lies to the left of strand i, the strand ending at i (OPS Def 6.5 ff., FWZ Thm 7.13.16).', 'note');
      if (L.length !== A.innerFaceCount) out(lines, 'Note: some faces share a label.', 'note');
    },

    trips(args, env, lines) {
      const g = findGraph(env, args[0]);
      const A = env.analyse(g);
      if (!A.drawable) needValid(g, A);
      const names = AN.graphNames(g);
      const C = A.C;
      const vname = (v) => (C.verts[v].kind === 'boundary' ? 'b' + C.labelOf[v] : v);
      for (const T of A.trips) {
        const vs = AN.tripVertices(C, T).map(vname);
        if (T.kind === 'oneway') out(lines, 'strand ' + T.to + ' (the trip from ' + T.from + ' to ' + T.to + '): ' + vs.join(' > '));
        else out(lines, 'closed strand: ' + vs.join(' > '));
      }
      void names;
    },

    weaksep(args, env, lines) {
      const g = findGraph(env, args[0]);
      const A = env.analyse(g);
      needReduced(g, A, 'face labels in the sense of OPS');
      const b = A.C.b;
      const L = AN.labelCollection(A);
      const I = P.necklace(A.decperm);
      let ok = true;
      for (let x = 0; x < L.length && ok; x++) {
        for (let y = x + 1; y < L.length; y++) {
          if (!P.weaklySeparated(L[x], L[y])) {
            out(lines, 'Labels ' + fmtSet(L[x], b) + ' and ' + fmtSet(L[y], b) + ' are not weakly separated!', 'err');
            ok = false;
            break;
          }
        }
      }
      if (ok) out(lines, 'All ' + L.length + ' face labels are pairwise weakly separated (FWZ Def 7.13.1).');
      const inM = L.every((s) => P.inPositroid(I, s, b));
      const hasI = I.every((s) => L.some((t) => U.setKey(t) === U.setKey(s)));
      out(lines, 'They ' + (hasI ? 'contain' : 'do NOT contain') + ' the Grassmann necklace and ' + (inM ? 'lie' : 'do NOT all lie') + ' in the positroid M_I.');
      const res = P.positroid(I, b);
      const keys = new Set(L.map(U.setKey));
      const extra = res.sets.filter((s) => !keys.has(U.setKey(s)) && L.every((t) => P.weaklySeparated(s, t)));
      if (extra.length) out(lines, 'The collection is not maximal: ' + fmtSet(extra[0], b) + ' is weakly separated from all of them.', 'err');
      else out(lines, 'It is maximal among weakly separated collections C with I in C in M_I, as FWZ Thm 7.13.16 (OPS Thm 1.5) says.');
    },

    isequivalent(args, env, lines) {
      if (args.length < 2) throw new CmdError('usage: isequivalent G H');
      const g = findGraph(env, args[0]);
      const h = findGraph(env, args[1]);
      const A = env.analyse(g);
      const B = env.analyse(h);
      needValid(g, A);
      needValid(h, B);
      const rg = A.red.reduced;
      const rh = B.red.reduced;
      const leafy = [g, h].filter((x, k) => (k ? B : A).red.hadLeaves).map((x) => x.title);
      if (leafy.length) {
        out(lines, 'Note: ' + leafy.join(' and ') + (leafy.length > 1 ? ' have' : ' has') + ' leaves. FWZ define move-equivalence for leafless graphs (Def 7.1.5), so the leafless graphs from FWZ Def 7.1.6 are compared (cf. Remark 7.1.24).', 'note');
      }
      if (rg && rh) {
        const same = P.equal(A.decperm, B.decperm);
        if (same) out(lines, 'Move-equivalent: yes. Both are reduced with decorated permutation ' + P.format(A.decperm) + ' (FWZ Thm 7.1.23).');
        else out(lines, 'Move-equivalent: no. Both are reduced, but their decorated permutations differ: ' + P.format(A.decperm) + ' and ' + P.format(B.decperm) + ' (FWZ Thm 7.1.23).');
        const L1 = AN.labelCollection(A);
        const L2 = AN.labelCollection(B);
        const k1 = new Set(L1.map(U.setKey));
        const k2 = new Set(L2.map(U.setKey));
        const only1 = L1.filter((s) => !k2.has(U.setKey(s)));
        const only2 = L2.filter((s) => !k1.has(U.setKey(s)));
        const b = A.C.b;
        if (!only1.length && !only2.length && A.C.b === B.C.b) out(lines, 'Strongly equivalent: yes. They have the same face labels (FWZ Def 7.13.15).');
        else {
          out(lines, 'Strongly equivalent: no. Their face labels differ (FWZ Def 7.13.15).');
          if (only1.length) out(lines, '  only in ' + g.title + ': ' + only1.map((s) => fmtSet(s, b)).join(' '));
          if (only2.length) out(lines, '  only in ' + h.title + ': ' + only2.map((s) => fmtSet(s, B.C.b)).join(' '));
        }
        return;
      }
      if (rg !== rh) {
        const [r, n] = rg ? [g, h] : [h, g];
        out(lines, 'Move-equivalent: no. ' + r.title + ' is reduced and ' + n.title + ' is not, and moves preserve reducedness (FWZ Remark 7.1.7).');
        out(lines, 'Strongly equivalent: not defined (FWZ Def 7.13.15 is about reduced graphs).');
        return;
      }
      // neither reduced: compare invariants
      const inv = (X) => ({
        b: X.C.b, perm: X.tripPerm.join(','), faces: X.innerFaceCount, round: X.trips.filter((T) => T.kind === 'round').length,
      });
      const i1 = inv(A);
      const i2 = inv(B);
      const diffs = [];
      if (i1.b !== i2.b) diffs.push('numbers of boundary vertices (' + i1.b + ' and ' + i2.b + ')');
      else {
        if (i1.perm !== i2.perm) diffs.push('trip permutations ((' + i1.perm + ') and (' + i2.perm + '); invariant by FWZ Exercise 7.1.15)');
        if (i1.faces !== i2.faces) diffs.push('numbers of faces (' + i1.faces + ' and ' + i2.faces + ')');
        if (i1.round !== i2.round) diffs.push('numbers of closed strands (' + i1.round + ' and ' + i2.round + '; Postnikov 2006 Lemma 13.1)');
      }
      if (diffs.length) out(lines, 'Move-equivalent: no. Neither graph is reduced, and they have different ' + diffs.join(', ') + ', which moves do not change.');
      else out(lines, 'Move-equivalent: undecided. Neither graph is reduced; they have the same trip permutation, number of faces and number of closed strands, and FWZ give no general test for non-reduced graphs.');
      out(lines, 'Strongly equivalent: not defined (FWZ Def 7.13.15 is about reduced graphs).');
    },

    graphfrom_decperm(args, env, lines) {
      if (!args.length) throw new CmdError('usage: graphfrom_decperm (3,4,5,1,2,6w) [title]');
      let dp;
      try {
        dp = P.parse(args[0]);
      } catch (err) {
        throw new CmdError('could not read the decorated permutation: ' + err.message);
      }
      const keep = args.includes('keep');
      const rest = args.slice(1).filter((x) => x !== 'keep');
      const title = rest.length ? stripBraces(rest.join(' ')) : env.uniqueTitle('bridge_graph');
      if (env.graphs().some((x) => x.title === title)) throw new CmdError('there is already a graph called "' + title + '"');
      const res = PGS.bridge.build(dp, { title, keepBivalent: keep, tidy: true });
      const g = res.graph;
      const A = PGS.analysis.analyse(g);
      const finalTitle = env.addGraph(g);
      out(lines, 'Created ' + finalTitle + ': a bridge decomposition of ' + P.format(dp) + ' (FWZ Def 7.10.1) with ' + U.plural(res.pairs.length, 'bridge') + '.');
      if (res.pairs.length) out(lines, 'Bridge factorisation (FWZ Def 7.9.13, top to bottom): ' + res.pairs.map(([i, j]) => '(' + i + ' ' + j + ')').join(' '), 'note');
      if (res.removed.length) out(lines, 'The ' + U.plural(res.removed.length, 'bivalent vertex', 'bivalent vertices') + ' at the bottom of the lines ' + (res.removed.length === 1 ? 'was' : 'were') + ' removed with (M2); add "keep" to keep them.', 'note');
      if (A.valid && A.red.reduced && P.equal(A.decperm, dp)) {
        out(lines, 'Checked: it is reduced, has decorated permutation ' + P.format(A.decperm) + ' (FWZ Thm 7.10.3) and ' + U.plural(A.innerFaceCount, 'face') + '.', 'note');
      } else {
        out(lines, 'Warning: the check of the new graph failed. Please report this.', 'err');
      }
    },

    tikz(args, env, lines) {
      const g = findGraph(env, args[0]);
      const scale = args[1] ? parseFloat(args[1]) : 3;
      if (!(scale > 0)) throw new CmdError('the scale must be a positive number (centimetres for the disk radius)');
      const code = PGS.tikz.exportGraph(g, { scale, analysis: env.analyse(g) });
      out(lines, code, 'code');
    },

    clear(args, env) {
      if (env.clear) env.clear();
    },
  };

  const ALIASES = { graphfromdecperm: 'graphfrom_decperm', graph_from_decperm: 'graphfrom_decperm', face_labels: 'facelabels', is_reduced: 'isreduced', '?': 'help', ls: 'list' };

  function run(line, env) {
    const lines = [];
    const toks = tokenize(String(line).trim());
    if (!toks.length) return { ok: true, lines };
    let cmd = toks[0].toLowerCase();
    cmd = ALIASES[cmd] || cmd;
    const fn = COMMANDS[cmd];
    if (!fn) {
      out(lines, 'unknown command "' + toks[0] + '". Type help for the list of commands.', 'err');
      return { ok: false, lines };
    }
    try {
      fn(toks.slice(1), env, lines);
      return { ok: true, lines };
    } catch (err) {
      if (err instanceof CmdError) out(lines, err.message, 'err');
      else out(lines, 'error: ' + err.message, 'err');
      return { ok: false, lines };
    }
  }

  function commandNames() {
    return Object.keys(COMMANDS);
  }

  PGS.commands = { run, tokenize, commandNames, HELP };
})(typeof globalThis !== 'undefined' ? globalThis : this);
