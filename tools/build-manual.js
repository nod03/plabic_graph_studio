#!/usr/bin/env node
/*
 * Turn docs/MANUAL.md and docs/FILE_FORMAT.md into docs/manual.html and
 * docs/file_format.html (opened by Help > User manual). Run after editing
 * the Markdown: node tools/build-manual.js
 *
 * A small Markdown converter for the features these files use: headings,
 * paragraphs, nested lists, tables, code blocks, inline code, bold, italics,
 * links, images and $...$ maths (typeset with KaTeX when the page is online;
 * a plain-text version is shown otherwise).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const DOCS = path.join(__dirname, '..', 'docs');
const PAGES = [
  { src: 'MANUAL.md', out: 'manual.html', title: 'Plabic Graph Studio: user manual' },
  { src: 'FILE_FORMAT.md', out: 'file_format.html', title: 'Plabic Graph Studio file format' },
];
const LINKS = { 'MANUAL.md': 'manual.html', 'FILE_FORMAT.md': 'file_format.html' };

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Width in pixels of a PNG file (from its IHDR header), or 0 if it cannot be read. */
function pngWidth(file) {
  try {
    const head = Buffer.alloc(24);
    const fd = fs.openSync(file, 'r');
    fs.readSync(fd, head, 0, 24, 0);
    fs.closeSync(fd);
    return head.toString('ascii', 12, 16) === 'IHDR' ? head.readUInt32BE(16) : 0;
  } catch (e) {
    return 0;
  }
}

function slug(s) {
  return s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Rough plain-text version of a little LaTeX, shown if KaTeX cannot load. */
function plainMath(tex) {
  let s = tex;
  const rep = [
    [/\\widetilde\{\\pi\}/g, 'π̃'], [/\\overline\{(\w+)\}/g, (m, x) => x.split('').map((c) => c + '̅').join('')],
    [/\\underline\{(\w+)\}/g, (m, x) => x.split('').map((c) => c + '̲').join('')],
    [/\\mathrm\{([^}]*)\}/g, '$1'], [/\\mathcal\{([^}]*)\}/g, '$1'], [/\\lbrace/g, '{'], [/\\rbrace/g, '}'],
    [/\\dots/g, '…'], [/\\ell/g, 'ℓ'], [/\\pi/g, 'π'], [/\\lt/g, '<'], [/\\gt/g, '>'], [/\\vert/g, '|'],
    [/\^\{([^}]*)\}/g, '^$1'], [/_\{([^}]*)\}/g, '_$1'], [/\\,/g, ' '], [/\\([a-zA-Z]+)/g, '$1'], [/[{}]/g, ''],
  ];
  for (const [a, b] of rep) s = s.replace(a, b);
  return s;
}

function inline(s) {
  const store = [];
  const keep = (html) => {
    store.push(html);
    return '\u0000' + (store.length - 1) + '\u0000';
  };
  s = s.replace(/`([^`]+)`/g, (m, c) => keep('<code>' + esc(c) + '</code>'));
  s = s.replace(/\$([^$]+)\$/g, (m, c) => keep('<span class="math" data-tex="' + esc(c) + '">' + esc(plainMath(c)) + '</span>'));
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, alt, src) => {
    const w = pngWidth(path.join(DOCS, src));
    // the screenshots are taken at twice the screen resolution, so show them at half their pixel width
    return keep('<img alt="' + alt + '" src="' + src + '"' + (w ? ' width="' + Math.round(w / 2) + '"' : '') + '>');
  });
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, t, href) => keep('<a href="' + (LINKS[href] || href) + '">' + t + '</a>'));
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*\s][^*]*)\*/g, '<em>$1</em>');
  for (let k = 0; k < 3; k++) s = s.replace(/\u0000(\d+)\u0000/g, (m, j) => store[+j]);
  return s;
}

const indentOf = (l) => /^\s*/.exec(l)[0].length;
const LIST_RE = /^(\s*)([*-]|\d+\.)\s+(.*)$/;

function isBlockStart(l) {
  return /^```/.test(l) || /^#{1,6} /.test(l) || /^\|/.test(l) || LIST_RE.test(l);
}

function convert(md) {
  const lines = md.split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const code = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i++;
      out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
      continue;
    }
    const h = /^(#{1,6}) (.*)$/.exec(line);
    if (h) {
      const n = h[1].length;
      const html = inline(h[2]);
      out.push('<h' + n + ' id="' + slug(h[2].replace(/^\d+\.\s*/, '')) + '">' + html + '</h' + n + '>');
      i++;
      continue;
    }
    if (/^\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      let t = '<table>';
      if (head.some((c) => c)) t += '<thead><tr>' + head.map((c) => '<th>' + inline(c) + '</th>').join('') + '</tr></thead>';
      t += '<tbody>' + body.map((r) => '<tr>' + r.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
      out.push(t);
      continue;
    }
    if (LIST_RE.test(line)) {
      const res = parseList(lines, i);
      out.push(res.html);
      i = res.next;
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) para.push(lines[i++].trim());
    const html = inline(para.join(' '));
    out.push(/^<img [^>]*>$/.test(html) ? '<figure>' + html + '</figure>' : '<p>' + html + '</p>');
  }
  return out.join('\n');
}

function parseList(lines, start) {
  const m0 = LIST_RE.exec(lines[start]);
  const ind = m0[1].length;
  const ordered = /\d/.test(m0[2]);
  const items = [];
  let i = start;
  while (i < lines.length) {
    const l = lines[i];
    const m = LIST_RE.exec(l);
    if (m && m[1].length === ind) {
      items.push([m[3]]);
      i++;
      continue;
    }
    if (!l.trim()) {
      const nx = lines[i + 1];
      const nm = nx !== undefined ? LIST_RE.exec(nx) : null;
      if (nx !== undefined && nx.trim() && (indentOf(nx) > ind || (nm && nm[1].length === ind))) {
        items[items.length - 1].push('');
        i++;
        continue;
      }
      break;
    }
    if (indentOf(l) > ind) {
      items[items.length - 1].push(l);
      i++;
      continue;
    }
    break;
  }
  const tag = ordered ? 'ol' : 'ul';
  return { html: '<' + tag + '>' + items.map((it) => '<li>' + renderItem(it) + '</li>').join('\n') + '</' + tag + '>', next: i };
}

function renderItem(item) {
  const rest = item.slice(1);
  const inds = rest.filter((l) => l.trim()).map(indentOf);
  const minInd = inds.length ? Math.min(...inds) : 0;
  const ded = rest.map((l) => l.slice(minInd));
  const text = [item[0]];
  let k = 0;
  while (k < ded.length && ded[k].trim() && !LIST_RE.test(ded[k])) text.push(ded[k++].trim());
  let html = inline(text.join(' '));
  if (k < ded.length) html += convert(ded.slice(k).join('\n'));
  return html;
}

/** Make the Contents list of the manual link to the sections. */
function linkContents(html) {
  return html.replace(/(<h2 id="contents">Contents<\/h2>\s*<ol>)([\s\S]*?)(<\/ol>)/, (m, a, list, c) => {
    return a + list.replace(/<li>([^<]+)<\/li>/g, (mm, t) => '<li><a href="#' + slug(t) + '">' + t + '</a></li>') + c;
  });
}

const CSS = `
:root { --bg: #ffffff; --text: #1f1f1f; --muted: #5f5f5a; --line: #dcdcd6; --code: #f4f4f1; --accent: #2f6fdb; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #161616; --text: #e8e8e4; --muted: #a5a5a0; --line: #3a3a37; --code: #222220; --accent: #7fb3ff; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 860px; margin: 0 auto; padding: 24px 16px 80px; }
h1 { font-size: 30px; line-height: 1.2; margin: 16px 0 12px; }
h2 { font-size: 22px; margin: 40px 0 10px; padding-top: 8px; border-top: 1px solid var(--line); }
h3 { font-size: 18px; margin: 28px 0 8px; }
a { color: var(--accent); }
code { font: 14px ui-monospace, "SF Mono", Menlo, Consolas, monospace; background: var(--code); padding: 1px 4px; border-radius: 4px; }
pre { background: var(--code); padding: 12px 14px; border-radius: 6px; overflow-x: auto; }
pre code { padding: 0; background: none; }
table { border-collapse: collapse; margin: 12px 0; width: 100%; display: block; overflow-x: auto; }
th, td { border: 1px solid var(--line); padding: 6px 10px; text-align: left; vertical-align: top; }
th { background: var(--code); }
td:first-child { white-space: nowrap; }
figure { margin: 18px 0; }
img { max-width: 100%; height: auto; border: 1px solid var(--line); border-radius: 6px; }
li { margin: 4px 0; }
.top { font-size: 14px; color: var(--muted); }
`;

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${CSS}</style>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
</head>
<body>
<main>
<p class="top"><a href="manual.html">User manual</a> · <a href="file_format.html">File format</a> · <a href="../index.html">Open the program</a></p>
${body}
</main>
<script src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js"></script>
<script>
  // typeset the maths if KaTeX loaded (it needs an internet connection); otherwise the plain text stays
  if (window.katex) {
    document.querySelectorAll('.math').forEach(function (el) {
      try { katex.render(el.getAttribute('data-tex'), el, { throwOnError: false }); } catch (e) {}
    });
  }
</script>
</body>
</html>
`;
}

for (const p of PAGES) {
  const md = fs.readFileSync(path.join(DOCS, p.src), 'utf8');
  let html = convert(md);
  html = linkContents(html);
  fs.writeFileSync(path.join(DOCS, p.out), page(p.title, html));
  console.log('wrote docs/' + p.out);
}
