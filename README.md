# Plabic Graph Studio

A program for building plabic graphs, changing them with the moves (M1),
(M2), (M3), testing them (reducedness, decorated permutation, Grassmann
necklace, positroid, face labels, move and strong equivalence), saving and
loading them as files, and exporting them as TikZ code for Overleaf.

It follows Fomin–Williams–Zelevinsky, *Introduction to Cluster Algebras*,
Chapter 7 (FWZ) first, then Oh–Postnikov–Speyer (OPS), then Postnikov (2006).
The manual lists the conventions and where each one comes from.

![The main window](docs/img/overview.png)

## Running it

Nothing to install. Download the repository (green **Code** button, then
**Download ZIP**), unzip it, and double-click `index.html`. It opens in your
web browser (Chrome, Edge, Firefox or Safari) and works without an internet
connection. Your work is kept in the browser between visits; **File > Save
workspace** writes it to a `.json` file.

## Documentation

- [User manual](docs/MANUAL.md), also in the program under **Help > User manual**.
- [File format](docs/FILE_FORMAT.md): graph files are plain JSON, so other
  programs (and other Claude threads) can read and write them.

## Command line

With Node.js 18 or later, the console commands also run in a terminal on the
same files:

```
node cli/pgs.js examples/fwz_chapter7.json list
node cli/pgs.js examples/fwz_chapter7.json isreduced FWZ_Fig_7.55
node cli/pgs.js -e "graphfrom_decperm (3,4,5,1,2,6w) my_graph" -o my_graph.json
node cli/pgs.js my_graph.json tikz my_graph > my_graph.tex
```

`node cli/pgs.js --help` lists the options.

## For developers

There is no build step: the browser loads the files in `js/` with plain
`<script>` tags, and Node loads the same files through `js/core/node.js`.

| Folder | Contents |
| --- | --- |
| `js/core/` | The mathematics, with no browser code: drawings and files (`model.js`), trips, strands, reducedness and face labels (`analysis.js`, `comb.js`), decorated permutations, necklaces, positroids (`perm.js`), the moves (`moves.js`), bridge decompositions (`bridge.js`), layout (`layout.js`), TikZ (`tikz.js`) and the console commands (`commands.js`). |
| `js/ui/` | The browser program: canvas, windows, menus, console. |
| `cli/` | The command-line tool. |
| `examples/` | The built-in examples as files (rewrite with `node tools/make-examples.js`). |
| `docs/` | The manual and file format in Markdown, and the HTML pages built from them with `node tools/build-manual.js`. |
| `tests/` | Automated tests: `npm test` (or `node --test`). |
