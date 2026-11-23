# Plabic Graph Studio: user manual

Plabic Graph Studio is for building plabic graphs quickly, changing them with
the moves (M1), (M2), (M3), testing them (reducedness, decorated permutation,
Grassmann necklace, positroid, face labels, equivalence), saving and loading
them, and exporting them as TikZ code for Overleaf.

It follows the conventions of Fomin–Williams–Zelevinsky, *Introduction to
Cluster Algebras*, Chapter 7 (FWZ) first, then Oh–Postnikov–Speyer (OPS), then
Postnikov (2006). Section 10 lists them.

![The main window](img/overview.png)

## Contents

1. Starting the program
2. The screen
3. Building a graph
4. Strands, face labels and regions
5. The moves (M1), (M2), (M3)
6. The console
7. A graph from a decorated permutation
8. Saving, opening and sharing files
9. TikZ for Overleaf
10. Conventions and sources
11. Mouse and keyboard
12. When something does not work

## 1. Starting the program

There is nothing to install. Open the folder `plabic_graph_studio` and
double-click `index.html`. It opens in your web browser (Chrome, Edge,
Firefox or Safari) and works without an internet connection.

* Your work is kept **in this browser** automatically: close the tab and open
  `index.html` again, and your graphs are still there. **File > New workspace**
  starts afresh (and Ctrl+Z brings the old workspace back).
* To keep a copy, or to move graphs to another computer, use
  **File > Save workspace** (Ctrl+S). This makes a `.json` file (section 8).
* On a Mac, use Cmd wherever this manual says Ctrl.

If you received the program as a GitHub repository, download it with the
green **Code** button, then **Download ZIP**, unzip it, and double-click
`index.html`.

## 2. The screen

* **Menu bar** (top): File, Edit, View, Examples, Help. On the right are the
  three mode buttons **1 · M1**, **2 · M2**, **3 · M3** (section 5).
* **Canvas** (middle): your graphs, each in its own disk with a **title tab**
  above it. Drag empty space to pan, and use the mouse wheel (or pinch on a
  trackpad) to zoom. The selected graph has a blue tab.
* **Visibility** window (left): one entry per graph, with tick boxes for
  edges, strands (and each strand separately), boundary labels, face labels
  and regions. Click a graph's name to select it and bring it into view.
* **Console** (bottom right, black): type commands such as
  `isreduced untitled_graph_1` (section 6). Output can be copied.
* **Status bar** (bottom): on the left, what the last action did, or what the
  mouse is pointing at; on the right, a summary of the selected graph (number
  of boundary vertices and faces, whether it is reduced, its decorated
  permutation).

The two windows can be dragged by their title bars, resized from their
bottom-right corners, and minimised with **–**. **View** can hide them or put
them back.

**Night mode.** Press N, or choose it at the bottom of the **View** menu, to
darken the page and the disks to grey; press N again for tan, and once more
to go back to day mode. Edges, vertices and strands keep their colours, and
TikZ exports are not affected. The program remembers your choice.

## 3. Building a graph

**Edit > New empty graph** (or right-click empty canvas) adds an empty disk
called `untitled_graph_1`, `untitled_graph_2`, ... When the program starts
for the first time there is already one.

1. **Boundary vertices.** Right-click the circle where you want one. Labels
   always run clockwise $1, 2, \dots, n$ (FWZ Def 7.1.1): if you add a vertex
   between 2 and 3 it becomes 3, and the later labels move up by one.
2. **Change the labelling.** Drag a label number around the circle. Dragging
   1 one step clockwise (to where 2 was) moves every label one step clockwise.
   Or right-click a boundary vertex and choose **Make this vertex label 1**.
3. **Internal vertices.** Right-click inside the disk. New vertices are black;
   **click** a vertex to switch between black and white.
4. **Edges.** Press on a vertex, drag to another vertex, and let go.
   * Let go on empty space inside the disk to make a new black vertex there,
     joined to the first one.
   * Let go on the circle to make a new boundary vertex there, joined to the
     first one.
   * A boundary vertex has exactly one edge, so a second edge to it is refused.
   * If a straight edge would cross another edge, the program bends it once to
     go around. If that is not possible it refuses, and the status bar says
     why; draw the edge to an empty spot first, or move things out of the way.
5. **Move a vertex**: Shift+drag it. Boundary vertices slide along the circle
   but cannot pass their neighbours. If edges would cross, the vertex is put
   back.
6. **Bend an edge**: Shift+drag it. This adds a bend point; Shift+drag a bend
   point to move it. Right-click the edge and choose **Straighten edge** to
   remove the bends.
7. **Delete**: point at a vertex or edge and press Delete (or Backspace), or
   right-click it. Deleting a vertex deletes its edges.

Ctrl+Z undoes and Ctrl+Shift+Z (or Ctrl+Y) redoes any change, including moves
and deletions.

**The drawing is the graph.** The program reads the cyclic order of the edges
around each vertex from the picture, exactly as you see it. While the graph is
incomplete, the status bar says what is missing, for example "boundary vertex
3 has no edge", and the vertices or edges concerned are ringed in orange (red
for edges that cross). Strands are drawn as soon as the picture can be read,
even before the graph is complete.

**Graphs as objects.** Drag a graph by its title tab. Click the title to
rename the graph (press Enter to keep the new name, Esc to cancel). Drag the
small striped handle at the lower right of the selected graph to resize it.
The **–** on the tab minimises the graph to its tab, and **×** hides it (tick
it in the Visibility window to show it again). Right-click the tab for
**Rename**, **Duplicate**, **Delete**, **Tidy layout**, **Export to TikZ** and
**Save as file**.

**Tidy layout** redraws the graph with straight edges, evenly spread out,
keeping the boundary vertices where they are. It never changes the plabic
graph itself, only the picture.

The **Examples** menu has the worked examples of FWZ Chapter 7 (Figures
7.1(a), 7.1(b) = 7.6 (left), 7.6 (right), 7.55), the square graph of the top
cell of $\mathrm{Gr}(2,4)$, and the top cell of $\mathrm{Gr}(3,6)$.

## 4. Strands, face labels and regions

**Strands** are on by default, each in its own colour (the colour next to
"strand $i$" in the Visibility window). Strand $i$ is the trip that **ends**
at boundary vertex $i$, and its arrowhead sits there. Trips turn
maximally right at black vertices and maximally left at white ones (FWZ Def
7.1.8). They are drawn as in OPS Def 6.2: the two strands along an edge cross
at its midpoint when its ends have different colours, and run side by side
when its ends have the same colour. A closed strand (a roundtrip, which only
happens in non-reduced graphs) is drawn grey and dashed.

Untick **strands** to hide all of them, or open the list (the small triangle)
to hide single strands.

**Face labels** (off by default) are the target labels: $i$ is in the label
of a face when the face lies to the left of strand $i$ (OPS Def 6.5, FWZ Thm
7.13.16). A label such as `146` means $\lbrace 1,4,6 \rbrace$; when there are
10 or more boundary vertices labels are written with braces, like `{1,4,10}`.

**Regions** (off by default): tick **regions**, open its list, and tick
"left of strand $i$" for the strands you want. Each region is shaded in its
strand's colour, and where several regions overlap the colours alternate in
stripes.

* With **edges** shown, a region is the union of the faces to the left of the
  strand, so it is bounded by the edges the strand follows.
* With **edges** hidden, the region is bounded by the strand itself, as in a
  Postnikov diagram.

![Regions to the left of strands 1 and 4, edges hidden](img/regions.png)

## 5. The moves (M1), (M2), (M3)

The moves are those of FWZ Def 7.1.5. **Hold** the key 1, 2 or 3 and point at
the graph: what the move would change is outlined, **green** if the move is
possible and **red** if not (the status bar then says why). **Click** to make
the move. Let go of the key to leave the mode. To stay in a mode without
holding a key, click **1 · M1**, **2 · M2** or **3 · M3** at the top right
(click again, or press Esc, to leave).

* **(M1) square move.** Point inside a square face. If its four vertices are
  trivalent and alternate in colour, clicking swaps all four colours.
* **(M2) bivalent vertices.** Point at a vertex with two edges and click to
  remove it (its two edges become one). Point at an edge and click to insert a
  bivalent black vertex there; Shift+click inserts a white one.
* **(M3) contracting and uncontracting.** Point at an edge whose ends are
  internal vertices of the same colour and click to contract it. Point next to
  an internal vertex to split it in two: the edges on the side you point to go
  to the new vertex (they are outlined, and the new vertex is shown faintly);
  move around the vertex to choose other edges, then click.

![Hovering in (M1) mode over the square face](img/move.png)

The moves can also be found by right-clicking a vertex or an edge.

A move is refused when the current picture has no room for it, for example
when contracting an edge would make other edges cross. Move vertices (Shift+
drag) or use **Tidy layout**, then try again.

## 6. The console

Type a command in the console and press Enter. ↑ and ↓ bring back earlier
commands, and Tab completes command names and graph titles. When you leave
out the graph, the selected graph is used. Titles with spaces go in quotes:
`isreduced "my graph"`.

Most answers also come as a line marked `LaTeX:` that you can paste into your
notes, for example `$\widetilde{\pi}_G = (3,4,5,1,2,\overline{6})$`. TikZ
code comes in a box with a **Copy** button.

| Command | What it gives |
| --- | --- |
| `isreduced G` | Whether $G$ is reduced. If not, every failure is reported as one of OPS's three strand conditions (OPS p. 11): (1) no strand is a closed loop, (2) no strand passes through itself, except a fixed point at a lollipop, (3) no two strands cross twice in the same order. It names the strands and the edges where it happens. |
| `decperm G` | The decorated trip permutation $\widetilde{\pi}_G$ (FWZ Def 7.1.20), for a reduced graph. |
| `necklace G` | The Grassmann necklace $\mathcal{I} = (I_1, \dots, I_n)$ (FWZ Lemma 7.13.9); $I_\ell$ is also the label of the boundary face between $\ell - 1$ and $\ell$. `necklace (3,4,5,1,2,6w)` works on a permutation directly. |
| `positroid G` | The positroid $\mathcal{M}_{\mathcal{I}}$ (FWZ Def 7.13.12–7.13.13 = OPS Def 4.2). Long lists are cut at 400 sets; add `all` to see every set. Also works on a permutation. |
| `facelabels G` | The face labels $\mathcal{F}(G)$ (target labels). |
| `isequivalent G H` | Whether $G$ and $H$ are move-equivalent and whether they are strongly equivalent. For reduced graphs: move-equivalent exactly when they have the same decorated permutation (FWZ Thm 7.1.23), and strongly equivalent when they also have the same face labels (FWZ Def 7.13.15); the labels that differ are listed. |
| `graphfrom_decperm P [title]` | A new reduced plabic graph with decorated permutation $P$ (section 7). |
| `trips G` | Each strand as a list of the vertices it passes. |
| `weaksep G` | Checks that the face labels are pairwise weakly separated, contain the necklace, lie in the positroid, and form a maximal such collection (FWZ Thm 7.13.16). |
| `tikz G [scale]` | TikZ code for $G$ as it is shown (section 9). |
| `list` | All graphs, with a one-line summary each. |
| `clear` | Clears the console. |
| `help` | The list of commands. |

**Decorated permutations** are typed in one-line notation: `(3,4,5,1,2,6w)`.
A fixed point at a white lollipop is followed by `w` (FWZ write it with an
overline, $\overline{6}$; OPS write $\mathrm{col}(6) = -1$), and one at a black
lollipop by `b` (underline, $\underline{6}$; $\mathrm{col}(6) = +1$). Typing
`\overline{6}` or `\underline{6}` also works.

## 7. A graph from a decorated permutation

`graphfrom_decperm (4,5,6,1,2,3)` makes a reduced plabic graph whose
decorated permutation is the one given, adds it to the canvas and checks it.
An optional title can follow: `graphfrom_decperm (3,4,5,1,2,6w) my_graph`.

**Is it easy?** Yes. The program uses the bridge decomposition of FWZ Section
7.10: it writes the permutation as a product of transpositions ("bridges",
FWZ Def 7.9.13 and Def 7.10.1), draws one vertical line per boundary vertex
and one bridge (a white and a black vertex joined by an edge) per
transposition, and puts lollipops at the fixed points. FWZ Thm 7.10.3 says the
result is reduced with the right decorated permutation, and the program checks
this every time. Then it removes the bivalent vertices left at the ends of the
lines with (M2) (type `keep` after the permutation to keep them, which gives
exactly FWZ's graph) and tidies the drawing.

**Is there a "simplest" one?** Not in a strong sense. All reduced plabic
graphs with the same decorated permutation are joined by moves (FWZ Thm
7.1.23) and have the same number of faces, $k(n-k) - \ell(\widetilde{\pi}) + 1$
(FWZ Cor 7.10.5, where FWZ write $a, b$ for $k, n$), so no graph has fewer
faces than another. The number of vertices can still change, since (M2) and
(M3) add or remove vertices. Two standard choices are the bridge
decomposition used here and Postnikov's graph built from the Le-diagram
(Postnikov 2006, Sections 6 and 20); the program could add the second if it
would help.

## 8. Saving, opening and sharing files

* **File > Save workspace** (Ctrl+S) saves all graphs in one `.json` file.
  **File > Save selected graph** saves one graph.
* **File > Open** (Ctrl+O) replaces the workspace with the graphs in a file
  (Ctrl+Z goes back). **File > Import graphs** adds them to the workspace.
  You can also drop `.json` files onto the window.
* The `examples` folder has the built-in examples as files.

The files are plain text, described in
[docs/FILE_FORMAT.md](FILE_FORMAT.md), so you, other programs and other
Claude threads can read and write them. They can even be written without
coordinates (each vertex lists its neighbours clockwise), and the program
works out a drawing.

There is also a command-line version that runs the console commands on files
(it needs Node.js):

```
node cli/pgs.js examples/fwz_chapter7.json list
node cli/pgs.js examples/fwz_chapter7.json isreduced FWZ_Fig_7.55
node cli/pgs.js -e "graphfrom_decperm (3,4,5,1,2,6w) my_graph" -o my_graph.json
```

## 9. TikZ for Overleaf

Right-click a graph's tab and choose **Export to TikZ**, or use **File >
Export selected graph to TikZ**, or type `tikz G` (or `tikz G 2` for a disk of
radius 2 cm; the default is 3 cm). The code appears in the console; press
**Copy** and paste it into your document. Your preamble needs

```
\usepackage{tikz}
\usetikzlibrary{decorations.markings, patterns.meta}
```

The picture shows what is shown on the canvas: edges, vertices, strands with
arrows (in the same colours), boundary labels, face labels, and regions with
stripes where they overlap. Hide what you do not want before exporting.

## 10. Conventions and sources

| | |
| --- | --- |
| Plabic graph | FWZ Def 7.1.1. Boundary vertices are labelled $1, \dots, n$ clockwise; each has exactly one edge. |
| Moves | FWZ Def 7.1.5: (M1) square move, (M2) remove or add a bivalent vertex, (M3) contract or uncontract an edge between two internal vertices of the same colour. |
| Reduced | FWZ Def 7.1.6. The test uses FWZ Thm 7.8.5 and Postnikov 2006 Thm 13.2; leaves are first removed as FWZ Def 7.1.6 says, and failures are reported in OPS's three strand conditions. |
| Trips | FWZ Def 7.1.8: maximally right at black vertices, maximally left at white ones. |
| Strand $i$ | The trip that ends at boundary vertex $i$, drawn as in OPS Def 6.2. |
| Decorated permutation | $\widetilde{\pi}_G(i) = j$ when the trip starting at $i$ ends at $j$ (FWZ Def 7.1.20). White lollipop at $i$: $\overline{i}$ (FWZ), $\mathrm{col}(i) = -1$ (OPS). Black lollipop: $\underline{i}$, $\mathrm{col}(i) = +1$. |
| Face labels | Target labels: $i$ is in the label of a face to the left of strand $i$ (OPS Def 6.5, FWZ Thm 7.13.16). |
| Grassmann necklace | $I_\ell$ is the set of $\ell$-anti-excedances (FWZ Lemma 7.13.9), and the label of the boundary face between $\ell-1$ and $\ell$. |
| Positroid | FWZ Def 7.13.12–7.13.13 = OPS Def 4.2. |
| Equivalence | Move-equivalence: FWZ Thm 7.1.23. Strong equivalence: FWZ Def 7.13.15. |
| Graph from a permutation | Bridge decomposition, FWZ Def 7.10.1 and Thm 7.10.3. |

Two remarks on the reducedness test. FWZ Def 7.8.2 counts an edge as a
"self-intersection" of a trip when the trip uses it in both directions; this
only means a crossing when the edge's ends have different colours (Postnikov
2006 calls such an edge essential), and that is how the program reads it.
Also, FWZ Thm 7.8.5 leaves out a fourth condition of Postnikov 2006 Thm 13.2:
a trip from a boundary vertex back to itself must go around a lollipop. OPS
include it in their condition (2), and so does the program.

## 11. Mouse and keyboard

| Action | How |
| --- | --- |
| Pan | drag empty space or the inside of a disk; or middle-drag; or hold Space and drag |
| Zoom | mouse wheel or pinch; + and − keys; F fits everything on screen |
| Night mode | N switches between day, grey and tan; or the View menu |
| New graph | Edit > New empty graph, or right-click empty space |
| Move or resize a graph | drag its title tab; drag the handle at its lower right |
| Rename | click the title |
| Delete, duplicate, TikZ, save one graph | right-click the title tab |
| Add a boundary vertex | right-click the circle |
| Change the labelling | drag a label number around the circle |
| Add an internal vertex | right-click inside the disk |
| Change colour | click the vertex |
| Add an edge | drag from a vertex to another vertex (or to empty space, or to the circle) |
| Move a vertex, bend an edge | Shift+drag |
| Delete a vertex or edge | point and press Delete, or right-click |
| Moves | hold 1, 2 or 3, point, click; or click the mode buttons |
| Undo, redo | Ctrl+Z; Ctrl+Shift+Z or Ctrl+Y |
| Save, open | Ctrl+S; Ctrl+O |
| Leave a mode, cancel a drag, close a menu | Esc |
| Console | Enter runs; ↑ ↓ history; Tab completes |

**Help > Mouse and keyboard** shows this table in the program.

## 12. When something does not work

* **Pressing 1, 2, 3 or Delete types into the console.** Click on the canvas
  first, so that the console no longer has the keyboard.
* **"Not a plabic graph yet"** in the status bar: it says what is missing,
  for example a boundary vertex without an edge. Commands such as `decperm`
  need a complete graph.
* **"Edges cross"**: the picture has crossing edges (ringed in red), so its
  plabic graph cannot be read off. Undo, or Shift+drag vertices and edges
  until nothing crosses.
* **A move is refused**: the status bar gives the reason; often there is no
  room in the current drawing. Try **Tidy layout** (right-click the tab).
* **Nothing appears after Open**: the file may have a mistake; the status bar
  says what and where. Section 8 links to the file format.
* **The browser does not keep my work**: some private-browsing windows do not
  allow saving. Use File > Save workspace.
