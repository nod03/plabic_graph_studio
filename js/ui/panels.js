/*
 * Floating windows, menus, the visibility panel, the console and dialogs.
 */
(function (root) {
  'use strict';
  const PGS = root.PGS;
  const UI = (PGS.ui = PGS.ui || {});
  const U = PGS.util;

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---------------------------------------------------------------------------
  // Floating windows
  // ---------------------------------------------------------------------------

  let zTop = 30;

  function bringToFront(el) {
    el.style.zIndex = String(++zTop);
  }

  function makeWindow(el, onChange) {
    const title = el.querySelector('.win-title');
    let drag = null;
    title.addEventListener('pointerdown', (ev) => {
      if (ev.target.classList.contains('win-btn')) return;
      bringToFront(el);
      const r = el.getBoundingClientRect();
      drag = { dx: ev.clientX - r.left, dy: ev.clientY - r.top };
      title.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    title.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const x = clamp(ev.clientX - drag.dx, 0, window.innerWidth - 80);
      const y = clamp(ev.clientY - drag.dy, 32, window.innerHeight - 50);
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    });
    const end = () => {
      if (drag) {
        drag = null;
        if (onChange) onChange();
      }
    };
    title.addEventListener('pointerup', end);
    title.addEventListener('pointercancel', end);
    el.querySelector('.win-btn[data-act=min]').addEventListener('click', () => {
      el.classList.toggle('minimised');
      if (onChange) onChange();
    });
    el.addEventListener('pointerdown', () => bringToFront(el));
    if (window.ResizeObserver) new ResizeObserver(() => onChange && onChange()).observe(el);
  }

  function windowState(el) {
    const r = el.getBoundingClientRect();
    const min = el.classList.contains('minimised');
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: min ? null : Math.round(r.height), min };
  }

  function applyWindowState(el, st) {
    if (!st) return;
    const w = clamp(st.w || 250, 180, window.innerWidth - 20);
    el.style.width = w + 'px';
    if (st.h) el.style.height = clamp(st.h, 60, window.innerHeight - 80) + 'px';
    el.style.left = clamp(st.x, 0, Math.max(0, window.innerWidth - 100)) + 'px';
    el.style.top = clamp(st.y, 32, Math.max(32, window.innerHeight - 60)) + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.classList.toggle('minimised', !!st.min);
  }

  // ---------------------------------------------------------------------------
  // Menus
  // ---------------------------------------------------------------------------

  let openMenu = null;

  /** items: [{label, key, action, disabled}] | '-' | {head} */
  function showMenu(items, x, y, anchor) {
    closeMenu();
    const m = document.createElement('div');
    m.className = 'dropdown';
    for (const it of items) {
      if (it === '-') {
        m.appendChild(div('sep'));
        continue;
      }
      if (it.head) {
        const h = div('head');
        h.textContent = it.head;
        m.appendChild(h);
        continue;
      }
      const row = div('item' + (it.disabled ? ' disabled' : ''));
      const l = document.createElement('span');
      l.textContent = it.label;
      row.appendChild(l);
      if (it.key) {
        const k = document.createElement('span');
        k.className = 'key';
        k.textContent = it.key;
        row.appendChild(k);
      }
      row.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (it.disabled) return;
        closeMenu();
        it.action();
      });
      m.appendChild(row);
    }
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = clamp(x, 0, window.innerWidth - r.width - 4) + 'px';
    m.style.top = clamp(y, 0, window.innerHeight - r.height - 4) + 'px';
    openMenu = { el: m, anchor };
    if (anchor) anchor.classList.add('open');
  }

  function closeMenu() {
    if (!openMenu) return;
    openMenu.el.remove();
    if (openMenu.anchor) openMenu.anchor.classList.remove('open');
    openMenu = null;
  }

  function menuIsOpen() {
    return !!openMenu;
  }

  document.addEventListener(
    'pointerdown',
    (ev) => {
      if (!openMenu) return;
      if (openMenu.el.contains(ev.target)) return;
      if (openMenu.anchor && openMenu.anchor.contains(ev.target)) return;
      closeMenu();
    },
    true
  );

  function initMenubar(getItems) {
    const buttons = document.querySelectorAll('.menu-button');
    const open = (btn) => {
      const r = btn.getBoundingClientRect();
      showMenu(getItems(btn.dataset.menu), r.left, r.bottom, btn);
    };
    buttons.forEach((btn) => {
      btn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        if (openMenu && openMenu.anchor === btn) closeMenu();
        else open(btn);
      });
      btn.addEventListener('pointerenter', () => {
        if (openMenu && openMenu.anchor && openMenu.anchor !== btn && openMenu.anchor.classList.contains('menu-button')) open(btn);
      });
    });
  }

  function div(cls) {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    return d;
  }

  // ---------------------------------------------------------------------------
  // Visibility panel
  // ---------------------------------------------------------------------------

  function renderVisibility(app) {
    const body = document.getElementById('vis-body');
    const scroll = body.scrollTop;
    body.innerHTML = '';
    const graphs = app.S.graphs;
    if (!graphs.length) {
      const e = div('vis-empty');
      e.textContent = 'No graphs. Use Edit > New empty graph.';
      body.appendChild(e);
      return;
    }
    for (const g of graphs) {
      const sh = g.show;
      const b = PGS.model.boundaryOrder(g).length;
      const wrap = div('vis-graph');
      const head = row(wrap, {
        cls: 'graph-row' + (app.S.selected === g.uid ? ' selected' : ''),
        twisty: sh.open.graph ? '▾' : '▸',
        onTwisty: () => toggleOpen(app, g, 'graph'),
        checked: sh.graph,
        onCheck: (v) => app.setShow(g, 'graph', v),
        label: g.title,
        title: 'Show or hide ' + g.title + ' on the canvas (click the name to select it)',
      });
      head.querySelector('.name').addEventListener('click', () => app.select(g, true));
      if (sh.open.graph) {
        const sub = div('vis-sub');
        row(sub, { checked: sh.edges, onCheck: (v) => app.setShow(g, 'edges', v), label: 'edges' });
        row(sub, {
          twisty: b ? (sh.open.strands ? '▾' : '▸') : null,
          onTwisty: () => toggleOpen(app, g, 'strands'),
          checked: sh.strands,
          onCheck: (v) => app.setShow(g, 'strands', v),
          label: 'strands',
        });
        if (sh.open.strands) {
          const s2 = div('vis-sub');
          for (let i = 1; i <= b; i++) {
            row(s2, {
              checked: !sh.strandOff[i],
              onCheck: (v) => app.setShowStrand(g, i, v),
              label: 'strand ' + i,
              swatch: U.strandColour(i),
              title: 'strand ' + i + ' is the strand that ends at boundary vertex ' + i,
            });
          }
          sub.appendChild(s2);
        }
        row(sub, { checked: sh.labels, onCheck: (v) => app.setShow(g, 'labels', v), label: 'boundary vertex labels' });
        row(sub, { checked: sh.faceLabels, onCheck: (v) => app.setShow(g, 'faceLabels', v), label: 'face labels' });
        row(sub, {
          twisty: b ? (sh.open.regions ? '▾' : '▸') : null,
          onTwisty: () => toggleOpen(app, g, 'regions'),
          checked: sh.regions,
          onCheck: (v) => app.setShow(g, 'regions', v),
          label: 'regions',
        });
        if (sh.open.regions) {
          const s3 = div('vis-sub');
          for (let i = 1; i <= b; i++) {
            row(s3, {
              checked: !!sh.regionOn[i],
              onCheck: (v) => app.setShowRegion(g, i, v),
              label: 'left of strand ' + i,
              swatch: U.strandColour(i),
            });
          }
          sub.appendChild(s3);
        }
        wrap.appendChild(sub);
      }
      body.appendChild(wrap);
    }
    body.scrollTop = scroll;
  }

  function toggleOpen(app, g, key) {
    g.show.open[key] = !g.show.open[key];
    app.showChanged();
  }

  function row(parent, o) {
    const r = div('vis-row' + (o.cls ? ' ' + o.cls : ''));
    const t = document.createElement('span');
    t.className = 'twisty' + (o.twisty ? '' : ' empty');
    t.textContent = o.twisty || '';
    if (o.twisty) t.addEventListener('click', o.onTwisty);
    r.appendChild(t);
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!o.checked;
    cb.addEventListener('change', () => o.onCheck(cb.checked));
    r.appendChild(cb);
    if (o.swatch) {
      const s = document.createElement('span');
      s.className = 'swatch';
      s.style.background = o.swatch;
      r.appendChild(s);
    }
    const n = document.createElement('span');
    n.className = 'name';
    n.textContent = o.label;
    if (o.title) r.title = o.title;
    r.appendChild(n);
    parent.appendChild(r);
    return r;
  }

  // ---------------------------------------------------------------------------
  // Console
  // ---------------------------------------------------------------------------

  const Con = { history: [], hpos: 0 };

  function initConsole(app) {
    const inp = document.getElementById('console-in');
    Con.out = document.getElementById('console-out');
    try {
      Con.history = JSON.parse(localStorage.getItem('pgs-console-history') || '[]');
    } catch (err) {
      Con.history = [];
    }
    Con.hpos = Con.history.length;
    inp.addEventListener('keydown', (ev) => {
      // with an empty input line, Ctrl+Z / Ctrl+Y undo and redo graph changes
      if ((ev.ctrlKey || ev.metaKey) && !inp.value && /^[zy]$/i.test(ev.key)) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.key.toLowerCase() === 'y' || ev.shiftKey) app.redo();
        else app.undo();
        return;
      }
      if (ev.key === 'Escape') {
        inp.blur();
        ev.stopPropagation();
        return;
      }
      if (ev.key === 'Enter') {
        const line = inp.value;
        inp.value = '';
        if (!line.trim()) return;
        Con.history.push(line);
        if (Con.history.length > 200) Con.history.shift();
        Con.hpos = Con.history.length;
        try {
          localStorage.setItem('pgs-console-history', JSON.stringify(Con.history));
        } catch (err) {
          /* ignore */
        }
        app.runCommand(line);
      } else if (ev.key === 'ArrowUp') {
        if (Con.hpos > 0) inp.value = Con.history[--Con.hpos];
        ev.preventDefault();
      } else if (ev.key === 'ArrowDown') {
        if (Con.hpos < Con.history.length - 1) inp.value = Con.history[++Con.hpos];
        else {
          Con.hpos = Con.history.length;
          inp.value = '';
        }
        ev.preventDefault();
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        complete(app, inp);
      }
      ev.stopPropagation();
    });
    inp.addEventListener('keyup', (ev) => ev.stopPropagation());
  }

  function complete(app, inp) {
    const v = inp.value;
    const parts = v.split(/\s+/);
    const last = parts[parts.length - 1];
    const pool = parts.length === 1 ? PGS.commands.commandNames() : app.S.graphs.map((g) => g.title);
    const hits = pool.filter((x) => x.toLowerCase().startsWith(last.toLowerCase()));
    if (!hits.length) return;
    let common = hits[0];
    for (const h of hits) while (!h.toLowerCase().startsWith(common.toLowerCase())) common = common.slice(0, -1);
    const done = hits.length === 1 ? hits[0] + ' ' : common;
    parts[parts.length - 1] = done;
    inp.value = parts.join(' ');
    if (hits.length > 1) printLines([{ text: hits.join('   '), kind: 'note' }]);
  }

  /**
   * Put text into an element, drawing fixed points of decorated permutations
   * (digits followed by a combining overline U+0305 or low line U+0332, as
   * PGS.perm.format writes them) with a CSS overline or underline. Many fonts
   * place the combining marks badly. The marks stay in the text, invisible,
   * so copying still gives the decorated value.
   */
  const DECOR_RE = /((?:[0-9]̅)+)|((?:[0-9]̲)+)/g;

  function setRichText(el, text) {
    el.textContent = '';
    let last = 0;
    let m;
    DECOR_RE.lastIndex = 0;
    while ((m = DECOR_RE.exec(text))) {
      if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
      const s = document.createElement('span');
      s.className = m[1] ? 'dec-over' : 'dec-under';
      const mark = m[1] ? '̅' : '̲';
      for (const ch of m[0]) {
        if (ch === mark) {
          const k = document.createElement('span');
          k.className = 'dec-mark';
          k.textContent = ch;
          s.appendChild(k);
        } else s.appendChild(document.createTextNode(ch));
      }
      el.appendChild(s);
      last = m.index + m[0].length;
    }
    if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
  }

  function printCommand(text) {
    const d = div('cmd');
    d.textContent = '> ' + text;
    Con.out.appendChild(d);
    scrollConsole();
  }

  function printLines(lines) {
    for (const l of lines) {
      if (l.kind === 'code') {
        const pre = document.createElement('pre');
        pre.className = 'code-block';
        const btn = document.createElement('button');
        btn.className = 'copy-btn';
        btn.textContent = 'Copy';
        btn.addEventListener('click', () => copyText(l.text, btn));
        pre.appendChild(btn);
        const code = document.createElement('code');
        code.textContent = l.text;
        pre.appendChild(code);
        Con.out.appendChild(pre);
      } else {
        const d = div(l.kind && l.kind !== 'out' ? l.kind : '');
        setRichText(d, (l.kind === 'latex' ? 'LaTeX: ' : '') + l.text);
        Con.out.appendChild(d);
      }
    }
    scrollConsole();
  }

  function clearConsole() {
    Con.out.innerHTML = '';
  }

  function scrollConsole() {
    Con.out.scrollTop = Con.out.scrollHeight;
  }

  function copyText(text, btn) {
    const done = () => {
      if (btn) {
        btn.textContent = 'Copied';
        setTimeout(() => (btn.textContent = 'Copy'), 1200);
      }
    };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        done();
      } catch (err) {
        /* ignore */
      }
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }

  // ---------------------------------------------------------------------------
  // Dialogs
  // ---------------------------------------------------------------------------

  function showModal(title, html) {
    const back = div('modal-back');
    const m = div('modal');
    const h = document.createElement('h2');
    h.textContent = title;
    m.appendChild(h);
    const body = div('');
    body.innerHTML = html;
    m.appendChild(body);
    const cr = div('close-row');
    const btn = document.createElement('button');
    btn.textContent = 'Close';
    cr.appendChild(btn);
    m.appendChild(cr);
    back.appendChild(m);
    const close = () => back.remove();
    btn.addEventListener('click', close);
    back.addEventListener('pointerdown', (ev) => {
      if (ev.target === back) close();
    });
    document.addEventListener('keydown', function esc(ev) {
      if (ev.key === 'Escape') {
        close();
        document.removeEventListener('keydown', esc);
      }
    });
    document.body.appendChild(back);
  }

  Object.assign(UI, {
    makeWindow, windowState, applyWindowState, bringToFront, showMenu, closeMenu, menuIsOpen, initMenubar,
    renderVisibility, initConsole, printCommand, printLines, clearConsole, copyText, showModal, setRichText,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
