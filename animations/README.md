# Strand animations (Manim)

`strand_animation.py` makes a video of a plabic graph in which each strand
travels from its start point to its end point on the boundary, one at a time,
each in its own colour. It uses [Manim Community](https://github.com/ManimCommunity/manim/).

The strands come from the app's own engine (through `export_strands.js`), so
they follow the same rules and colours as Plabic Graph Studio: a trip turns
(maximally) right at a black vertex and left at a white vertex (FWZ Ch. 7),
and strand $i$ is the trip that ends at boundary vertex $i$. The caption
$a \to b$ means the trip that starts at $a$ and ends at $b$, so $b = \pi(a)$
for the decorated permutation $\pi$ shown at the end.

## Running it

You need Python 3, Manim and Node.js 18 or later.

1. Install Manim once: follow <https://docs.manim.community/en/stable/installation.html>
   (on a Mac: `brew install py3cairo ffmpeg pango pkg-config`, then
   `pip install manim`). LaTeX is not needed.
2. From the repository folder, run

   ```
   manim -qm animations/strand_animation.py StrandAnimation
   ```

   This animates FWZ Figure 7.1(a). The video appears under `media/videos/`.
   `-ql` is quicker and rougher, `-qh` is full HD.
3. Any other graph file works, including ones saved from the app:

   ```
   PGS_FILE=examples/top_cell_gr36.json manim -qh animations/strand_animation.py StrandAnimation
   ```

   If the file holds several graphs, pick one by title with `PGS_GRAPH=...`
   (the first graph is used otherwise).

## Moves and reductions

`moves_and_reductions.py` shows the moves (M1)–(M3) and reductions (R1)–(R3)
of Postnikov (2006, §12) in that order, on the graph
`examples/moves_and_reductions.json`. Only edges and vertices are drawn. Each
step's name appears above the graph (blue for moves, purple for reductions),
the area it acts on is highlighted in the same colour, and then the change
happens. The starting graph is built so that each step sets up the next one
(see the comment at the top of the script).

```
manim -qh animations/moves_and_reductions.py MovesAndReductions
```

## Strands without text

`strands_plain.py` is a square, text-free version of the strand animation on
a `#cccccc` background: the graph is shown from the first frame, the strands
are drawn one at a time and stay drawn, and the end is held for 6 seconds.
It uses FWZ Figure 7.1(b) (with the lollipop at 6) unless `PGS_FILE` says
otherwise. With `PGS_TOGETHER=1` all the strands are drawn at the same time
(they start together and finish together). Big graphs get thinner lines and
smaller vertices automatically.

```
manim -qh animations/strands_plain.py StrandsPlain
PGS_FILE=examples/complicated_gr7_14_tidy.json PGS_TOGETHER=1 PGS_STRAND_OFFSET=0.015 manim -qh animations/strands_plain.py StrandsPlain
```

Two more options work with every strand script:

* `PGS_TIDY=1` applies the app's **Edit > Tidy layout** to the graph first
  (`examples/complicated_gr7_14_tidy.json` is `complicated_gr7_14.json`
  tidied this way).
* `PGS_STRAND_OFFSET=0.015` sets how far the strands run from the edges, in
  disk units (the disk has radius 1). By default it is the app's choice,
  $0.14$ times the shortest edge, between $0.006$ and $0.03$, which can be
  very close on big graphs.
