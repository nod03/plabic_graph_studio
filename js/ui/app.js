/*
 * The application: state, undo and redo, menus, files, keyboard, and the
 * glue between the canvas, the panels and the console commands.
 */
(function (root) {
  'use strict';
  const PGS = root.PGS;
  const M = PGS.model;
  const U = PGS.util;
  const UI = PGS.ui;
  const CV = PGS.canvas;
  const P = PGS.perm;

  const AUTOSAVE_KEY = 'plabic-graph-studio-autosave';
  const UNDO_LIMIT = 200;

  const S = {
    graphs: [],
    selected: null, // uid of the selected graph
    mode: null, // 'M1' | 'M2' | 'M3' | null
    latched: null, // mode chosen with a button
    held: null, // mode held with a key
    undo: [],
    redo: [],
    view: { tx: 0, ty: 0, z: 1 },
  };

  let uidCounter = 1;
  const cache = new Map();
  let lastExplicit = 0;
  let saveTimer = null;

  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

  // ---------------------------------------------------------------------------
  // Analysis cache
  // ---------------------------------------------------------------------------

  function entryFor(g) {
    const key = JSON.stringify([g.verts, g.edges, g.label1]);
    let e = cache.get(g.uid);
    if (!e || e.key !== key || e.g !== g) {
      let A;
      try {
        A = PGS.analysis.analyse(g);
      } catch (err) {
        console.error(err);
        A = { graph: g, problems: [], fatal: [{ type: 'internal', message: 'internal error: ' + err.message }], drawable: false, valid: false, warnings: [] };
      }
      e = { key, g, A, draw: {} };
      cache.set(g.uid, e);
    }
    return e;
  }

  function analyse(g) {
    return entryFor(g).A;
  }

  function drawCache(g) {
    return entryFor(g).draw;
  }

  function pruneCache() {
    const live = new Set(S.graphs.map((g) => g.uid));
    for (const uid of Array.from(cache.keys())) if (!live.has(uid)) cache.delete(uid);
  }

  // ---------------------------------------------------------------------------
  // Changes, undo and redo
  // ---------------------------------------------------------------------------

  function snapshot() {
    return { graphs: U.deepClone(S.graphs), selected: S.selected };
  }

  /** Put the graphs back as they were in a snapshot. Visibility settings stay as they are now. */
  function restore(snap) {
    const shows = new Map(S.graphs.map((g) => [g.uid, g.show]));
    S.graphs = U.deepClone(snap.graphs);
    for (const g of S.graphs) if (shows.has(g.uid)) g.show = shows.get(g.uid);
    S.selected = S.graphs.some((g) => g.uid === snap.selected) ? snap.selected : S.graphs.length ? S.graphs[0].uid : null;
  }

  function pushUndo(label, snap) {
    S.undo.push({ label, snap });
    if (S.undo.length > UNDO_LIMIT) S.undo.shift();
    S.redo = [];
  }

  /**
   * Make an undoable change. fn mutates the graphs and may throw an Error
   * whose message explains why the change is not possible; then everything
   * is put back and the message is shown. Returns fn's result (or true), or
   * null if it failed.
   */
  function change(label, fn) {
    const snap = snapshot();
    let res;
    try {
      res = fn();
    } catch (err) {
      if (!(err instanceof Error)) err = new Error(String(err));
      if (!/^[a-z(]/i.test(err.message)) console.error(err);
      restore(snap);
      afterChange();
      status(cap(err.message), 'err');
      return null;
    }
    pushUndo(label, snap);
    afterChange();
    return res === undefined ? true : res;
  }

  /** Record a change that was already made live (e.g. by dragging), given the snapshot from before it. */
  function commit(label, snap) {
    pushUndo(label, snap);
    afterChange();
  }

  function undo() {
    const u = S.undo.pop();
    if (!u) {
      status('Nothing to undo.', '');
      return;
    }
    S.redo.push({ label: u.label, snap: snapshot() });
    restore(u.snap);
    afterChange();
    status('Undid: ' + u.label + '.', 'ok');
  }

  function redo() {
    const r = S.redo.pop();
    if (!r) {
      status('Nothing to redo.', '');
      return;
    }
    S.undo.push({ label: r.label, snap: snapshot() });
    restore(r.snap);
    afterChange();
    status('Redid: ' + r.label + '.', 'ok');
  }

  function afterChange() {
    pruneCache();
    CV.render();
    UI.renderVisibility(app);
    updateStatusGraph();
    saveSoon();
  }

  function showChanged() {
    CV.requestRender();
    UI.renderVisibility(app);
    updateStatusGraph();
    saveSoon();
  }

  function viewChanged() {
    saveSoon();
  }

  // ---------------------------------------------------------------------------
  // Status bar
  // ---------------------------------------------------------------------------

  function status(text, kind) {
    const el = document.getElementById('status-msg');
    el.textContent = text || '';
    el.className = kind || '';
    el.title = text || '';
    lastExplicit = text ? Date.now() : 0;
  }

  /** A hint about what is under the mouse. It does not hide a recent message unless forced. */
  function hint(text, force) {
    if (!force && Date.now() - lastExplicit < 5000) return;
    const el = document.getElementById('status-msg');
    el.textContent = text || '';
    el.className = '';
    el.title = text || '';
    if (force) lastExplicit = 0;
  }

  function summary(g) {
    const A = analyse(g);
    const b = M.boundaryOrder(g).length;
    const head = g.title + ': ';
    if (!A.drawable) return head + (A.fatal && A.fatal.length ? A.fatal[0].message : 'cannot be analysed');
    if (!A.valid) return head + 'not a plabic graph yet (' + A.problems[0].message + ')';
    let s = head + U.plural(b, 'boundary vertex', 'boundary vertices') + ', ' + U.plural(A.innerFaceCount, 'face');
    s += A.red.reduced ? ', reduced, decorated permutation ' + P.format(A.decperm) : ', not reduced (type isreduced in the console)';
    return s;
  }

  function updateStatusGraph() {
    const el = document.getElementById('status-graph');
    const g = selectedGraph();
    const text = g ? summary(g) : '';
    PGS.ui.setRichText(el, text);
    el.title = text;
  }

  // ---------------------------------------------------------------------------
  // Graphs
  // ---------------------------------------------------------------------------

  function graphByUid(uid) {
    return S.graphs.find((g) => g.uid === uid) || null;
  }

  function selectedGraph() {
    return graphByUid(S.selected);
  }

  function select(g, fromPanel) {
    if (!g) return;
    const changed = S.selected !== g.uid;
    S.selected = g.uid;
    if (changed) {
      CV.render();
      UI.renderVisibility(app);
      updateStatusGraph();
      saveSoon();
    }
    if (fromPanel && g.show.graph) CV.ensureVisible(g);
  }

  function titleTaken(t, exceptUid) {
    return S.graphs.some((g) => g.title === t && g.uid !== exceptUid);
  }

  /** base_1, base_2, ...: the first one not in use. */
  function uniqueTitle(base) {
    let n = 1;
    while (titleTaken(base + '_' + n)) n++;
    return base + '_' + n;
  }

  /** t itself if free, else t_2, t_3, ... */
  function freeTitle(t) {
    if (!titleTaken(t)) return t;
    let n = 2;
    while (titleTaken(t + '_' + n)) n++;
    return t + '_' + n;
  }

  function boxesOverlap(a, b) {
    return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  }

  function overlapsAny(g) {
    const box = CV.graphBox(g);
    return S.graphs.some((h) => h !== g && h.show.graph && boxesOverlap(box, CV.graphBox(h)));
  }

  /** Put g somewhere free: the middle of the view if possible, else to the right of the others. */
  function place(g) {
    const c = CV.viewCentre();
    g.x = c[0];
    g.y = c[1] + 20;
    if (!overlapsAny(g)) return;
    let maxX = -Infinity;
    for (const h of S.graphs) if (h !== g && h.show.graph) maxX = Math.max(maxX, CV.graphBox(h)[2]);
    g.x = maxX + 50 + g.r;
    let guard = 0;
    while (overlapsAny(g) && guard++ < 60) g.x += g.r + 40;
  }

  function autoRadius(g) {
    const n = Object.values(g.verts).filter((v) => v.kind !== 'boundary').length;
    g.r = Math.max(160, Math.min(420, 140 + 7 * n));
  }

  /** Add a graph to the workspace (call inside change()). */
  function addGraph(g, opts) {
    opts = opts || {};
    g.uid = 'g' + uidCounter++;
    if (!g.show) g.show = M.defaultShow();
    g.title = freeTitle(String(g.title || 'untitled_graph'));
    if (opts.autoSize) autoRadius(g);
    if (!opts.keepPosition) place(g);
    S.graphs.push(g);
    S.selected = g.uid;
    return g;
  }

  function newGraph(at) {
    const g = M.newGraph({ title: uniqueTitle('untitled_graph') });
    const res = change('add ' + g.title, () => {
      if (at) {
        g.x = at[0];
        g.y = at[1] + g.r * 0.4;
      }
      return addGraph(g, { keepPosition: !!at });
    });
    if (res) {
      CV.ensureVisible(res);
      status('Added ' + res.title + '. Right-click its circle to add boundary vertices; right-click inside for a black vertex.', 'ok');
    }
  }

  function duplicateGraph(g) {
    if (!g) return;
    const res = change('duplicate ' + g.title, () => {
      const h = U.deepClone(g);
      delete h.uid;
      h.title = freeTitle(g.title + '_copy');
      h.x = g.x + 2 * g.r + 70;
      addGraph(h, { keepPosition: true });
      let guard = 0;
      while (overlapsAny(h) && guard++ < 60) h.x += g.r + 40;
      return h;
    });
    if (res) {
      CV.ensureVisible(res);
      status('Duplicated ' + g.title + ' as ' + res.title + '.', 'ok');
    }
  }

  function deleteGraph(g) {
    if (!g) return;
    const title = g.title;
    const res = change('delete ' + title, () => {
      const i = S.graphs.indexOf(g);
      S.graphs.splice(i, 1);
      if (S.selected === g.uid) S.selected = S.graphs.length ? S.graphs[Math.min(i, S.graphs.length - 1)].uid : null;
    });
    if (res) status('Deleted ' + title + ' (Ctrl+Z brings it back).', 'ok');
  }

  function renameGraph(uid, title) {
    const g = graphByUid(uid);
    if (!g) return;
    title = String(title).trim();
    if (!title || title === g.title) return;
    if (titleTaken(title, uid)) {
      status('There is already a graph called ' + title + '.', 'err');
      return;
    }
    const old = g.title;
    const res = change('rename ' + old, () => {
      g.title = title;
    });
    if (res) status('Renamed ' + old + ' to ' + title + (/\s/.test(title) ? ' (in the console, put this title in quotes)' : '') + '.', 'ok');
  }

  function renameViaTab(g) {
    if (!g) return;
    if (!g.show.graph) g.show.graph = true;
    CV.render();
    CV.ensureVisible(g);
    CV.render();
    CV.editTitle(g);
  }

  function tidyGraph(g) {
    if (!g) return;
    const res = change('tidy the layout of ' + g.title, () => {
      const A = analyse(g);
      if (!A.drawable) throw new Error('the drawing has crossing edges or other problems, so its plabic graph cannot be read off; fix those first');
      if (!PGS.layout.tidy(g)) throw new Error('could not find a tidy drawing of ' + g.title + ' (the layout needs every part of the graph joined to the boundary)');
    });
    if (res) status('Tidied the layout of ' + g.title + ' (the plabic graph itself is unchanged).', 'ok');
  }

  function hideGraph(g) {
    g.show.graph = false;
    showChanged();
    status('Hid ' + g.title + '. Tick it in the Visibility window to show it again.', '');
  }

  function toggleCollapsed(g) {
    g.show.collapsed = !g.show.collapsed;
    showChanged();
  }

  function setShow(g, key, v) {
    g.show[key] = v;
    if (key === 'regions' && v && !Object.values(g.show.regionOn).some(Boolean)) {
      g.show.open.graph = true;
      g.show.open.regions = true;
      status('Now tick the strands whose left-hand regions you want to see.', '');
    }
    if (key === 'graph' && v) CV.render();
    showChanged();
    if (key === 'graph' && v) CV.ensureVisible(g);
  }

  function setShowStrand(g, i, v) {
    if (v) {
      delete g.show.strandOff[i];
      g.show.strands = true;
    } else g.show.strandOff[i] = true;
    showChanged();
  }

  function setShowRegion(g, i, v) {
    if (v) {
      g.show.regionOn[i] = true;
      g.show.regions = true;
    } else delete g.show.regionOn[i];
    showChanged();
  }

  // ---------------------------------------------------------------------------
  // Modes (M1), (M2), (M3)
  // ---------------------------------------------------------------------------

  function updateMode() {
    const m = S.held || S.latched;
    if (m === S.mode) return;
    S.mode = m;
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
    CV.setMode(m);
  }

  function holdMode(m) {
    S.held = m;
    updateMode();
  }

  function releaseMode(m) {
    if (S.held === m) S.held = null;
    updateMode();
  }

  function toggleLatched(m) {
    S.latched = S.latched === m ? null : m;
    updateMode();
  }

  // ---------------------------------------------------------------------------
  // Console
  // ---------------------------------------------------------------------------

  const env = {
    graphs: () => S.graphs,
    analyse: (g) => analyse(g),
    addGraph: (g) => {
      const res = change('make ' + g.title, () => addGraph(g, { autoSize: true }));
      if (res) {
        CV.render();
        CV.ensureVisible(res);
        status('Made ' + res.title + '.', 'ok');
        return res.title;
      }
      return g.title;
    },
    uniqueTitle: (base) => uniqueTitle(base),
    current: () => selectedGraph(),
    clear: () => UI.clearConsole(),
  };

  function runCommand(line) {
    UI.printCommand(line);
    let res;
    try {
      res = PGS.commands.run(line, env);
    } catch (err) {
      console.error(err);
      res = { ok: false, lines: [{ text: 'error: ' + err.message, kind: 'err' }] };
    }
    UI.printLines(res.lines);
  }

  function quoteTitle(t) {
    return /\s/.test(t) ? '"' + t + '"' : t;
  }

  function tikzToConsole(g) {
    if (!g) return;
    const win = document.getElementById('win-console');
    win.style.display = '';
    win.classList.remove('minimised');
    runCommand('tikz ' + quoteTitle(g.title));
    status('The TikZ code for ' + g.title + ' is in the console; use its Copy button.', 'ok');
  }

  // ---------------------------------------------------------------------------
  // Files
  // ---------------------------------------------------------------------------

  function safeName(t) {
    return String(t).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'graph';
  }

  function viewData() {
    return { x: Math.round(S.view.tx), y: Math.round(S.view.ty), zoom: Math.round(S.view.z * 1e4) / 1e4 };
  }

  async function saveText(name, text) {
    if (window.showSaveFilePicker) {
      try {
        const h = await window.showSaveFilePicker({
          suggestedName: name,
          types: [{ description: 'Plabic Graph Studio file', accept: { 'application/json': ['.json'] } }],
        });
        const w = await h.createWritable();
        await w.write(text);
        await w.close();
        status('Saved ' + h.name + '.', 'ok');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        // otherwise fall back to a download
      }
    }
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    status('Downloaded ' + name + ' (your browser puts it in its downloads folder).', 'ok');
  }

  function saveWorkspace() {
    if (!S.graphs.length) {
      status('There are no graphs to save.', 'err');
      return;
    }
    const data = M.workspaceToData(S.graphs, viewData());
    saveText('plabic_workspace.json', M.stringifyFile(data));
  }

  function saveGraph(g) {
    if (!g) return;
    const data = M.workspaceToData([g]);
    saveText(safeName(g.title) + '.json', M.stringifyFile(data));
  }

  const fileInput = () => document.getElementById('file-input');
  let fileMode = 'open';

  function openFile(mode) {
    fileMode = mode;
    const inp = fileInput();
    inp.value = '';
    inp.click();
  }

  function readFiles(files, mode) {
    Array.from(files).forEach((file, k) => {
      file.text().then(
        (text) => loadText(text, file.name, k === 0 ? mode : 'import'),
        (err) => status('Could not read ' + file.name + ': ' + err.message, 'err')
      );
    });
  }

  /** Open (replace the workspace) or import (add) the graphs in a file's text. */
  function loadText(text, name, mode) {
    let data;
    let parsed;
    try {
      data = JSON.parse(text);
      parsed = M.parseFile(data);
    } catch (err) {
      status('Could not read ' + name + ': ' + err.message, 'err');
      return null;
    }
    const raw = Array.isArray(data.graphs) ? data.graphs : [data];
    const res = change((mode === 'open' ? 'open ' : 'import ') + name, () => {
      if (mode === 'open') S.graphs = [];
      return parsed.graphs.map((g, i) => {
        const hasPos = !!(raw[i] && raw[i].canvas);
        return addGraph(g, { keepPosition: mode === 'open' && hasPos, autoSize: !hasPos });
      });
    });
    if (!res) return null;
    if (mode === 'open') {
      const v = parsed.view;
      if (v && isFinite(v.x) && isFinite(v.y) && v.zoom > 0) {
        S.view.tx = v.x;
        S.view.ty = v.y;
        S.view.z = v.zoom;
        CV.render();
      } else CV.zoomToFit();
    } else if (res.length) CV.ensureVisible(res[res.length - 1]);
    status((mode === 'open' ? 'Opened ' : 'Imported ') + name + ': ' + res.map((g) => g.title).join(', ') + '.', 'ok');
    return res;
  }

  function newWorkspace() {
    const res = change('new workspace', () => {
      S.graphs = [];
      resetView();
      return firstGraph();
    });
    if (res) status('Started a new workspace (Ctrl+Z brings the old one back).', 'ok');
  }

  // ---------------------------------------------------------------------------
  // Autosave (this browser only)
  // ---------------------------------------------------------------------------

  function windowsData() {
    const out = {};
    for (const [key, id] of [['vis', 'win-vis'], ['console', 'win-console']]) {
      const el = document.getElementById(id);
      const st = el.style.display === 'none' ? { hidden: true } : UI.windowState(el);
      out[key] = st;
    }
    return out;
  }

  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }

  function saveNow() {
    try {
      const data = {
        workspace: M.workspaceToData(S.graphs, viewData()),
        selected: S.graphs.findIndex((g) => g.uid === S.selected),
        windows: windowsData(),
      };
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(data));
    } catch (err) {
      /* storage unavailable or full */
    }
  }

  function restoreWindows(w) {
    if (!w) return;
    for (const [key, id] of [['vis', 'win-vis'], ['console', 'win-console']]) {
      const el = document.getElementById(id);
      const st = w[key];
      if (!st) continue;
      if (st.hidden) el.style.display = 'none';
      else UI.applyWindowState(el, st);
    }
  }

  function restoreAutosave() {
    let data = null;
    try {
      data = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || 'null');
    } catch (err) {
      data = null;
    }
    if (!data || !data.workspace) return false;
    try {
      const parsed = M.parseFile(data.workspace);
      S.graphs = [];
      for (const g of parsed.graphs) addGraph(g, { keepPosition: true });
      const sel = parsed.graphs[data.selected];
      S.selected = sel ? sel.uid : S.graphs.length ? S.graphs[0].uid : null;
      const v = parsed.view;
      if (v && isFinite(v.x) && isFinite(v.y) && v.zoom > 0) S.view = { tx: v.x, ty: v.y, z: v.zoom };
      restoreWindows(data.windows);
      return true;
    } catch (err) {
      console.warn('could not restore the autosaved workspace', err);
      S.graphs = [];
      return false;
    }
  }

  /** Zoom 1, with the world origin in the middle of the free part of the canvas. */
  // ---------------------------------------------------------------------------
  // Night mode (View menu, or N): darker page and disks, grey or tan
  // ---------------------------------------------------------------------------

  const THEME_KEY = 'pgs-theme';
  const THEMES = ['day', 'grey', 'tan'];
  const THEME_NAMES = { day: 'Day mode', grey: 'Night mode, grey', tan: 'Night mode, tan' };
  let theme = 'day';

  function setTheme(name, quiet) {
    theme = THEMES.includes(name) ? name : 'day';
    document.body.classList.remove('theme-grey', 'theme-tan');
    if (theme !== 'day') document.body.classList.add('theme-' + theme);
    CV.setTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (e) {
      // private windows may not allow storage; the mode then lasts for this visit only
    }
    if (!quiet) status(THEME_NAMES[theme] + '.', 'ok');
  }

  function nextTheme() {
    setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]);
  }

  function restoreTheme() {
    let t = 'day';
    try {
      t = localStorage.getItem(THEME_KEY) || 'day';
    } catch (e) {
      t = 'day';
    }
    setTheme(t, true);
  }

  function resetView() {
    const c = CV.freeCentre();
    S.view.z = 1;
    S.view.tx = c[0];
    S.view.ty = c[1];
    CV.render();
  }

  function firstGraph() {
    const g = M.newGraph({ title: uniqueTitle('untitled_graph') });
    g.x = 0;
    g.y = 25;
    return addGraph(g, { keepPosition: true });
  }

  // ---------------------------------------------------------------------------
  // Examples
  // ---------------------------------------------------------------------------

  function loadExample(key) {
    const ex = PGS.examples.LIST.find((x) => x.key === key);
    if (!ex) return;
    const res = change('load ' + ex.label, () => addGraph(PGS.examples.load(key), { autoSize: true }));
    if (!res) return;
    CV.render();
    CV.ensureVisible(res);
    const note = (ex.data && ex.data.note) || ex.label + ' (' + (ex.decperm || '') + ')';
    UI.printLines([{ text: res.title + ': ' + note, kind: 'note' }]);
    status('Loaded ' + ex.label + ' as ' + res.title + '.', 'ok');
  }

  // ---------------------------------------------------------------------------
  // Menus
  // ---------------------------------------------------------------------------

  function toggleWindow(id) {
    const el = document.getElementById(id);
    el.style.display = el.style.display === 'none' ? '' : 'none';
    if (el.style.display === '') UI.bringToFront(el);
    saveSoon();
  }

  function resetWindows() {
    const vis = document.getElementById('win-vis');
    const con = document.getElementById('win-console');
    for (const el of [vis, con]) {
      el.style.display = '';
      el.classList.remove('minimised');
      el.style.right = el.style.bottom = el.style.left = el.style.top = '';
    }
    Object.assign(vis.style, { left: '12px', top: '44px', width: '250px', height: '420px' });
    Object.assign(con.style, { right: '12px', bottom: '36px', width: '560px', height: '300px' });
    saveSoon();
  }

  function graphMenu(g) {
    return [
      { head: g.title },
      { label: 'Rename', action: () => renameViaTab(g) },
      { label: 'Duplicate', action: () => duplicateGraph(g) },
      { label: 'Delete', action: () => deleteGraph(g) },
      '-',
      { label: 'Tidy layout', action: () => tidyGraph(g) },
      { label: 'Export to TikZ (console)', action: () => tikzToConsole(g) },
      { label: 'Save as file…', action: () => saveGraph(g) },
      '-',
      { label: g.show.collapsed ? 'Expand' : 'Minimise to title', action: () => toggleCollapsed(g) },
      { label: 'Hide', action: () => hideGraph(g) },
    ];
  }

  function menuItems(name) {
    const g = selectedGraph();
    const none = !g;
    const sel = g ? ' (' + g.title + ')' : '';
    const undoTop = S.undo[S.undo.length - 1];
    const redoTop = S.redo[S.redo.length - 1];
    const vis = document.getElementById('win-vis');
    const con = document.getElementById('win-console');
    switch (name) {
      case 'file':
        return [
          { label: 'New workspace', action: newWorkspace },
          { label: 'Open…', key: 'Ctrl+O', action: () => openFile('open') },
          { label: 'Import graphs from a file…', action: () => openFile('import') },
          '-',
          { label: 'Save workspace…', key: 'Ctrl+S', action: saveWorkspace },
          { label: 'Save selected graph…' + sel, disabled: none, action: () => saveGraph(g) },
          '-',
          { label: 'Export selected graph to TikZ' + sel, disabled: none, action: () => tikzToConsole(g) },
        ];
      case 'edit':
        return [
          { label: 'Undo' + (undoTop ? ': ' + undoTop.label : ''), key: 'Ctrl+Z', disabled: !undoTop, action: undo },
          { label: 'Redo' + (redoTop ? ': ' + redoTop.label : ''), key: 'Ctrl+Shift+Z', disabled: !redoTop, action: redo },
          '-',
          { label: 'New empty graph', action: () => newGraph() },
          { label: 'Duplicate selected graph' + sel, disabled: none, action: () => duplicateGraph(g) },
          { label: 'Rename selected graph' + sel, disabled: none, action: () => renameViaTab(g) },
          { label: 'Delete selected graph' + sel, disabled: none, action: () => deleteGraph(g) },
          '-',
          { label: 'Tidy layout of selected graph' + sel, disabled: none, action: () => tidyGraph(g) },
        ];
      case 'view':
        return [
          { label: 'Zoom to fit', key: 'F', action: () => CV.zoomToFit() },
          { label: 'Zoom in', key: '+', action: () => CV.zoomBy(1.25) },
          { label: 'Zoom out', key: '−', action: () => CV.zoomBy(0.8) },
          { label: 'Actual size', action: () => CV.zoomBy(1 / S.view.z) },
          '-',
          { label: (vis.style.display === 'none' ? 'Show' : 'Hide') + ' the Visibility window', action: () => toggleWindow('win-vis') },
          { label: (con.style.display === 'none' ? 'Show' : 'Hide') + ' the Console', action: () => toggleWindow('win-console') },
          { label: 'Put the windows back', action: resetWindows },
          '-',
          { label: 'Show all graphs', action: () => { S.graphs.forEach((h) => { h.show.graph = true; h.show.collapsed = false; }); showChanged(); CV.zoomToFit(); } },
          '-',
          { head: 'Background (N switches)' },
        ].concat(THEMES.map((t) => ({ label: THEME_NAMES[t], key: t === theme ? '✓' : '', action: () => setTheme(t) })));
      case 'examples':
        return [{ head: 'Worked examples from FWZ Chapter 7' }].concat(PGS.examples.LIST.map((ex) => ({ label: ex.label, action: () => loadExample(ex.key) })));
      case 'help':
        return [
          { label: 'User manual', action: () => window.open('docs/manual.html', '_blank') },
          { label: 'Mouse and keyboard', action: showControls },
          { label: 'Conventions used', action: showConventions },
          { label: 'Console commands', action: () => runCommand('help') },
          '-',
          { label: 'About', action: showAbout },
        ];
      default:
        return [];
    }
  }

  function showControls() {
    const rows = [
      ['Pan', 'drag empty space or the inside of a disk; or middle-drag; or hold Space and drag'],
      ['Zoom', 'mouse wheel or pinch; + and − keys; F fits everything on screen'],
      ['Night mode', 'N switches between day, grey and tan; or the View menu'],
      ['New graph', 'Edit > New empty graph, or right-click empty space'],
      ['Move / resize a graph', 'drag its title tab / drag the small handle at its lower right'],
      ['Rename a graph', 'click its title'],
      ['Delete, duplicate, TikZ, save', 'right-click the title tab'],
      ['Minimise / hide', 'the – and × on the tab (× only hides it: tick it in Visibility to bring it back)'],
      ['Add a boundary vertex', 'right-click the circle (labels always run clockwise from 1)'],
      ['Change the labelling', 'drag a label number around the circle (dragging 1 one step clockwise shifts every label one step clockwise)'],
      ['Add an internal vertex', 'right-click inside the disk (it is black)'],
      ['Change a vertex colour', 'click the vertex'],
      ['Add an edge', 'drag from a vertex to another vertex; let go in empty space to make a new vertex there, or on the circle to make a new boundary vertex'],
      ['Move a vertex / bend an edge', 'Shift+drag it (it is put back if edges would cross)'],
      ['Delete a vertex or edge', 'point at it and press Delete, or right-click it'],
      ['Moves (M1), (M2), (M3)', 'hold 1, 2 or 3 (or click M1/M2/M3 at the top right to stay in that mode), point at the place, click. Outlined green: will change; red: not allowed (the status bar says why)'],
      ['Undo / redo', 'Ctrl+Z / Ctrl+Shift+Z or Ctrl+Y (Cmd on a Mac)'],
      ['Save / open', 'Ctrl+S / Ctrl+O, or drop a .json file on the window'],
      ['Console', 'type a command and press Enter; ↑ and ↓ for history; Tab completes commands and graph titles'],
    ];
    UI.showModal('Mouse and keyboard', '<table>' + rows.map(([a, b]) => '<tr><td>' + a + '</td><td>' + b + '</td></tr>').join('') + '</table>');
  }

  function showConventions() {
    const html = [
      '<p>The program follows Fomin–Williams–Zelevinsky, <i>Introduction to Cluster Algebras</i>, Chapter 7 (FWZ), then Oh–Postnikov–Speyer (OPS), then Postnikov (2006).</p>',
      '<table>',
      '<tr><td>Boundary labels</td><td>1, 2, …, n clockwise around the disk (FWZ Def 7.1.1).</td></tr>',
      '<tr><td>Trips</td><td>Turn maximally right at black vertices and maximally left at white ones (FWZ Def 7.1.8).</td></tr>',
      '<tr><td>Strands</td><td>Strand <i>i</i> is the trip that <b>ends</b> at boundary vertex <i>i</i>, drawn as in OPS Def 6.2: the two strands of an edge cross at its midpoint when its ends have different colours.</td></tr>',
      '<tr><td>Decorated permutation</td><td>π(<i>i</i>) = <i>j</i> when the trip from <i>i</i> ends at <i>j</i> (FWZ Def 7.1.20). A fixed point at a white lollipop is written with an overline (typed <code>6w</code>), at a black lollipop with an underline (<code>6b</code>); OPS write col(<i>i</i>) = −1 and +1.</td></tr>',
      '<tr><td>Face labels</td><td>Target labels: <i>i</i> is in the label of a face when the face is to the left of strand <i>i</i> (OPS Def 6.5, FWZ Thm 7.13.16).</td></tr>',
      '<tr><td>Reduced</td><td>FWZ Def 7.1.6, tested with FWZ Thm 7.8.5 and Postnikov 2006 Thm 13.2; failures are reported as OPS’s strand conditions.</td></tr>',
      '<tr><td>Moves</td><td>Numbered as FWZ Def 7.1.5: (M1) square move, (M2) add or remove a bivalent vertex, (M3) contract or uncontract an edge between two vertices of the same colour.</td></tr>',
      '<tr><td>Necklace, positroid</td><td>FWZ Lemma 7.13.9 and Def 7.13.12–7.13.13 (= OPS Def 4.2).</td></tr>',
      '<tr><td>Graph from a permutation</td><td>Bridge decomposition, FWZ Def 7.10.1 and Thm 7.10.3.</td></tr>',
      '</table>',
    ].join('');
    UI.showModal('Conventions used', html);
  }

  function showAbout() {
    UI.showModal(
      'Plabic Graph Studio',
      '<p>Build, change and test plabic graphs, and export them to TikZ.</p>' +
        '<p>Everything runs in this browser page; nothing is sent anywhere. Your work is kept in this browser automatically; use File > Save workspace to keep a file.</p>' +
        '<p>Files are plain JSON (see docs/FILE_FORMAT.md), so other programs can read and write them; <code>node cli/pgs.js</code> runs the console commands on a file.</p>'
    );
  }

  // ---------------------------------------------------------------------------
  // Keyboard
  // ---------------------------------------------------------------------------

  const MODE_KEYS = { Digit1: 'M1', Digit2: 'M2', Digit3: 'M3', Numpad1: 'M1', Numpad2: 'M2', Numpad3: 'M3' };

  function isTyping(ev) {
    const t = ev.target;
    return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
  }

  function onKeyDown(ev) {
    if (isTyping(ev)) return;
    const mod = ev.ctrlKey || ev.metaKey;
    const k = ev.key;
    if (mod && (k === 'z' || k === 'Z')) {
      ev.preventDefault();
      if (ev.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && (k === 'y' || k === 'Y')) {
      ev.preventDefault();
      redo();
      return;
    }
    if (mod && (k === 's' || k === 'S')) {
      ev.preventDefault();
      saveWorkspace();
      return;
    }
    if (mod && (k === 'o' || k === 'O')) {
      ev.preventDefault();
      openFile('open');
      return;
    }
    if (mod || ev.altKey) return;
    if (MODE_KEYS[ev.code]) {
      ev.preventDefault();
      if (!ev.repeat) holdMode(MODE_KEYS[ev.code]);
      return;
    }
    if (k === 'Escape') {
      if (CV.cancelDrag()) return;
      if (UI.menuIsOpen()) {
        UI.closeMenu();
        return;
      }
      if (S.latched) {
        S.latched = null;
        updateMode();
      }
      return;
    }
    if (k === 'Delete' || k === 'Backspace') {
      if (CV.deleteHovered()) ev.preventDefault();
      return;
    }
    if (k === ' ') {
      ev.preventDefault();
      CV.setSpace(true);
      return;
    }
    if (k === 'f' || k === 'F') {
      CV.zoomToFit();
      return;
    }
    if (k === 'n' || k === 'N') {
      nextTheme();
      return;
    }
    if (k === '+' || k === '=') {
      CV.zoomBy(1.25);
      return;
    }
    if (k === '-' || k === '_') {
      CV.zoomBy(0.8);
      return;
    }
    if (k === 'Shift') CV.shiftChanged(true);
  }

  function onKeyUp(ev) {
    if (MODE_KEYS[ev.code]) releaseMode(MODE_KEYS[ev.code]);
    if (ev.key === ' ') CV.setSpace(false);
    if (ev.key === 'Shift') CV.shiftChanged(false);
  }

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------

  function welcome(restored) {
    const lines = [
      { text: 'Plabic Graph Studio. Type help for the console commands; Help > Mouse and keyboard lists the controls.', kind: 'note' },
    ];
    if (restored) lines.push({ text: 'Restored your last session (it is kept in this browser automatically). File > New workspace starts afresh.', kind: 'note' });
    else {
      lines.push({
        text: 'To build a graph: right-click its circle to add boundary vertices, right-click inside to add a black vertex, click a vertex to change its colour, and drag from one vertex to another to draw an edge. Hold 1, 2 or 3 for the moves (M1), (M2), (M3). The Examples menu has worked examples from FWZ Chapter 7.',
        kind: 'note',
      });
    }
    UI.printLines(lines);
  }

  function start() {
    CV.init(app);
    UI.initMenubar(menuItems);
    UI.makeWindow(document.getElementById('win-vis'), saveSoon);
    UI.makeWindow(document.getElementById('win-console'), saveSoon);
    UI.initConsole(app);
    document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => toggleLatched(b.dataset.mode)));
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => {
      S.held = null;
      updateMode();
      CV.setSpace(false);
    });
    const inp = fileInput();
    inp.multiple = true;
    inp.addEventListener('change', () => {
      if (inp.files && inp.files.length) readFiles(inp.files, fileMode);
    });
    document.addEventListener('dragover', (ev) => ev.preventDefault());
    document.addEventListener('drop', (ev) => {
      ev.preventDefault();
      const files = ev.dataTransfer && ev.dataTransfer.files;
      if (files && files.length) readFiles(files, 'import');
    });
    window.addEventListener('beforeunload', saveNow);

    restoreTheme();
    resetView();
    const restored = restoreAutosave();
    if (!restored) firstGraph();
    CV.render();
    UI.renderVisibility(app);
    updateStatusGraph();
    welcome(restored);
    status(restored ? 'Welcome back.' : 'Right-click the circle of untitled_graph_1 to add boundary vertices.', '');
  }

  const app = {
    S, analyse, drawCache, snapshot, restore, change, commit, undo, redo, afterChange, showChanged, viewChanged,
    status, hint, select, selectedGraph, graphByUid, setShow, setShowStrand, setShowRegion, hideGraph, toggleCollapsed,
    renameGraph, newGraph, duplicateGraph, deleteGraph, tidyGraph, graphMenu, runCommand, uniqueTitle, addGraph,
    loadText, loadExample, saveWorkspace, saveGraph, summary, env,
  };
  PGS.app = app;

  start();
})(typeof globalThis !== 'undefined' ? globalThis : this);
