# Plabic Graph Studio file format (version 1)

Graph files are plain JSON text (UTF-8, extension `.json`), so people, other
programs and other Claude threads can read and write them. The app saves them
with **File > Save workspace** and **File > Save selected graph**, and reads
them with **File > Open** or **File > Import**. The command-line tool
`cli/pgs.js` reads and writes the same files.

## A file

A file holds a list of graphs:

```json
{
  "format": "plabic-graph-studio",
  "version": 1,
  "graphs": [ GRAPH, GRAPH, ... ],
  "view": {"x": 640, "y": 380, "zoom": 1}
}
```

* `format` and `version` identify the file. They are optional when reading.
* `graphs` is the list of graphs (see below).
* `view` is optional: the app's pan and zoom when the file was saved.

A file may also be a single `GRAPH` object on its own.

## A graph

This is FWZ Figure 7.1(a) (the file `examples/fwz_fig_7_1a.json`, shortened):

```json
{
  "title": "FWZ_Fig_7.1a",
  "boundary": [
    {"id": "b1", "angle": 117},
    {"id": "b2", "angle": 62.6},
    {"id": "b3", "angle": -42.9},
    {"id": "b4", "angle": -90},
    {"id": "b5", "angle": -137}
  ],
  "vertices": [
    {"id": "v1", "colour": "white", "x": -0.252, "y": 0.588},
    {"id": "v2", "colour": "black", "x": 0.252, "y": 0.588},
    {"id": "v3", "colour": "white", "x": 0.252, "y": 0.08}
  ],
  "edges": [
    ["b1", "v1"],
    ["v1", "v2"],
    ["v2", "v3"]
  ],
  "canvas": {"x": 0, "y": 0, "r": 189},
  "show": {"edges": true, "strands": true, "faceLabels": false}
}
```

| Field | Meaning |
| --- | --- |
| `title` | The graph's name. Console commands refer to graphs by title, so titles should be different from each other (the program adds `_2`, `_3`, ... to repeated titles). |
| `boundary` | The boundary vertices **in label order** $1, 2, \dots, n$. Each entry has an `id` (any string not used by another vertex of the graph; the program writes `b1`, ..., `bn`) and an `angle` in degrees, measured anticlockwise from the positive $x$-axis as usual in maths. The labels must run **clockwise** (FWZ Def 7.1.1), so the angles decrease along the list (modulo 360). Instead of a list you may write a number, `"boundary": 6`; then the vertices are `b1`, ..., `b6`, evenly spaced, with `b1` just clockwise of the top of the circle. An entry may leave out its `angle`, and then it gets the same evenly spaced position. |
| `vertices` | The internal vertices: an `id` (any string; the app uses `v1`, `v2`, ...), a `colour` (`"white"` or `"black"`), and a position `x`, `y` inside the unit disk ($x^2 + y^2 < 1$), with $y$ pointing **up**. |
| `edges` | Each edge is a list `[u, v]` of two vertex ids, or `[u, v, bends]` where `bends` is a list of points `[[x, y], ...]` that the edge passes through on its way from `u` to `v` (straight lines in between), for example `["v2", "v3", [[0.35, 0.33]]]`. |
| `canvas` | Optional. Where the app draws the disk: centre `x`, `y` and radius `r`, in screen pixels at zoom 1. |
| `show` | Optional. The app's visibility settings for the graph (see below). |

### Rules

* Each boundary vertex is in exactly one edge (FWZ Def 7.1.1). Every internal
  vertex must be joined to the boundary by a path.
* **The drawing is the graph.** The cyclic order of the edges around each
  vertex is read off the positions and bend points, so the drawing must be
  planar: edges may not cross or touch except at their ends, and no vertex
  may lie on an edge. Files that break this are read, but the program reports
  the crossing and does not analyse the graph until it is fixed.
* Two edges between the same pair of vertices need a bend point on at least
  one of them so they do not overlap. A loop (an edge from a vertex to itself)
  needs at least two bend points.

### The `show` settings

All are optional; missing ones take the defaults in brackets.

| Key | Meaning |
| --- | --- |
| `graph` (true) | the graph is shown on the canvas |
| `collapsed` (false) | minimised to its title tab |
| `edges` (true) | edges and internal vertices are drawn |
| `strands` (true) | strands are drawn |
| `strandOff` ({}) | e.g. `{"2": true}` hides strand 2 |
| `labels` (true) | boundary labels are drawn |
| `faceLabels` (false) | face labels are drawn |
| `regions` (false) | regions are shaded |
| `regionOn` ({}) | e.g. `{"1": true, "4": true}` shades the regions to the left of strands 1 and 4 |

## Graphs without coordinates

A program that knows the combinatorics but not a drawing can leave out the
coordinates. Then **every** internal vertex lists its neighbours in clockwise
order in `around` (a neighbour joined by two edges appears twice), and the
program works out a drawing (a Tutte embedding with the boundary on the
circle). The `edges` list is still needed. This is the square graph of the
top cell of $\mathrm{Gr}(2,4)$ (the file `examples/square_no_coordinates.json`):

```json
{
  "format": "plabic-graph-studio",
  "version": 1,
  "graphs": [
    {
      "title": "square_no_coordinates",
      "boundary": 4,
      "vertices": [
        {"id": "v1", "colour": "white", "around": ["b4", "v2", "v4"]},
        {"id": "v2", "colour": "black", "around": ["b1", "v3", "v1"]},
        {"id": "v3", "colour": "white", "around": ["b2", "v4", "v2"]},
        {"id": "v4", "colour": "black", "around": ["b3", "v1", "v3"]}
      ],
      "edges": [
        ["b1", "v2"], ["b2", "v3"], ["b3", "v4"], ["b4", "v1"],
        ["v1", "v2"], ["v2", "v3"], ["v3", "v4"], ["v4", "v1"]
      ]
    }
  ]
}
```

Here `b1`, ..., `b4` sit at the top right, bottom right, bottom left and top
left. The order of a list only matters up to rotation, so
`["v2", "v4", "b4"]` means the same as `["b4", "v2", "v4"]`. When the program
saves the graph again it writes coordinates.

## Decorated permutations in text

Commands such as `graphfrom_decperm` and `necklace` take a decorated
permutation in one-line notation, for example `(3,4,5,1,2,6w)`. A fixed point
is followed by `w` for a white lollipop (written with an overline, FWZ;
$\mathrm{col}(i) = -1$ in OPS) or `b` for a black lollipop (underline;
$\mathrm{col}(i) = +1$). `\overline{6}` and `\underline{6}` are also
accepted.

## Using the files from another program

From the command line (Node.js 18 or later, no installation needed):

```
node cli/pgs.js examples/fwz_chapter7.json list
node cli/pgs.js examples/fwz_chapter7.json -e "isreduced FWZ_Fig_7.55" -e "facelabels FWZ_Fig_7.55"
node cli/pgs.js -e "graphfrom_decperm (3,4,5,1,2,6w) my_graph" -o my_graph.json
node cli/pgs.js my_graph.json tikz my_graph > my_graph.tex
```

`node cli/pgs.js --help` lists the options. With no command, `cli/pgs.js`
reads commands from standard input, one per line, like the app's console.

From JavaScript (Node.js):

```js
const PGS = require('./js/core/node.js');
const text = require('fs').readFileSync('examples/fwz_fig_7_1a.json', 'utf8');
const g = PGS.model.parseFile(text).graphs[0];
const A = PGS.analysis.analyse(g);
console.log(A.valid, A.red.reduced, PGS.perm.format(A.decperm));
console.log(PGS.analysis.labelCollection(A)); // the face labels
```

A checklist for writing a file by hand or from another program:

1. Boundary vertices in label order, angles decreasing (clockwise).
2. Internal vertex ids different from the boundary ids; colours `white` or `black`.
3. One edge at each boundary vertex.
4. Either coordinates for every internal vertex and no crossing edges, or
   `around` lists for every internal vertex.
5. Check it with `node cli/pgs.js FILE.json list`.
