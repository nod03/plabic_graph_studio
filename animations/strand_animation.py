"""
Animate the strands of a plabic graph with Manim Community
(https://github.com/ManimCommunity/manim/).

Each strand travels from its start point to its end point on the boundary,
one at a time, each in its own colour (the same colours as Plabic Graph
Studio). Trips turn right at black vertices and left at white ones
(FWZ Ch. 7); strand i is the trip that ENDS at boundary vertex i.

Run from the repository folder:

    manim -qm animations/strand_animation.py StrandAnimation

Choose another graph with two environment variables:

    PGS_FILE=examples/top_cell_gr36.json PGS_GRAPH=top_cell_Gr36 \
        manim -qm animations/strand_animation.py StrandAnimation

The graph geometry and strands come from the app's own engine through
animations/export_strands.js (needs Node.js).
"""
import json
import os
import subprocess
from pathlib import Path

import numpy as np
from manim import (
    BLACK, DOWN, UP, WHITE, Circle, Create, Dot, FadeIn, FadeOut, LaggedStart,
    MoveAlongPath, Polygon, Scene, Text, VGroup, VMobject, Write, linear,
    config, smooth, AnimationGroup,
)

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
RADIUS = 3.0  # the unit disk is drawn with this radius (Manim units)
INK = "#1f1f1f"

config.background_color = WHITE


def load_graph():
    file = os.environ.get("PGS_FILE", str(REPO / "examples" / "fwz_fig_7_1a.json"))
    cmd = ["node", str(HERE / "export_strands.js"), file]
    if os.environ.get("PGS_GRAPH"):
        cmd.append(os.environ["PGS_GRAPH"])
    return json.loads(subprocess.check_output(cmd, cwd=REPO, text=True))


def to_scene(p, shift):
    return np.array([p[0] * RADIUS, p[1] * RADIUS, 0.0]) + shift


def polyline(points, shift, colour, width):
    m = VMobject(stroke_color=colour, stroke_width=width)
    m.set_points_as_corners([to_scene(p, shift) for p in points])
    return m


def arrow_head(points, shift, colour, setback=0.07, length=0.26, half_width=0.12):
    """A stealth arrowhead whose tip stops just before the last point."""
    pts = [to_scene(p, shift) for p in points]

    def from_end(d):
        rest = d
        for i in range(len(pts) - 1, 0, -1):
            a, b = pts[i - 1], pts[i]
            seg = np.linalg.norm(b - a)
            if seg > 0 and seg >= rest:
                return b + (a - b) * (rest / seg)
            rest -= seg
        return pts[0]

    tip = from_end(setback)
    base = from_end(setback + length)
    d = tip - base
    d = d / (np.linalg.norm(d) or 1)
    n = np.array([-d[1], d[0], 0.0])
    back = tip - d * length
    return Polygon(
        tip, back + n * half_width, back + d * 0.3 * length, back - n * half_width,
        color=colour, fill_color=colour, fill_opacity=1, stroke_width=1,
    )


def dim(strand, opacity):
    """Animate a drawn strand (line + arrowhead) to the given opacity.

    Only the line's stroke and the head's fill change: set_opacity would also
    switch on the line's fill and paint over the graph.
    """
    line, head = strand
    return AnimationGroup(
        line.animate.set_stroke(opacity=opacity),
        head.animate.set_fill(opacity=opacity).set_stroke(opacity=opacity),
    )


class StrandAnimation(Scene):
    def construct(self):
        G = load_graph()
        shift = np.array([-3.4, -0.2, 0.0])
        left = 0.5  # x where the text column starts

        # --- the graph -----------------------------------------------------
        disk = Circle(radius=RADIUS, color="#9a9a9a", stroke_width=2).move_to(shift)
        edges = VGroup(*[polyline(e, shift, INK, 4) for e in G["edges"]])
        verts = VGroup(*[
            Dot(to_scene(v["pos"], shift), radius=0.11,
                fill_color=WHITE if v["colour"] == "white" else INK,
                fill_opacity=1, stroke_color=INK, stroke_width=3)
            for v in G["vertices"]
        ])
        bdots = VGroup(*[Dot(to_scene(b["pos"], shift), radius=0.07, color=INK) for b in G["boundary"]])
        labels = VGroup(*[
            Text(str(b["label"]), font_size=30, color=INK).move_to(
                to_scene(np.array(b["pos"]) * 1.12, shift))
            for b in G["boundary"]
        ])

        title = Text(G["title"].replace("_", " "), font_size=34, color=INK, weight="BOLD")
        title.move_to([left, 3.2, 0], aligned_edge=np.array([-1, 0, 0]))
        rule = Text("right at black, left at white", font_size=24, color="#555555")
        rule.next_to(title, DOWN, aligned_edge=np.array([-1, 0, 0]), buff=0.2)

        self.play(Create(disk), FadeIn(bdots), Write(labels), run_time=1.2)
        self.play(Create(edges), FadeIn(verts), run_time=1.5)
        # keep vertices drawn on top of the strands
        self.add_foreground_mobjects(verts, bdots)
        self.play(FadeIn(title), FadeIn(rule))
        self.wait(0.5)

        # --- the strands, one at a time ----------------------------------
        legend = VGroup()
        legend_anchor = rule.get_corner(DOWN + np.array([-1, 0, 0])) + DOWN * 0.45
        drawn = []
        oneway = sorted((s for s in G["strands"] if s["kind"] == "oneway"), key=lambda s: s["from"])
        for k, s in enumerate(oneway):
            colour = s["colour"]
            path = polyline(s["points"], shift, colour, 6)
            head = arrow_head(s["points"], shift, colour)
            runner = Dot(to_scene(s["points"][0], shift), radius=0.09, color=colour)

            caption = Text(f"{s['from']}  →  {s['to']}", font_size=30, color=colour)
            caption.move_to(legend_anchor + DOWN * 0.5 * k, aligned_edge=np.array([-1, 0, 0]))

            if drawn:  # fade earlier strands so the new one stands out
                self.play(*[dim(m, 0.25) for m in drawn], run_time=0.4)
            self.play(FadeIn(runner, scale=1.6), FadeIn(caption), run_time=0.4)
            length = max(1.0, path.get_arc_length() / 3.2)
            self.play(
                Create(path, rate_func=linear),
                MoveAlongPath(runner, path.copy(), rate_func=linear),
                run_time=2.2 * length,
            )
            self.play(FadeOut(runner), FadeIn(head), run_time=0.3)
            drawn.append(VGroup(path, head))
            legend.add(caption)

        # --- all strands together -----------------------------------------
        self.play(*[dim(m, 1) for m in drawn], run_time=0.8)
        summary = VGroup(
            Text("decorated permutation", font_size=24, color="#555555"),
            Text(G["decperm"], font_size=30, color=INK),
        ).arrange(DOWN, aligned_edge=np.array([-1, 0, 0]), buff=0.15)
        summary.next_to(legend, DOWN, aligned_edge=np.array([-1, 0, 0]), buff=0.45)
        self.play(FadeIn(summary))
        self.wait(2.5)
