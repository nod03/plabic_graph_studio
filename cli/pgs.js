#!/usr/bin/env node
/*
 * Plabic Graph Studio on the command line: run the console commands on graph
 * files, and write graph files. Uses the same engine as the browser app.
 *
 *   node cli/pgs.js --help
 */
'use strict';
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const PGS = require('../js/core/node.js');

const M = PGS.model;

const USAGE = `Plabic Graph Studio, command-line version.

Usage:
  node cli/pgs.js [FILE.json ...] [COMMAND ...] [options]

  FILE.json      graph or workspace files to load (see docs/FILE_FORMAT.md)
  COMMAND ...    one console command, e.g.  isreduced FWZ_Fig_7.1a
                 (with no command, commands are read from standard input,
                 one per line, as in the app's console)

Options:
  -e, --exec "COMMAND"   run a command (can be given several times)
  -o, --out FILE.json    afterwards, write all graphs (with any new ones) to FILE.json
  -w, --write            afterwards, write all graphs back to the (single) input file
  --list-examples        list the built-in examples
  --example KEY          load a built-in example (can be given several times)
  -h, --help             this text

Examples:
  node cli/pgs.js examples/fwz_fig_7_1a.json decperm
  node cli/pgs.js examples/fwz_chapter7.json -e "isreduced FWZ_Fig_7.55" -e "facelabels FWZ_Fig_7.55"
  node cli/pgs.js -e "graphfrom_decperm (3,4,5,1,2,6w) my_graph" -o my_graph.json
  node cli/pgs.js my_graph.json tikz my_graph 2.5 > my_graph.tex

When a single graph is loaded, commands may leave out its title.
Type "help" as a command for the list of commands.`;

function parseArgs(argv) {
  const o = { files: [], words: [], exec: [], out: null, write: false, examples: [], listExamples: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '-e' || a === '--exec') o.exec.push(argv[++i]);
    else if (a === '-o' || a === '--out') o.out = argv[++i];
    else if (a === '-w' || a === '--write') o.write = true;
    else if (a === '--example') o.examples.push(argv[++i]);
    else if (a === '--list-examples') o.listExamples = true;
    else if (!o.words.length && /\.json$/i.test(a)) o.files.push(a);
    else o.words.push(a);
  }
  return o;
}

function quoteWord(w) {
  return /\s/.test(w) && !/^[([{"']/.test(w) ? '"' + w + '"' : w;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) {
    console.log(USAGE);
    return 0;
  }
  if (o.listExamples) {
    for (const ex of PGS.examples.LIST) console.log(ex.key.padEnd(8) + ex.label);
    return 0;
  }

  const graphs = [];
  const cache = new Map();
  const titleTaken = (t) => graphs.some((g) => g.title === t);
  const freeTitle = (t) => {
    if (!titleTaken(t)) return t;
    let n = 2;
    while (titleTaken(t + '_' + n)) n++;
    return t + '_' + n;
  };
  const place = (g) => {
    const n = Object.values(g.verts).filter((v) => v.kind !== 'boundary').length;
    g.r = Math.max(160, Math.min(420, 140 + 7 * n));
    let right = -Infinity;
    for (const h of graphs) right = Math.max(right, h.x + h.r);
    g.x = graphs.length ? right + 90 + g.r : 0;
    g.y = 0;
  };

  for (const f of o.files) {
    let text;
    try {
      text = fs.readFileSync(f, 'utf8');
    } catch (err) {
      console.error('cannot read ' + f + ': ' + err.message);
      return 2;
    }
    let parsed;
    let raw;
    try {
      raw = JSON.parse(text);
      parsed = M.parseFile(raw);
    } catch (err) {
      console.error(f + ': ' + err.message);
      return 2;
    }
    const rawList = Array.isArray(raw.graphs) ? raw.graphs : [raw];
    parsed.graphs.forEach((g, i) => {
      g.title = freeTitle(g.title);
      if (!rawList[i] || !rawList[i].canvas) place(g);
      graphs.push(g);
    });
  }
  for (const key of o.examples) {
    try {
      const g = PGS.examples.load(key);
      g.title = freeTitle(g.title);
      place(g);
      graphs.push(g);
    } catch (err) {
      console.error(err.message + ' (see --list-examples)');
      return 2;
    }
  }

  let changed = false;
  const env = {
    graphs: () => graphs,
    analyse: (g) => {
      const key = JSON.stringify([g.verts, g.edges, g.label1]);
      const e = cache.get(g);
      if (e && e.key === key) return e.A;
      const A = PGS.analysis.analyse(g);
      cache.set(g, { key, A });
      return A;
    },
    addGraph: (g) => {
      g.title = freeTitle(g.title);
      place(g);
      graphs.push(g);
      changed = true;
      return g.title;
    },
    uniqueTitle: (base) => {
      let n = 1;
      while (titleTaken(base + '_' + n)) n++;
      return base + '_' + n;
    },
    current: () => (graphs.length === 1 ? graphs[0] : null),
    clear: () => {},
  };

  let failed = 0;
  const run = (line) => {
    const res = PGS.commands.run(line, env);
    if (!res.ok) failed++;
    for (const l of res.lines) {
      if (l.kind === 'err') console.error(l.text);
      else if (l.kind === 'latex') console.log('LaTeX: ' + l.text);
      else console.log(l.text);
    }
  };

  const finish = () => {
    const out = o.write ? (o.files.length === 1 ? o.files[0] : null) : o.out;
    if (o.write && !out) {
      console.error('--write needs exactly one input file; use --out FILE.json instead');
      return 2;
    }
    if (out) {
      fs.writeFileSync(out, M.stringifyFile(M.workspaceToData(graphs)));
      console.error('wrote ' + graphs.length + (graphs.length === 1 ? ' graph' : ' graphs') + ' to ' + out);
    } else if (changed) {
      console.error('(new graphs were made but not saved; add --out FILE.json to save them)');
    }
    return failed ? 1 : 0;
  };

  const commands = o.exec.slice();
  if (o.words.length) commands.push(o.words.map(quoteWord).join(' '));
  if (commands.length) {
    for (const c of commands) run(c);
    return finish();
  }

  // read commands from standard input
  const interactive = process.stdin.isTTY;
  const rl = readline.createInterface({ input: process.stdin, output: interactive ? process.stdout : undefined, prompt: '> ' });
  if (interactive) {
    console.log('Plabic Graph Studio. ' + graphs.length + ' graph(s) loaded. Type help for the commands, quit to stop.');
    rl.prompt();
  }
  rl.on('line', (line) => {
    const t = line.trim();
    if (t === 'quit' || t === 'exit') {
      rl.close();
      return;
    }
    if (t) {
      if (!interactive) console.log('> ' + t);
      run(t);
    }
    if (interactive) rl.prompt();
  });
  rl.on('close', () => {
    process.exitCode = finish();
  });
  return undefined;
}

const code = main();
if (code !== undefined) process.exitCode = code;
