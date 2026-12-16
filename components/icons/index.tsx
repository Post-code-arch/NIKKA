import * as React from "react";
import type { ComponentType, SVGProps } from "react";
import { JOINS } from "./joins.generated";

/**
 * NIKKA icons. One drawing grammar on a 24 grid:
 * - a single heavy stroke (2) with cut ends and sharp outer corners;
 * - plain geometry (lines at 0/45/90°, circles, arcs);
 * - every inner angle is rounded (global design rule): where strokes meet or
 *   cross, at the inside of a corner, in a counter. Not drawn by hand: each
 *   icon's ink is closed (dilated then eroded by ROUND) by
 *   scripts/round-icons.ts, which writes what that adds to joins.generated.ts
 *   (`npm run icons:joins` after changing an icon); sharp angles round wider,
 *   so arrow heads melt into their shaft;
 * - stars with hollow sides (astroid) for anything "generated";
 * - the views are one family of rings: the dot is the idea (Brief), rings are
 *   shots or nodes, linked in a line (Storyboard) or a loop (Canvas), and lobes
 *   fused around the dot make the whole (Projects).
 * Drop-in for the lucide icons the app used (same names, className, size).
 */

export type IconProps = SVGProps<SVGSVGElement> & { size?: number | string };
export type Icon = ComponentType<IconProps>;

const SW = 2;
type P = [number, number];

const unit = (a: P, b: P): P => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
};
const r = (n: number) => Math.round(n * 100) / 100;

/**
 * One contour of the NIKKA star: four spikes with straight edges, rounded tips
 * and a softened crook between spikes (measured on the reference drawing).
 * Half-width of a spike at distance f from the centre: w0 + slope × (tip − f).
 */
interface StarContour {
  tip: number;
  w0: number;
  slope: number;
  /** Tip rounding (how far back from the tip the curve starts). */
  e: number;
  /** Crook rounding. */
  d: number;
}
function starContour(cx: number, cy: number, s: number, { tip, w0, slope, e, d }: StarContour): string {
  const w = (f: number) => w0 + slope * (tip - f);
  const dirs: P[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const pt = (p: P) => `${r(cx + p[0] * s)} ${r(cy + p[1] * s)}`;
  const c = (w0 + slope * tip) / (1 + slope);
  let path = "";
  for (let k = 0; k < 4; k++) {
    const a = dirs[k];
    const n = dirs[(k + 1) % 4];
    const f = tip - e;
    const start: P = [a[0] * f - n[0] * w(f), a[1] * f - n[1] * w(f)];
    const end: P = [a[0] * f + n[0] * w(f), a[1] * f + n[1] * w(f)];
    path += `${k === 0 ? "M" : "L"}${pt(start)}Q${pt([a[0] * tip, a[1] * tip])} ${pt(end)}`;
    // Crook between this spike and the next one (whose axis is n).
    const C: P = [c * (a[0] + n[0]), c * (a[1] + n[1])];
    const u: P = [a[0] - slope * n[0], a[1] - slope * n[1]];
    const v: P = [n[0] - slope * a[0], n[1] - slope * a[1]];
    const lu = Math.hypot(u[0], u[1]);
    const lv = Math.hypot(v[0], v[1]);
    path += `L${pt([C[0] + (u[0] / lu) * d, C[1] + (u[1] / lu) * d])}Q${pt(C)} ${pt([C[0] + (v[0] / lv) * d, C[1] + (v[1] / lv) * d])}`;
  }
  return `${path}Z`;
}
// Rounded inside: soft crooks between spikes, a counter with round corners and tips.
const STAR_OUT: StarContour = { tip: 1, w0: 0.052, slope: 0.262, e: 0.07, d: 0.26 };
const STAR_IN: StarContour = { tip: 0.53, w0: 0.037, slope: 0.27, e: 0.085, d: 0.17 };

/** Solid star (small sizes). */
const star = (cx: number, cy: number, s: number) => starContour(cx, cy, s, STAR_OUT);
/** Outlined star: the counter is cut out (even-odd). */
const outlinedStar = (cx: number, cy: number, s: number) => starContour(cx, cy, s, STAR_OUT) + starContour(cx, cy, s, STAR_IN);

/** Arc of the circle (cx, cy, rad) from angle a0 to a1 (degrees, clockwise, 0 = right). */
function arc(cx: number, cy: number, rad: number, a0: number, a1: number): { d: string; start: P; end: P } {
  const pt = (a: number): P => [cx + rad * Math.cos((a * Math.PI) / 180), cy + rad * Math.sin((a * Math.PI) / 180)];
  const start = pt(a0);
  const end = pt(a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const sweep = a1 > a0 ? 1 : 0;
  return { d: `M${r(start[0])} ${r(start[1])}A${rad} ${rad} 0 ${large} ${sweep} ${r(end[0])} ${r(end[1])}`, start, end };
}

/** Arrow head whose tip is at `tip`, pointing along `dir` (unit), arms of length `len`. */
function head(tip: P, dir: P, len = 5.5): string {
  // Arms at ±45° behind the tip.
  const back: P = [-dir[0], -dir[1]];
  const rot = (v: P, s: number): P => [(v[0] - s * v[1]) * Math.SQRT1_2, (s * v[0] + v[1]) * Math.SQRT1_2];
  const a = rot(back, 1);
  const b = rot(back, -1);
  const pa: P = [tip[0] + a[0] * len, tip[1] + a[1] * len];
  const pb: P = [tip[0] + b[0] * len, tip[1] + b[1] * len];
  return `M${r(pa[0])} ${r(pa[1])}L${r(tip[0])} ${r(tip[1])}L${r(pb[0])} ${r(pb[1])}`;
}

function Svg({ size, children, className, ...rest }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size ?? 24}
      height={size ?? 24}
      fill="none"
      stroke="currentColor"
      strokeWidth={SW}
      strokeLinecap="butt"
      strokeLinejoin="miter"
      strokeMiterlimit={8}
      aria-hidden={rest["aria-label"] ? undefined : true}
      className={className}
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Radius of the rounding of every inner angle, in grid units (the global rule). */
export const ROUND = 1.2;
/**
 * Icons with a narrow passage inside a wide counter (ROUND would fill it; the
 * generator caps the radius by a counter's widest point, not its narrowest).
 */
const ROUND_BY_ICON: Record<string, number> = { Wallet: 0.9 };

export interface IconSource {
  strokes: string;
  fills: string;
  round: number;
}
/** What each drawn icon is made of, by name: the input of scripts/round-icons.ts. */
export const ICON_SOURCES: Record<string, IconSource> = {};

/** FNV-1a of a source: tells whether joins.generated.ts was made from it. */
export function sourceHash({ strokes, fills, round }: IconSource): string {
  const text = `${round}|${strokes}|${fills}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Strokes + solid shapes, then the generated joins that round their inner
 * angles (left out while stale, until the script runs again). `extra` is drawn
 * as is (stars, dashes).
 */
function make(name: string, strokes: string, fills = "", extra?: React.ReactNode): Icon {
  let joins = "";
  if (strokes || fills) {
    const source = { strokes, fills, round: ROUND_BY_ICON[name] ?? ROUND };
    ICON_SOURCES[name] = source;
    const gen = JOINS[name];
    if (gen && gen.from === sourceHash(source)) joins = gen.d;
  }
  const C = (p: IconProps) => (
    <Svg {...p}>
      {strokes && <path d={strokes} />}
      {fills && <path d={fills} fill="currentColor" stroke="none" />}
      {joins && <path d={joins} fill="currentColor" stroke="none" />}
      {extra}
    </Svg>
  );
  C.displayName = name;
  return C;
}

const rotated = (name: string, base: Icon, deg: number): Icon => {
  const C = (p: IconProps) => {
    const B = base;
    return (
      <Svg {...p}>
        <g transform={`rotate(${deg} 12 12)`}>
          <B width={24} height={24} x={0} y={0} />
        </g>
      </Svg>
    );
  };
  C.displayName = name;
  return C;
};

// --- arrows & chevrons ---------------------------------------------------------------

const arrowLeftHead = head([3.5, 12], [-1, 0], 7.2);
export const ArrowLeft = make("ArrowLeft", `M3.5 12H20.5${arrowLeftHead}`);
export const ArrowRight = rotated("ArrowRight", ArrowLeft, 180);
export const ArrowUp = rotated("ArrowUp", ArrowLeft, 90);
export const ArrowDown = rotated("ArrowDown", ArrowLeft, -90);

const toLine = head([15.5, 12], [1, 0], 6);
export const ArrowRightToLine = make("ArrowRightToLine", `M3 12H15.5${toLine}M20.5 4.5V19.5`);

export const ChevronLeft = make("ChevronLeft", "M15 5L8 12L15 19");
export const ChevronRight = rotated("ChevronRight", ChevronLeft, 180);
export const ChevronDown = rotated("ChevronDown", ChevronLeft, -90);
export const ChevronUp = rotated("ChevronUp", ChevronLeft, 90);
export const ChevronsLeft = make("ChevronsLeft", "M12 5.5L6 12L12 18.5 M19 5.5L13 12L19 18.5");
export const ChevronsRight = rotated("ChevronsRight", ChevronsLeft, 180);

const dl = head([12, 15], [0, 1], 6);
export const Download = make("Download", `M12 3V15${dl}M3.5 20.5H20.5`);
const ul = head([12, 3.5], [0, -1], 5.5);
export const Upload = make("Upload", `M12 15.5V3.5${ul}M8 9.5H4V20.5H20V9.5H16`);

/** Direction of travel along a circle at angle a (degrees): clockwise, or the other way. */
const tangent = (a: number, clockwise: boolean): P => {
  const t = (a * Math.PI) / 180;
  return clockwise ? [-Math.sin(t), Math.cos(t)] : [Math.sin(t), -Math.cos(t)];
};
const rot = arc(12, 12, 7.5, -150, 135);
const rotHead = head(rot.start, tangent(-150, false), 4.6);
export const RotateCcw = make("RotateCcw", `${rot.d}${rotHead}`);
const r1 = arc(12, 12, 7.5, -165, -15);
const r2 = arc(12, 12, 7.5, 15, 165);
const h1 = head(r1.end, tangent(-15, true), 4.4);
const h2 = head(r2.end, tangent(165, true), 4.4);
export const RefreshCw = make("RefreshCw", `${r1.d}${h1}${r2.d}${h2}`);

// --- signs ---------------------------------------------------------------------------

export const X = make("X", "M5 5L19 19M19 5L5 19");
export const Plus = make("Plus", "M12 3.5V20.5M3.5 12H20.5");
export const Minus = make("Minus", "M4 12H20");
export const Check = make("Check", "M3.5 12.5L9.5 18.5L20.5 6");
export const Asterisk = make("Asterisk", "M12 3V21M19.8 7.5L4.2 16.5M19.8 16.5L4.2 7.5");
export const Ban = make("Ban", "M18 18L6 6M20.5 12A8.5 8.5 0 1 1 3.5 12A8.5 8.5 0 1 1 20.5 12");
export const AlertCircle = make("AlertCircle", "M20.5 12A8.5 8.5 0 1 1 3.5 12A8.5 8.5 0 1 1 20.5 12M12 7V13.5", "M11 15.5H13V17.5H11Z");
export const AlertTriangle = make("AlertTriangle", "M12 3.5L21 19.5H3Z M12 9V14", "M11 15.8H13V17.8H11Z");

// --- generation ----------------------------------------------------------------------

// Stars are drawn as measured (their crooks are already round): kept out of the rounding.
function OutlinedStar({ cx, cy, s }: { cx: number; cy: number; s: number }) {
  return <path d={outlinedStar(cx, cy, s)} fill="currentColor" fillRule="evenodd" stroke="none" />;
}
const Solid = ({ d }: { d: string }) => <path d={d} fill="currentColor" stroke="none" />;
export const Star = make("Star", "", "", <OutlinedStar cx={12} cy={12} s={9.8} />);
export const Sparkles = make(
  "Sparkles",
  "",
  "",
  <>
    <Solid d={star(19.2, 4.8, 3.6)} />
    <OutlinedStar cx={9.8} cy={13.8} s={8.8} />
  </>,
);
export const Wand2 = make(
  "Wand2",
  "M3.5 20.5L12.5 11.5",
  "",
  <>
    <Solid d={star(20, 15.5, 2.8) + star(8.8, 4.2, 2.8)} />
    <OutlinedStar cx={16.8} cy={7.2} s={6.2} />
  </>,
);
export const FlaskConical = make("FlaskConical", "M8.5 3.5H15.5M10 3.5V9.5L4 20H20L14 9.5V3.5", "M6.4 15.8H17.6L19.74 19.6H4.26Z");

// --- media ---------------------------------------------------------------------------

export const Image = make(
  "Image",
  "M3.5 4.5H20.5V19.5H3.5Z M3.5 17L9 11.5L14 16.5L16.5 14L20.5 18",
  "M15.2 8A1.8 1.8 0 1 0 18.8 8A1.8 1.8 0 1 0 15.2 8Z",
);
export const ImagePlus = make(
  "ImagePlus",
  "M14 5.5H3.5V19.5H17.5V11 M3.5 17L8.5 12L13 16.5L15 14.5L17.5 17 M19 2.5V9.5M15.5 6H22.5",
);
export const Film = make("Film", "M3.5 3.5H20.5V20.5H3.5Z M7.5 3.5V20.5M16.5 3.5V20.5 M3.5 8H7.5M3.5 12H7.5M3.5 16H7.5 M16.5 8H20.5M16.5 12H20.5M16.5 16H20.5");
export const Clapperboard = make("Clapperboard", "M3.5 10H20.5V20.5H3.5Z M3.5 10L4.7 4.5H20.5L19.3 10 M10 4.5L8.8 10M15.5 4.5L14.3 10");
export const Smartphone = make("Smartphone", "M6.5 2.5H17.5V21.5H6.5Z M10 18H14");
export const AudioLines = make("AudioLines", "M3.5 10V14 M7.75 6.5V17.5 M12 3V21 M16.25 7.5V16.5 M20.5 10.5V13.5");
export const Plug = make("Plug", "M9.5 2.5V8 M14.5 2.5V8 M6.5 8H17.5V12.5A5.5 5.5 0 0 1 6.5 12.5Z M12 18V21.5");
export const Video = make("Video", "M2.5 6.5H15.5V17.5H2.5Z M15.5 10.5L21.5 7V17L15.5 13.5");
export const Play = make("Play", "", "M6.5 4L20 12L6.5 20Z");
export const Pause = make("Pause", "", "M6 4.5H10V19.5H6Z M14 4.5H18V19.5H14Z");
export const SkipForward = make("SkipForward", "", "M4.5 5L14.5 12L4.5 19Z M16.5 5H19.5V19H16.5Z");
export const SkipBack = make("SkipBack", "", "M19.5 5L9.5 12L19.5 19Z M4.5 5H7.5V19H4.5Z");
export const Type = make("Type", "M4.5 7.5V4H19.5V7.5 M12 4V20 M8.5 20H15.5");

// --- layers & layout -----------------------------------------------------------------

export const Layers = make("Layers", "M12 3.5L20.5 8L12 12.5L3.5 8Z M3.5 12L12 16.5L20.5 12 M3.5 16L12 20.5L20.5 16");
export const SquareStack = make("SquareStack", "M7.5 7.5V3.5H20.5V16.5H16.5 M3.5 7.5H16.5V20.5H3.5Z");
export const Copy = make("Copy", "M15.5 8.5V3.5H3.5V15.5H8.5 M8.5 8.5H20.5V20.5H8.5Z");
export const LayoutGrid = make("LayoutGrid", "M3.5 3.5H10.5V10.5H3.5Z M13.5 3.5H20.5V10.5H13.5Z M3.5 13.5H10.5V20.5H3.5Z M13.5 13.5H20.5V20.5H13.5Z");
export const Grid2x2 = make(
  "Grid2x2",
  "M3.5 3.5H20.5V20.5H3.5Z M12 3.5V20.5M3.5 12H20.5",
);
export const Rows3 = make("Rows3", "M3.5 3.5H20.5V20.5H3.5Z M3.5 9.2H20.5M3.5 14.8H20.5");
export const LayoutPanelLeft = make("LayoutPanelLeft", "M3.5 3.5H20.5V20.5H3.5Z M10 3.5V20.5");
export const BoxSelect = make("BoxSelect", "", "", <path d="M3.5 3.5H20.5V20.5H3.5Z" strokeDasharray="3.4 2.27" />);
export const Crosshair = make("Crosshair", "M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12 M12 2V7.5M12 16.5V22M2 12H7.5M16.5 12H22");
export const FlipHorizontal2 = make("FlipHorizontal2", "M9 6.5L3.5 17.5H9Z", "M15 6.5L20.5 17.5H15Z", <path d="M12 2.5V21.5" strokeDasharray="2.2 1.6" />);
export const GripVertical = make(
  "GripVertical",
  "",
  [6, 12, 18].map((y) => `M7.5 ${y}A1.6 1.6 0 1 0 10.7 ${y}A1.6 1.6 0 1 0 7.5 ${y}Z M13.3 ${y}A1.6 1.6 0 1 0 16.5 ${y}A1.6 1.6 0 1 0 13.3 ${y}Z`).join(" "),
);
export const MoreHorizontal = make(
  "MoreHorizontal",
  "",
  [5, 12, 19].map((x) => `M${x - 1.9} 12A1.9 1.9 0 1 0 ${x + 1.9} 12A1.9 1.9 0 1 0 ${x - 1.9} 12Z`).join(" "),
);

// --- tools & objects -----------------------------------------------------------------

export const Search = make(
  "Search",
  "M17 10.5A6.5 6.5 0 1 1 4 10.5A6.5 6.5 0 1 1 17 10.5 M15.1 15.1L20.5 20.5",
);
export const Scissors = make(
  "Scissors",
  "M9 17.5A2.75 2.75 0 1 1 3.5 17.5A2.75 2.75 0 1 1 9 17.5 M20.5 17.5A2.75 2.75 0 1 1 15 17.5A2.75 2.75 0 1 1 20.5 17.5 M8 15.3L18 3.5M16 15.3L6 3.5",
);
export const Trash2 = make("Trash2", "M3.5 6.5H20.5 M9 6.5V3.5H15V6.5 M5.5 6.5L7 20.5H17L18.5 6.5 M10 10.5V16.5M14 10.5V16.5");
export const Pencil = make("Pencil", "M15.5 4.5L19.5 8.5L8.5 19.5L3.5 20.5L4.5 15.5Z M13 7L17 11");
export const Library = make("Library", "M4.5 3.5V20.5M9 3.5V20.5 M13 5.2L17 4.2L20.6 19.4L16.6 20.4Z");
export const Wallet = make("Wallet", "M3.5 7.5H20.5V20H3.5Z M3.5 7.5L16 3.5V7.5 M14.5 11.5H20.5V16H14.5Z", "M16.2 13.75A1 1 0 1 0 18.2 13.75A1 1 0 1 0 16.2 13.75Z");
export const Lock = make("Lock", "M4.5 10.5H19.5V20.5H4.5Z M8 10.5V7.5A4 4 0 0 1 16 7.5V10.5", "M11 13.5H13V17.5H11Z");
export const LockOpen = make("LockOpen", "M4.5 10.5H19.5V20.5H4.5Z M8 10.5V7.5A4 4 0 0 1 15.6 5.8", "M11 13.5H13V17.5H11Z");
export const Eye = make("Eye", "M2.5 12Q12 1.5 21.5 12Q12 22.5 2.5 12Z", "M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12Z");
export const EyeOff = make("EyeOff", "M2.5 12Q12 1.5 21.5 12Q12 22.5 2.5 12Z M4 4L20 20", "M9.4 10.6L13.4 14.6A3 3 0 0 1 9.4 10.6Z");
export const Keyboard = make(
  "Keyboard",
  "M2.5 6H21.5V18H2.5Z M7.5 14.5H16.5",
  [6, 9.5, 13, 16.5].map((x) => `M${x - 0.9} 9.2H${x + 0.9}V11H${x - 0.9}Z`).join(""),
);
export const FolderOpen = make("FolderOpen", "M3.5 19.5V4.5H9.5L11.5 7H18.5V10.5 M3.5 19.5L6.5 10.5H21.5L18.5 19.5Z");
export const FolderPlus = make(
  "FolderPlus",
  "M3.5 5H9.5L11.5 7.5H20.5V19.5H3.5Z M12 10.5V17.5M8.5 14H15.5",
);

// --- views: one family of rings ---------------------------------------------------

/** Full circle as a path (two half arcs). */
const ring = (cx: number, cy: number, rad: number) =>
  `M${r(cx + rad)} ${r(cy)}A${rad} ${rad} 0 1 1 ${r(cx - rad)} ${r(cy)}A${rad} ${rad} 0 1 1 ${r(cx + rad)} ${r(cy)}Z`;

/** Where the circles (c1, r1) and (c2, r2) cross. */
function circleCross(c1: P, r1: number, c2: P, r2: number): [P, P] {
  const d = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(r1 * r1 - a * a);
  const ex: P = [(c2[0] - c1[0]) / d, (c2[1] - c1[1]) / d];
  const m: P = [c1[0] + ex[0] * a, c1[1] + ex[1] * a];
  return [
    [m[0] - ex[1] * h, m[1] + ex[0] * h],
    [m[0] + ex[1] * h, m[1] - ex[0] * h],
  ];
}

const NODE = 2.5; // radius of a shot / node ring

/** Node rings joined in order by straight links that meet the rings. */
function nodes(points: P[], closed: boolean): string {
  let d = points.map((p) => ring(p[0], p[1], NODE)).join("");
  const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const u = unit(a, b);
    const s: P = [a[0] + u[0] * NODE, a[1] + u[1] * NODE];
    const e: P = [b[0] - u[0] * NODE, b[1] - u[1] * NODE];
    d += `M${r(s[0])} ${r(s[1])}L${r(e[0])} ${r(e[1])}`;
  }
  return d;
}

/** Four lobes fused in a flower. */
function quatrefoil(spread: number, rad: number): string {
  const lobes: P[] = [[12, 12 - spread], [12 + spread, 12], [12, 12 + spread], [12 - spread, 12]];
  const notches = lobes.map((c, i) => {
    const [p, q] = circleCross(c, rad, lobes[(i + 1) % 4], rad);
    return Math.hypot(p[0] - 12, p[1] - 12) > Math.hypot(q[0] - 12, q[1] - 12) ? p : q;
  });
  let d = `M${r(notches[3][0])} ${r(notches[3][1])}`;
  for (let i = 0; i < 4; i++) d += `A${rad} ${rad} 0 1 1 ${r(notches[i][0])} ${r(notches[i][1])}`;
  return `${d}Z`;
}

/** Brief: the idea, a dot in its ring. */
export const CircleDot = make("CircleDot", ring(12, 12, 8.5), ring(12, 12, 2.8));
/** Storyboard: shots linked in a rising line. */
export const NodeChain = make("NodeChain", nodes([[5.4, 18.6], [12, 12], [18.6, 5.4]], false));
/** Canvas: nodes linked in a loop. */
export const NodeLoop = make("NodeLoop", nodes([[12, 4.6], [19.4, 12], [12, 19.4], [4.6, 12]], true));
/** Projects: the whole, lobes fused around the idea. */
export const Quatrefoil = make("Quatrefoil", quatrefoil(4.5, 4.1), ring(12, 12, 2));

// --- loader --------------------------------------------------------------------------

const loader = arc(12, 12, 8.5, -90, 180);
export const Loader2 = make("Loader2", loader.d);

/** Every icon by name (specimen sheet, tests). */
export const ICONS: Record<string, Icon> = {
  ArrowLeft, ArrowRight, ArrowUp, ArrowDown, ArrowRightToLine, ChevronLeft, ChevronRight, ChevronDown, ChevronUp,
  ChevronsLeft, ChevronsRight, Smartphone, Download, Upload, RotateCcw, RefreshCw, X, Plus, Minus, Check, Asterisk, Ban, AlertCircle, AlertTriangle,
  Star, Sparkles, Wand2, FlaskConical, Image, ImagePlus, Film, Clapperboard, Video, Play, Pause, SkipForward, SkipBack, Type,
  Layers, SquareStack, Copy, LayoutGrid, Grid2x2, Rows3, LayoutPanelLeft, BoxSelect, Crosshair, FlipHorizontal2,
  GripVertical, MoreHorizontal, Search, Scissors, Trash2, Pencil, Library, Wallet, Lock, LockOpen, Eye, EyeOff,
  Keyboard, FolderOpen, FolderPlus, CircleDot, NodeChain, NodeLoop, Quatrefoil, Loader2, Plug, AudioLines,
};
