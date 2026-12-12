/**
 * Global icon rule: every inner angle is rounded.
 *
 * For each icon, the ink (strokes of width 2, miter joins, butt ends, plus the
 * solid shapes) is cut into connected pieces, so nearby pieces (dots, keys) are
 * never bridged. On the outside of a piece, its outline is closed: dilated by
 * the radius with round joins, then eroded by the same radius. That keeps outer
 * corners and cut ends sharp and fills every inner angle with an arc of that
 * radius. Inside each counter (hole), the same is done with a radius capped by
 * the counter's width (COUNTER × its inscribed radius), so a small counter gets
 * round corners instead of being filled. What this adds to the ink, the joins,
 * is written to components/icons/joins.generated.ts and drawn on the icon.
 *
 * Run after changing an icon: npm run icons:joins
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import ClipperLib from "clipper-lib";
import { ICON_SOURCES, sourceHash, type IconSource } from "../components/icons/index";

const SCALE = 1000; // Clipper works on integers: 1/1000 of a grid unit
const HALF_STROKE = 1; // stroke width 2
const MITER_LIMIT = 8; // as the SVG strokes
const COUNTER = 0.6; // inside a counter, the radius is at most this × its inscribed radius
const FLATTEN = 0.005; // max distance between a curve and its polygon, in grid units
const ARC_TOLERANCE = 0.008 * SCALE;
// Joins reach this far under the ink (never outside it), so their shared edge is
// covered and no hairline shows when anti-aliased.
const OVERLAP = 0.5;
const MIN_AREA = 0.004 * SCALE * SCALE; // smaller bits are polygon noise, not angles

type Pt = [number, number];
interface SubPath {
  points: Pt[];
  closed: boolean;
}

// --- SVG path → polygons ----------------------------------------------------------------

function parsePath(d: string): SubPath[] {
  const tokens = d.match(/[MLHVQCAZmlhvqcaz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const out: SubPath[] = [];
  let cur: SubPath | null = null;
  let pos: Pt = [0, 0];
  let cmd = "";
  let i = 0;
  const num = () => Number(tokens[i++]);
  const isCmd = (t: string | undefined) => t !== undefined && /^[A-Za-z]$/.test(t);
  const lineTo = (p: Pt) => {
    cur!.points.push(p);
    pos = p;
  };
  while (i < tokens.length) {
    if (isCmd(tokens[i])) cmd = tokens[i++];
    if (cmd !== cmd.toUpperCase()) throw new Error(`relative command ${cmd} not supported`);
    switch (cmd) {
      case "M": {
        pos = [num(), num()];
        cur = { points: [pos], closed: false };
        out.push(cur);
        cmd = "L"; // further pairs are lines
        break;
      }
      case "L":
        lineTo([num(), num()]);
        break;
      case "H":
        lineTo([num(), pos[1]]);
        break;
      case "V":
        lineTo([pos[0], num()]);
        break;
      case "Q": {
        const c: Pt = [num(), num()];
        const e: Pt = [num(), num()];
        const s = pos;
        const n = segments(Math.hypot(c[0] - s[0], c[1] - s[1]) + Math.hypot(e[0] - c[0], e[1] - c[1]));
        for (let k = 1; k <= n; k++) {
          const t = k / n;
          const a = (1 - t) * (1 - t);
          const b = 2 * (1 - t) * t;
          lineTo([a * s[0] + b * c[0] + t * t * e[0], a * s[1] + b * c[1] + t * t * e[1]]);
        }
        break;
      }
      case "C": {
        const c1: Pt = [num(), num()];
        const c2: Pt = [num(), num()];
        const e: Pt = [num(), num()];
        const s = pos;
        const n = segments(
          Math.hypot(c1[0] - s[0], c1[1] - s[1]) + Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) + Math.hypot(e[0] - c2[0], e[1] - c2[1]),
        );
        for (let k = 1; k <= n; k++) {
          const t = k / n;
          const u = 1 - t;
          lineTo([
            u * u * u * s[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * e[0],
            u * u * u * s[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * e[1],
          ]);
        }
        break;
      }
      case "A": {
        const rx = num();
        const ry = num();
        const rotation = num();
        const large = num();
        const sweep = num();
        const e: Pt = [num(), num()];
        for (const p of arcPoints(pos, rx, ry, rotation, large === 1, sweep === 1, e)) lineTo(p);
        break;
      }
      case "Z":
        cur!.closed = true;
        pos = cur!.points[0];
        cmd = "";
        break;
      default:
        throw new Error(`unexpected token ${tokens[i]} in ${d}`);
    }
  }
  for (const sp of out) {
    const a = sp.points[0];
    const b = sp.points[sp.points.length - 1];
    if (sp.points.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) {
      sp.points.pop();
      sp.closed = true; // a contour drawn back to its start (full circles without Z)
    }
  }
  return out;
}

/** Number of straight segments for a curve of this (approximate) length. */
const segments = (length: number) => Math.max(4, Math.ceil(length / 0.15));

/** Endpoint arc → points (SVG implementation notes, F.6.5). */
function arcPoints(s: Pt, rx: number, ry: number, deg: number, large: boolean, sweep: boolean, e: Pt): Pt[] {
  const phi = (deg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (s[0] - e[0]) / 2;
  const dy = (s[1] - e[1]) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cx1 = (k * rx * y1) / ry;
  const cy1 = (-k * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (s[0] + e[0]) / 2;
  const cy = sin * cx1 + cos * cy1 + (s[1] + e[1]) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  // Segments so the chord never strays more than FLATTEN from the arc.
  const r = Math.max(rx, ry);
  const step = 2 * Math.acos(Math.max(-1, 1 - FLATTEN / r));
  const n = Math.max(2, Math.ceil(Math.abs(dt) / step));
  const pts: Pt[] = [];
  for (let i = 1; i <= n; i++) {
    const t = t1 + (dt * i) / n;
    const px = rx * Math.cos(t);
    const py = ry * Math.sin(t);
    pts.push(i === n ? e : [cos * px - sin * py + cx, sin * px + cos * py + cy]);
  }
  return pts;
}

// --- geometry ---------------------------------------------------------------------------

const toClipper = (pts: Pt[]): ClipperLib.Path => pts.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }));

function offset(paths: ClipperLib.Paths, delta: number, join: ClipperLib.JoinType): ClipperLib.Paths {
  const co = new ClipperLib.ClipperOffset(MITER_LIMIT, ARC_TOLERANCE);
  co.AddPaths(paths, join, ClipperLib.EndType.etClosedPolygon);
  const out: ClipperLib.Paths = [];
  co.Execute(out, delta * SCALE);
  return out;
}

function boolean(type: ClipperLib.ClipType, subject: ClipperLib.Paths, clip: ClipperLib.Paths = []): ClipperLib.Paths {
  const c = new ClipperLib.Clipper();
  c.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(clip, ClipperLib.PolyType.ptClip, true);
  const out: ClipperLib.Paths = [];
  c.Execute(type, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return out;
}

/** The ink of an icon: its strokes as outlines, with its solid shapes. */
function ink({ strokes, fills }: IconSource): ClipperLib.PolyTree {
  const co = new ClipperLib.ClipperOffset(MITER_LIMIT, ARC_TOLERANCE);
  for (const sp of parsePath(strokes)) {
    co.AddPath(toClipper(sp.points), ClipperLib.JoinType.jtMiter, sp.closed ? ClipperLib.EndType.etClosedLine : ClipperLib.EndType.etOpenButt);
  }
  const outlines: ClipperLib.Paths = [];
  co.Execute(outlines, HALF_STROKE * SCALE);
  const solids = parsePath(fills).map((sp) => toClipper(sp.points));
  const c = new ClipperLib.Clipper();
  c.AddPaths([...outlines, ...solids], ClipperLib.PolyType.ptSubject, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(ClipperLib.ClipType.ctUnion, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return tree;
}

/** Connected pieces of a union: each outer contour with its holes. */
function pieces(node: ClipperLib.PolyNode, out: { outer: ClipperLib.Path; holes: ClipperLib.Path[] }[] = []) {
  for (const child of node.Childs()) {
    if (child.IsHole()) {
      pieces(child, out); // islands inside a hole
    } else {
      out.push({ outer: child.Contour(), holes: child.Childs().map((h) => h.Contour()) });
      for (const hole of child.Childs()) pieces(hole, out);
    }
  }
  return out;
}

/** A contour as a filled area (counter-clockwise in Clipper's sense). */
function area(contour: ClipperLib.Path): ClipperLib.Paths {
  const p = [...contour];
  if (!ClipperLib.Clipper.Orientation(p)) p.reverse();
  return [p];
}

const round = ClipperLib.JoinType.jtRound;
const closing = (a: ClipperLib.Paths, r: number) => offset(offset(a, r, round), -r, round);
const opening = (a: ClipperLib.Paths, r: number) => offset(offset(a, -r, round), r, round);

/** Radius of the largest circle inside an area. */
function inscribed(a: ClipperLib.Paths): number {
  let lo = 0;
  let hi = 12;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (offset(a, -mid, ClipperLib.JoinType.jtMiter).length) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** What rounding the icon's inner angles adds to its ink. */
function joins(source: IconSource): ClipperLib.Paths {
  const tree = ink(source);
  const all = ClipperLib.Clipper.PolyTreeToPaths(tree);
  const added: ClipperLib.Paths = [];
  for (const { outer, holes } of pieces(tree)) {
    const o = area(outer);
    added.push(...boolean(ClipperLib.ClipType.ctDifference, closing(o, source.round), o));
    for (const hole of holes) {
      const h = area(hole);
      const r = Math.min(source.round, COUNTER * inscribed(h));
      added.push(...boolean(ClipperLib.ClipType.ctDifference, h, opening(h, r)));
    }
  }
  const kept = boolean(ClipperLib.ClipType.ctDifference, boolean(ClipperLib.ClipType.ctUnion, added), all).filter(
    (p) => Math.abs(ClipperLib.Clipper.Area(p)) >= MIN_AREA,
  );
  if (!kept.length) return [];
  // Reach under the ink so the edges overlap, but never outside ink + joins.
  const filled = boolean(ClipperLib.ClipType.ctUnion, [...all, ...kept]);
  const grown = offset(kept, OVERLAP, ClipperLib.JoinType.jtMiter);
  return ClipperLib.Clipper.CleanPolygons(boolean(ClipperLib.ClipType.ctIntersection, grown, filled), 0.01 * SCALE);
}

const fmt = (n: number) => String(Math.round((n / SCALE) * 100) / 100);

function toSvg(paths: ClipperLib.Paths): string {
  return paths
    .filter((p) => p.length > 2)
    .map((p) => `M${p.map((q) => `${fmt(q.X)} ${fmt(q.Y)}`).join(" ")}Z`)
    .join("");
}

// --- main --------------------------------------------------------------------------------

const entries = Object.entries(ICON_SOURCES).sort(([a], [b]) => a.localeCompare(b));
const lines = entries.map(([name, source]) => {
  const d = toSvg(joins(source));
  return `  ${name}: { from: "${sourceHash(source)}", d: "${d}" },`;
});
const file = `// Generated by scripts/round-icons.ts (npm run icons:joins). Do not edit.
// The rounded inner angles of each icon: what closing its ink adds to it.
export const JOINS: Record<string, { from: string; d: string }> = {
${lines.join("\n")}
};
`;
const target = path.join(__dirname, "..", "components", "icons", "joins.generated.ts");
writeFileSync(target, file);
console.log(`${entries.length} icons, ${file.length} bytes → ${path.relative(process.cwd(), target)}`);
