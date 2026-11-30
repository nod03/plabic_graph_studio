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

        disk = Circle(radius=SA.RADIUS, color="#6b6b6b", stroke_width=2.5).move_to(CENTRE)
        edges = VGroup(*[SA.polyline(e, CENTRE, SA.INK, 4) for e in G["edges"]])
        verts = VGroup(*[
            Dot(to(v["pos"]), radius=0.12,
                fill_color="#ffffff" if v["colour"] == "white" else SA.INK,
                fill_opacity=1, stroke_color=SA.INK, stroke_width=3)
            for v in G["vertices"]
        ])
        bdots = VGroup(*[Dot(to(b["pos"]), radius=0.075, color=SA.INK) for b in G["boundary"]])

        # the graph is there from the first frame; vertices stay on top of strands
        self.add(disk, edges)
        self.add_foreground_mobjects(verts, bdots)
        self.wait(1)

        oneway = sorted((s for s in G["strands"] if s["kind"] == "oneway"), key=lambda s: s["from"])
        for s in oneway:
            colour = s["colour"]
            path = SA.polyline(s["points"], CENTRE, colour, 6)
            head = SA.arrow_head(s["points"], CENTRE, colour)
            runner = Dot(to(s["points"][0]), radius=0.09, color=colour)
            self.play(FadeIn(runner, scale=1.6), run_time=0.4)
            length = max(1.0, path.get_arc_length() / 3.2)
            self.play(
                Create(path, rate_func=linear),
                MoveAlongPath(runner, path.copy(), rate_func=linear),
                run_time=2.2 * length,
            )
            self.play(FadeOut(runner), FadeIn(head), run_time=0.3)
            self.wait(0.3)

        self.wait(6)  # hold the finished picture
