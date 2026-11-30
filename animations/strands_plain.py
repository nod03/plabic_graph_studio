"""
A text-free, square version of the strand animation.

The graph is there from the first frame; then each strand travels from its
start point to its end point, one at a time in its own colour (the same
colours as Plabic Graph Studio), and stays drawn. No labels, titles or
captions; background #cccccc.

Run from the repository folder (FWZ Figure 7.1(b) by default):

    manim -qh animations/strands_plain.py StrandsPlain

Another graph: PGS_FILE=examples/top_cell_gr36.json manim -qh ...
(and PGS_GRAPH=title if the file holds several graphs).

PGS_TOGETHER=1 draws all the strands at the same time (they all start
together and all finish together) instead of one after the other.
Vertices, edges and strands are drawn thinner on graphs with many vertices.
"""
import os
import sys
from pathlib import Path

import numpy as np
from manim import Circle, Create, Dot, FadeIn, FadeOut, MoveAlongPath, Scene, VGroup, config, linear

sys.path.insert(0, str(Path(__file__).resolve().parent))
import strand_animation as SA  # noqa: E402  (reuses its graph export and drawing helpers)

os.environ.setdefault("PGS_FILE", str(SA.REPO / "examples" / "fwz_fig_7_1b.json"))

BACKGROUND = "#cccccc"
SA.RADIUS = 3.4
CENTRE = np.array([0.0, 0.0, 0.0])

config.background_color = BACKGROUND
config.pixel_width = config.pixel_height  # square video
config.frame_height = 8.0
config.frame_width = 8.0


class StrandsPlain(Scene):
    def construct(self):
        G = SA.load_graph()
        to = lambda p: SA.to_scene(p, CENTRE)  # noqa: E731
        together = os.environ.get("PGS_TOGETHER", "") not in ("", "0")
        # sizes shrink on big graphs (1 for up to ~10 internal vertices)
        k = float(np.clip(np.sqrt(10 / max(1, len(G["vertices"]))), 0.4, 1.0))
        vr, edge_w, strand_w = 0.12 * k, 4 * k, max(2.5, 6 * k)

        disk = Circle(radius=SA.RADIUS, color="#6b6b6b", stroke_width=2.5).move_to(CENTRE)
        edges = VGroup(*[SA.polyline(e, CENTRE, SA.INK, edge_w) for e in G["edges"]])
        verts = VGroup(*[
            Dot(to(v["pos"]), radius=vr,
                fill_color="#ffffff" if v["colour"] == "white" else SA.INK,
                fill_opacity=1, stroke_color=SA.INK, stroke_width=3 * k)
            for v in G["vertices"]
        ])
        bdots = VGroup(*[Dot(to(b["pos"]), radius=0.075 * k, color=SA.INK) for b in G["boundary"]])

        # the graph is there from the first frame; vertices stay on top of strands
        self.add(disk, edges)
        self.add_foreground_mobjects(verts, bdots)
        self.wait(1)

        oneway = sorted((s for s in G["strands"] if s["kind"] == "oneway"), key=lambda s: s["from"])
        pieces = []
        for s in oneway:
            colour = s["colour"]
            path = SA.polyline(s["points"], CENTRE, colour, strand_w)
            head = SA.arrow_head(s["points"], CENTRE, colour, setback=0.07 * k,
                                 length=0.26 * max(k, 0.6), half_width=0.12 * max(k, 0.6))
            runner = Dot(to(s["points"][0]), radius=0.09 * max(k, 0.6), color=colour)
            pieces.append((path, head, runner))

        def draw(group, run_time):
            self.play(*[FadeIn(r, scale=1.6) for _, _, r in group], run_time=0.4)
            self.play(
                *[Create(p, rate_func=linear) for p, _, _ in group],
                *[MoveAlongPath(r, p.copy(), rate_func=linear) for p, _, r in group],
                run_time=run_time,
            )
            self.play(*[FadeOut(r) for _, _, r in group], *[FadeIn(h) for _, h, _ in group], run_time=0.3)

        if together:
            longest = max(p.get_arc_length() for p, _, _ in pieces)
            draw(pieces, 2.2 * max(1.0, longest / 3.2))
        else:
            for piece in pieces:
                draw([piece], 2.2 * max(1.0, piece[0].get_arc_length() / 3.2))
                self.wait(0.3)

        self.wait(6)  # hold the finished picture
