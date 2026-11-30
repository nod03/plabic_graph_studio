"""
Animate the moves (M1)-(M3) and reductions (R1)-(R3) of Postnikov (2006),
Section 12, in that order, on the graph examples/moves_and_reductions.json.

Run from the repository folder:

    manim -qh animations/moves_and_reductions.py MovesAndReductions

Each step first shows its name above the graph and highlights the area it
acts on (blue for moves, purple for reductions); then the change happens.
The starting graph is chosen so that each step sets up the next one:

  (M1) the square move switches the colours of the square;
  (M2) this makes the square's lower-right vertex black next to a black
       vertex, and that unicolored edge is contracted;
  (M3) the white degree-2 vertex on the left is removed;
  (R1) the bigon (two parallel edges between a white and a black vertex)
       on the right is removed;
  (R2) the black leaf on the left is removed and its white neighbour
       splits into three black vertices, one of which is left on a
       separate edge with a white leaf: an isolated component;
  (R3) that black-white dipole is removed.

Only edges and vertices are drawn (no strands, no boundary labels).
"""
import json
from pathlib import Path

import numpy as np
from manim import (
    UP, AnimationGroup, Circle, Dot, FadeIn, FadeOut, Rectangle,
    Scene, Text, VGroup, VMobject, config,
)

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
GRAPH_FILE = REPO / "examples" / "moves_and_reductions.json"

RADIUS = 3.1
CENTRE = np.array([0.0, -0.45, 0.0])
INK = "#1f1f1f"
MOVE = "#1f4fd1"       # blue for moves
REDUCTION = "#7a1fa8"  # purple for reductions
BACKGROUND = "#cccccc"
EDGE_W = 5
VERTEX_R = 0.13

config.background_color = BACKGROUND
# square video (1080 x 1080 at -qh), 8 x 8 scene units
config.pixel_height = config.pixel_height
config.pixel_width = config.pixel_height
config.frame_height = 8.0
config.frame_width = 8.0


def sc(p):
    """Disk coordinates (unit disk, y up) to scene coordinates."""
    return np.array([p[0] * RADIUS, p[1] * RADIUS, 0.0]) + CENTRE


def load_graph():
    data = json.loads(GRAPH_FILE.read_text())
    g = data["graphs"][0] if "graphs" in data else data
    pos, colour, boundary = {}, {}, set()
    for b in g["boundary"]:
        a = np.radians(b["angle"])
        pos[b["id"]] = sc((np.cos(a), np.sin(a)))
        boundary.add(b["id"])
    for v in g["vertices"]:
        pos[v["id"]] = sc((v["x"], v["y"]))
        colour[v["id"]] = v["colour"]
    edges = [(e[0], e[1], [sc(q) for q in (e[2] if len(e) > 2 else [])]) for e in g["edges"]]
    return pos, colour, boundary, edges


class MovesAndReductions(Scene):
    # ---------------------------------------------------------------- helpers
    def make_vertex(self, vid, p, col):
        if vid in self.boundary:
            d = Dot(p, radius=0.07, color=INK)
        else:
            d = Dot(p, radius=VERTEX_R, fill_color="#ffffff" if col == "white" else INK,
                    fill_opacity=1, stroke_color=INK, stroke_width=3)
        d.set_z_index(2)
        self.dots[vid] = d
        return d

    def make_edge(self, a, b, bends=()):
        """An edge that follows its two end vertices when they move."""
        bends = [np.array(q) for q in bends]
        da, db = self.dots[a], self.dots[b]
        e = VMobject(stroke_color=INK, stroke_width=EDGE_W)
        e.set_z_index(1)

        def redraw(m):
            m.set_points_as_corners([da.get_center(), *bends, db.get_center()])
        redraw(e)
        e.add_updater(redraw)
        self.edge_count += 1
        key = (a, b, self.edge_count)
        self.edges[key] = e
        return key, e

    def edges_at(self, *vids):
        return [k for k in self.edges if k[0] in vids or k[1] in vids]

    def edge_between(self, a, b):
        return [k for k in self.edges if {k[0], k[1]} == {a, b}]

    def drop_edge(self, key):
        e = self.edges.pop(key)
        e.clear_updaters()
        return e

    def highlight(self, title, colour, vids, edge_keys, pad=0.38, extra_points=()):
        """Show the step's name and highlight the area it acts on."""
        pts = [self.dots[v].get_center() for v in vids] + [np.array(q) for q in extra_points]
        for k in edge_keys:
            pts += list(self.edges[k].get_points())
        pts = np.array(pts)
        lo, hi = pts.min(axis=0) - pad, pts.max(axis=0) + pad
        box = Rectangle(
            width=hi[0] - lo[0], height=hi[1] - lo[1],
            stroke_color=colour, stroke_width=4, fill_color=colour, fill_opacity=0.18,
        ).move_to((lo + hi) / 2)
        box.set_z_index(0)
        label = Text(title, font_size=28, color=colour, weight="BOLD").move_to(UP * 3.4)
        if label.width > 7.6:  # keep long names inside the square frame
            label.scale_to_fit_width(7.6)
        anims = [FadeIn(box), FadeIn(label)]
        anims += [self.edges[k].animate.set_stroke(color=colour) for k in edge_keys]
        anims += [self.dots[v].animate.set_stroke(color=colour, width=5) for v in vids if v not in self.boundary]
        self.play(*anims, run_time=1.0)
        self.wait(0.8)
        return box, label

    def unhighlight(self, box, label, vids=(), edge_keys=(), hold=0.3):
        anims = [FadeOut(box), FadeOut(label)]
        anims += [self.edges[k].animate.set_stroke(color=INK) for k in edge_keys if k in self.edges]
        anims += [self.dots[v].animate.set_stroke(color=INK, width=3)
                  for v in vids if v in self.dots and v not in self.boundary]
        self.wait(0.8)
        self.play(*anims, run_time=0.8)
        self.wait(hold)

    def set_colour(self, vid, col):
        return self.dots[vid].animate.set_fill("#ffffff" if col == "white" else INK)

    # ------------------------------------------------------------------ scene
    def construct(self):
        pos, colour, self.boundary, edge_list = load_graph()
        self.dots, self.edges, self.edge_count = {}, {}, 0

        disk = Circle(radius=RADIUS, color="#6b6b6b", stroke_width=2.5).move_to(CENTRE)
        for vid, p in pos.items():
            self.make_vertex(vid, p, colour.get(vid))
        for a, b, bends in edge_list:
            self.make_edge(a, b, bends)
        # the graph is there from the first frame
        self.add(disk, *self.edges.values(), *self.dots.values())
        self.wait(1)

        # (M1) square move: switch the colours of the alternating square
        sq = ["s1", "s2", "s3", "s4"]
        sq_edges = self.edge_between("s1", "s2") + self.edge_between("s2", "s3") \
            + self.edge_between("s3", "s4") + self.edge_between("s4", "s1")
        box, label = self.highlight("(M1) Square Move", MOVE, sq, sq_edges)
        new = {"s1": "black", "s2": "white", "s3": "black", "s4": "white"}
        self.play(*[self.set_colour(v, new[v]) for v in sq], run_time=1.2)
        colour.update(new)
        self.unhighlight(box, label, sq, sq_edges)

        # (M2) unicolored edge contraction: s3 and p are now both black
        e = self.edge_between("s3", "p")
        box, label = self.highlight("(M2) Unicolored Edge Contraction", MOVE, ["s3", "p"], e)
        mid = (self.dots["s3"].get_center() + self.dots["p"].get_center()) / 2
        self.play(self.dots["s3"].animate.move_to(mid), self.dots["p"].animate.move_to(mid), run_time=1.4)
        old = self.drop_edge(e[0])
        self.remove(old)
        # merge s3 into p: re-attach s3's edges to p
        for k in self.edges_at("s3"):
            a, b = k[0], k[1]
            self.remove(self.drop_edge(k))
            _, ne = self.make_edge("p" if a == "s3" else a, "p" if b == "s3" else b)
            ne.set_stroke(color=INK)
            self.add(ne)
        self.remove(self.dots.pop("s3"))
        self.unhighlight(box, label, ["p"])

        # (M3) middle vertex removal: the white degree-2 vertex m
        e = self.edges_at("m")
        box, label = self.highlight("(M3) Middle Vertex Removal", MOVE, ["m"], e)
        a = self.dots["s4"].get_center()
        b = self.dots["v"].get_center()
        self.play(self.dots["m"].animate.move_to((a + b) / 2).scale(0.01), run_time=1.2)
        for k in e:
            self.remove(self.drop_edge(k))
        self.remove(self.dots.pop("m"))
        _, ne = self.make_edge("s4", "v")
        self.add(ne)
        self.unhighlight(box, label)

        # (R1) parallel edge reduction: the bigon between x (white) and y (black)
        bigon = self.edge_between("x", "y")
        outer = self.edge_between("p", "x") + self.edge_between("y", "b4")
        box, label = self.highlight("(R1) Parallel Edge Reduction", REDUCTION, ["x", "y"], bigon + outer)
        pp, b4 = self.dots["p"].get_center(), self.dots["b4"].get_center()
        target = VMobject(stroke_color=REDUCTION, stroke_width=EDGE_W).set_points_as_corners([pp, b4])
        fade = VGroup(*[self.drop_edge(k) for k in bigon])
        x, y = self.dots.pop("x"), self.dots.pop("y")
        self.play(
            FadeOut(fade, scale=0.3),
            x.animate.move_to(pp + (b4 - pp) * 0.5).scale(0.01),
            y.animate.move_to(pp + (b4 - pp) * 0.5).scale(0.01),
            run_time=1.4,
        )
        for k in outer:
            self.remove(self.drop_edge(k))
        self.remove(x, y)
        key, ne = self.make_edge("p", "b4")
        ne.set_stroke(color=REDUCTION)
        self.add(ne)
        self.unhighlight(box, label, edge_keys=[key])

        # (R2) leaf reduction: black leaf u on white v; v splits into black vertices
        e_leaf = self.edge_between("v", "u")
        others = [k for k in self.edges_at("v") if k not in e_leaf]
        box, label = self.highlight("(R2) Leaf Reduction", REDUCTION, ["u", "v"], e_leaf + others)
        u = self.dots.pop("u")
        self.play(FadeOut(u, scale=0.3), FadeOut(self.drop_edge(e_leaf[0])), run_time=1.0)
        vc = self.dots["v"].get_center()
        splits, new_keys = [], []
        for n, k in enumerate(others):
            far = k[1] if k[0] == "v" else k[0]
            fc = self.dots[far].get_center()
            step = min(0.6, 0.5 * np.linalg.norm(fc - vc))
            nid = f"n{n + 1}"
            d = self.make_vertex(nid, vc, "black")
            self.add(d)
            splits.append((d, vc + (fc - vc) / np.linalg.norm(fc - vc) * step, far))
            self.remove(self.drop_edge(k))
            key, ne = self.make_edge(nid, far)
            ne.set_stroke(color=REDUCTION)
            self.add(ne)
            new_keys.append(key)
        v = self.dots.pop("v")
        self.play(
            FadeOut(v),
            *[d.animate.move_to(t).set_stroke(color=REDUCTION, width=5) for d, t, _ in splits],
            run_time=1.4,
        )
        self.unhighlight(box, label, [f"n{i + 1}" for i in range(len(splits))], new_keys)
        dipole = [nid for nid, (_, _, far) in zip([f"n{i + 1}" for i in range(len(splits))], splits) if far == "w"][0]

        # (R3) dipole reduction: the isolated black-white pair
        e = self.edge_between(dipole, "w")
        box, label = self.highlight("(R3) Dipole Reduction", REDUCTION, [dipole, "w"], e, pad=0.32)
        gone = VGroup(self.drop_edge(e[0]), self.dots.pop(dipole), self.dots.pop("w"))
        self.play(FadeOut(gone, scale=0.3), run_time=1.2)
        self.unhighlight(box, label, hold=6)  # hold the final graph for 6 seconds
