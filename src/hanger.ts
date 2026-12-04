/**
 * Hanger loops: a ring on top of a design, so it can hang (e.g. as a Christmas tree ornament).
 *
 * The ring sits on the design with its hole just above the highest point under it, so the ring's
 * lower part overlaps the design and fuses with it, while the hole stays clear.
 */
import { SCALE, bbox, components, intersection, roundedRect, difference, type Shape } from './geometry.js';

export type HangerPosition = 'center' | 'left' | 'right';

export interface HangerOptions {
  /** Hole diameter (mm). */
  hole: number;
  /** Ring wall width (mm). */
  width: number;
  /** Where a single loop goes. */
  position: HangerPosition;
  /** Move the loop (or every loop) right, or left if negative (mm). */
  offset: number;
  /** Number of loops, evenly spaced. */
  count: number;
  /**
   * With several loops: the distance from the design's ends to the centers of the outermost loops
   * (mm). Default: {@link defaultHangerEdge}.
   */
  edge?: number;
  tolerance: number;
}

/** The default edge distance: the loop's outer radius plus 3 mm. */
export const defaultHangerEdge = (hole: number, width: number) => hole / 2 + width + 3;

export interface PlacedHanger {
  /** The ring (with its hole). */
  ring: Shape;
  /** The ring's outer disk (the ring with its hole filled). */
  outer: Shape;
  /** The hole's center (mm, in the design's coordinates: +Y down). */
  x: number;
  y: number;
  /** Width of the widest place where the ring joins the design (mm). */
  joint: number;
}

export interface PlacedHangers {
  loops: PlacedHanger[];
  /** The edge distance used (mm): less than asked for, when the loops didn't fit. */
  edge: number;
  /** The edge distance had to shrink to fit the loops. */
  narrowed: boolean;
  /** Fewer loops than asked for, because no more fit along the top without running together. */
  crowded: boolean;
}

/** A circle (Clipper units in, Clipper shape out). */
const circle = (x: number, y: number, r: number, tol: number): Shape =>
  roundedRect((x - r) / SCALE, (y - r) / SCALE, (x + r) / SCALE, (y + r) / SCALE, r / SCALE, tol);

/**
 * The top (smallest Y: Y grows downward) of the part of `shape` between `x0` and `x1` (Clipper
 * units), or null if there's nothing there.
 */
export function topWithin(shape: Shape, x0: number, x1: number): number | null {
  const b = bbox(shape);
  if (!Number.isFinite(b.minY)) return null;
  const strip: Shape = [[
    { X: Math.floor(x0), Y: b.minY - 1 },
    { X: Math.ceil(x1), Y: b.minY - 1 },
    { X: Math.ceil(x1), Y: b.maxY + 1 },
    { X: Math.floor(x0), Y: b.maxY + 1 },
  ]];
  const top = bbox(intersection(shape, strip)).minY;
  return Number.isFinite(top) ? top : null;
}

/** Space kept between neighboring loops (mm). */
const LOOP_GAP = 1;

/**
 * Put hanger loops on top of `body` (the design's outline, Clipper units).
 *
 * One loop goes at the design's center, left or right end, plus `offset`. Several are evenly
 * spaced from `edge` mm in from one end to `edge` mm in from the other (shifted by `offset`).
 * When there's no room for them that far in, they move closer to the ends, and if they still
 * don't fit, there are only as many as fit without running into each other.
 *
 * When a ring would only catch a corner (or nothing, e.g. over the space between two words), it
 * moves sideways, as little as it can, to a place it can join well. Neighboring loops stay at
 * least {@link LOOP_GAP} mm apart.
 *
 * `solid` is what the rings may hold on to (default: `body`), e.g. the letters without the
 * bridges between them, so a ring doesn't settle on a thin bridge between two words.
 */
export function placeHangers(body: Shape, o: HangerOptions, solid: Shape = body): PlacedHangers {
  const R = (o.hole / 2 + o.width) * SCALE;
  const b = bbox(body);
  let n = Math.max(1, Math.round(o.count));
  const off = o.offset * SCALE;
  if (n === 1) {
    const target = (o.position === 'left' ? b.minX + R : o.position === 'right' ? b.maxX - R : (b.minX + b.maxX) / 2) + off;
    return { loops: [placeHanger(body, o, solid, target, b.minX, b.maxX)], edge: 0, narrowed: false, crowded: false };
  }

  const width = b.maxX - b.minX;
  const asked = (o.edge ?? defaultHangerEdge(o.hole, o.width)) * SCALE;
  const minSpacing = 2 * R + LOOP_GAP * SCALE;
  let edge = asked;
  let narrowed = false;
  if (width - 2 * edge < (n - 1) * minSpacing - 1) {
    // Move the outer loops closer to the ends, but not past them (by more than asked)...
    const least = Math.min(asked, R);
    edge = Math.max((width - (n - 1) * minSpacing) / 2, least);
    narrowed = true;
    // ...and if they still don't fit, make only as many as do.
    const fit = Math.max(1, Math.floor((width - 2 * least + 1) / minSpacing) + 1);
    if (fit < n) {
      const result = placeHangers(body, { ...o, count: fit }, solid);
      return { ...result, crowded: true, narrowed: true };
    }
  }
  const spacing = (width - 2 * edge) / (n - 1);
  const targets = Array.from({ length: n }, (_, i) => b.minX + edge + i * spacing + off);
  // Each loop stays in its own stretch of the top, so neighbors can't overlap.
  const half = R + (LOOP_GAP / 2) * SCALE;
  const loops = targets.map((t, i) => {
    const lo = i ? (targets[i - 1]! + t) / 2 + half : b.minX;
    const hi = i < n - 1 ? (t + targets[i + 1]!) / 2 - half : b.maxX;
    return placeHanger(body, o, solid, t, lo, hi);
  });
  return { loops, edge: edge / SCALE, narrowed, crowded: false };
}

/**
 * Put one hanger loop on top of `body` near `target`, with its center between `lo` and `hi`
 * (Clipper units).
 */
function placeHanger(body: Shape, o: HangerOptions, solid: Shape, target: number, lo: number, hi: number): PlacedHanger {
  const r = (o.hole / 2) * SCALE;
  const R = r + o.width * SCALE;
  // Space left between the hole and the design.
  const clearance = Math.min(0.5, o.width / 4) * SCALE;
  const b = bbox(body);
  lo = Math.max(lo, b.minX);
  hi = Math.max(lo, Math.min(hi, b.maxX));

  // The hole sits just above everything under the ring (so it stays clear), and the ring's lower
  // part dips into the design. On top, the ring sits on the design's top edge; otherwise it may
  // settle lower, onto whatever is under it.
  const tryAt = (x: number, onTop: boolean) => {
    const top = onTop ? b.minY : topWithin(body, x - R, x + R);
    if (top === null) return null;
    const y = top - r - clearance;
    const outer = circle(x, y, R, o.tolerance);
    const joints = components(intersection(outer, solid)).map((c) => {
      const jb = bbox(c);
      return (jb.maxX - jb.minX) / SCALE;
    });
    return { x, y, outer, joint: Math.max(0, ...joints) };
  };
  type Try = NonNullable<ReturnType<typeof tryAt>>;

  // Look near the target (within lo..hi) for the place where the ring joins best: first on the
  // top edge, if that's not too far away (the loop should stay near the target, so the print
  // hangs straight), and then lower down. The ring takes the nearest place that's nearly as good
  // as the best one (or good enough), centered on it, e.g. over a letter's stem.
  const good = 2 * o.width;
  const step = 0.5 * SCALE;
  let best: Try | null = null;
  const search = (onTop: boolean, reach: number): Try | null => {
    const tries: { at: Try | null; d: number }[] = [];
    for (let d = -Math.floor(reach / step); d * step <= reach; d++) {
      const x = target + d * step;
      tries.push({ at: x < lo || x > hi ? null : tryAt(x, onTop), d });
    }
    const max = Math.max(0, ...tries.map((t) => t.at?.joint ?? 0));
    for (const t of tries) if (t.at && (!best || t.at.joint > best.joint + 1e-6)) best = t.at;
    if (max < o.width) return null;
    const enough = Math.min(good, max * 0.95);
    const ok = (i: number) => (tries[i]?.at?.joint ?? 0) >= enough;
    const order = tries.map((_, i) => i).sort((i, j) => Math.abs(tries[i]!.d) - Math.abs(tries[j]!.d));
    const first = order.find(ok)!;
    if (tries[first]!.d === 0) return tries[first]!.at;
    // Center the ring on the stretch that's good enough (but don't wander off by more than R).
    const dir = Math.sign(tries[first]!.d);
    let last = first;
    while (ok(last + dir) && Math.abs(last + dir - first) * step <= 2 * R) last += dir;
    return tries[Math.round((first + last) / 2)]!.at;
  };
  const clamped = Math.min(hi, Math.max(lo, target));
  const found =
    search(true, Math.max(2 * R, 0.15 * (b.maxX - b.minX))) ??
    search(false, 2 * R) ??
    // Nothing good nearby: the best of what there is, else straight down from the target (or
    // on the top edge, if there's nothing under it).
    best ??
    tryAt(clamped, false) ??
    tryAt(clamped, true)!;
  const ring = difference(found.outer, circle(found.x, found.y, r, o.tolerance));
  return { ring, outer: found.outer, x: found.x / SCALE, y: found.y / SCALE, joint: found.joint };
}
