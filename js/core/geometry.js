/*
 * Plane geometry helpers. Points are [x, y] arrays in "disk coordinates":
 * the plabic graph's disk is the unit disk centred at the origin, with
 * y pointing UP (the usual maths / TikZ convention). Clockwise therefore
 * means DECREASING angle atan2(y, x).
 */
(function (root) {
  'use strict';
  const PGS = (root.PGS = root.PGS || {});

  const EPS = 1e-10;
  const TAU = 2 * Math.PI;

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const mul = (a, s) => [a[0] * s, a[1] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const len = (a) => Math.hypot(a[0], a[1]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const angleOf = (a) => Math.atan2(a[1], a[0]);
  /** Unit vector. */
  function unit(a) {
    const l = len(a);
    return l < EPS ? [0, 0] : [a[0] / l, a[1] / l];
  }
  /** Rotate a vector 90 degrees counterclockwise: the LEFT normal of a direction. */
  const leftNormal = (a) => [-a[1], a[0]];

  /** Normalise an angle to (-pi, pi]. */
  function normAngle(a) {
    a = a % TAU;
    if (a <= -Math.PI) a += TAU;
    if (a > Math.PI) a -= TAU;
    return a;
  }

  /** Angle to turn clockwise from direction angle a to angle b, in [0, 2pi). */
  function cwDelta(a, b) {
    let d = (a - b) % TAU;
    if (d < 0) d += TAU;
    return d;
  }

  function orient(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }

  /** Closest point on segment ab to p: {t, point, dist}. */
  function projectOnSegment(p, a, b) {
    const ab = sub(b, a);
    const l2 = dot(ab, ab);
    let t = l2 < EPS ? 0 : dot(sub(p, a), ab) / l2;
    t = Math.max(0, Math.min(1, t));
    const q = [a[0] + ab[0] * t, a[1] + ab[1] * t];
    return { t, point: q, dist: dist(p, q) };
  }

  function pointSegDist(p, a, b) {
    return projectOnSegment(p, a, b).dist;
  }

  /** Do closed segments [p1,p2] and [q1,q2] meet (touching counts), up to tolerance tol? */
  function segmentsMeet(p1, p2, q1, q2, tol) {
    tol = tol || 0;
    const d1 = orient(q1, q2, p1);
    const d2 = orient(q1, q2, p2);
    const d3 = orient(p1, p2, q1);
    const d4 = orient(p1, p2, q2);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
      return true;
    }
    // Touching / collinear cases and tolerance.
    const m = Math.max(tol, 1e-12);
    return (
      pointSegDist(p1, q1, q2) <= m ||
      pointSegDist(p2, q1, q2) <= m ||
      pointSegDist(q1, p1, p2) <= m ||
      pointSegDist(q2, p1, p2) <= m
    );
  }

  /** Distance between two segments (0 if they cross). */
  function segSegDist(p1, p2, q1, q2) {
    if (segmentsMeet(p1, p2, q1, q2, 0)) return 0;
    return Math.min(
      pointSegDist(p1, q1, q2),
      pointSegDist(p2, q1, q2),
      pointSegDist(q1, p1, p2),
      pointSegDist(q2, p1, p2)
    );
  }

  function polylineLength(pts) {
    let s = 0;
    for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
    return s;
  }

  /** Point at arc length s along a polyline: {point, seg, t}. */
  function pointAtLength(pts, s) {
    for (let i = 1; i < pts.length; i++) {
      const l = dist(pts[i - 1], pts[i]);
      if (s <= l || i === pts.length - 1) {
        const t = l < EPS ? 0 : Math.max(0, Math.min(1, s / l));
        return { point: lerp(pts[i - 1], pts[i], t), seg: i - 1, t };
      }
      s -= l;
    }
    return { point: pts[0].slice(), seg: 0, t: 0 };
  }

  /** Point at fraction f (0..1) of the length of a polyline. */
  function pointAtFraction(pts, f) {
    return pointAtLength(pts, f * polylineLength(pts));
  }

  /** Nearest point on a polyline: {dist, point, seg, t, s (arc length)} */
  function projectOnPolyline(p, pts) {
    let best = null;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const pr = projectOnSegment(p, pts[i - 1], pts[i]);
      const l = dist(pts[i - 1], pts[i]);
      if (!best || pr.dist < best.dist) best = { dist: pr.dist, point: pr.point, seg: i - 1, t: pr.t, s: acc + pr.t * l };
      acc += l;
    }
    return best;
  }

  /** Signed area (positive = counterclockwise). */
  function polygonArea(pts) {
    let a = 0;
    for (let i = 0, n = pts.length; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  }

  /** Winding-number point in polygon test (nonzero rule). */
  function pointInPolygon(p, pts) {
    let wn = 0;
    for (let i = 0, n = pts.length; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if (a[1] <= p[1]) {
        if (b[1] > p[1] && orient(a, b, p) > 0) wn++;
      } else if (b[1] <= p[1] && orient(a, b, p) < 0) wn--;
    }
    return wn !== 0;
  }

  /** Distance from p to the boundary of a polygon. */
  function distToPolygonBoundary(p, pts) {
    let d = Infinity;
    for (let i = 0, n = pts.length; i < n; i++) d = Math.min(d, pointSegDist(p, pts[i], pts[(i + 1) % n]));
    return d;
  }

  /**
   * A good point to put a label inside a polygon: the sample point with the
   * largest distance to the boundary (a cheap "pole of inaccessibility").
   */
  function labelPoint(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }
    let best = null;
    let bestD = -1;
    const tryPoint = (q) => {
      if (!pointInPolygon(q, pts)) return;
      const d = distToPolygonBoundary(q, pts);
      if (d > bestD) { bestD = d; best = q; }
    };
    const N = 24;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) tryPoint([minX + ((maxX - minX) * (i + 0.5)) / (N + 1), minY + ((maxY - minY) * (j + 0.5)) / (N + 1)]);
    }
    if (best) {
      // refine around the best point
      let step = Math.max(maxX - minX, maxY - minY) / (N + 1);
      for (let r = 0; r < 4; r++) {
        const c = best;
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) tryPoint([c[0] + (i * step) / 2, c[1] + (j * step) / 2]);
        step /= 2;
      }
    }
    if (!best) {
      let cx = 0, cy = 0;
      for (const p of pts) { cx += p[0]; cy += p[1]; }
      best = [cx / pts.length, cy / pts.length];
      bestD = 0;
    }
    return { point: best, clearance: bestD };
  }

  /** Points along the unit circle from angle a0 going to angle a1 (no wrapping logic: a1 may be < a0). */
  function arcPoints(a0, a1, maxStep) {
    maxStep = maxStep || 0.05;
    const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / maxStep));
    const out = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      out.push([Math.cos(a), Math.sin(a)]);
    }
    return out;
  }

  PGS.geom = {
    EPS, TAU, sub, add, mul, dot, cross, len, dist, lerp, unit, leftNormal, angleOf, normAngle, cwDelta, orient,
    projectOnSegment, pointSegDist, segmentsMeet, segSegDist, polylineLength, pointAtLength, pointAtFraction,
    projectOnPolyline, polygonArea, pointInPolygon, distToPolygonBoundary, labelPoint, arcPoints,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
