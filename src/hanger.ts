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
  position: HangerPosition;
  /** Move the ring right (or left, if negative) by this much (mm). */
  offset: number;
  tolerance: number;
}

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

/**
 * Put a hanger loop on top of `body` (the design's outline, Clipper units): at its center, left
 * or right end, plus `offset`. When the ring would only catch a corner (or nothing, e.g. over the
 * space between two words), it moves sideways, as little as it can, to a place it can join well.
 *
 * `solid` is what the ring may hold on to (default: `body`), e.g. the letters without the
 * bridges between them, so the ring doesn't settle on a thin bridge between two words.
 */
export function placeHanger(body: Shape, o: HangerOptions, solid: Shape = body): PlacedHanger {
  const r = (o.hole / 2) * SCALE;
  const R = r + o.width * SCALE;
  // Space left between the hole and the design.
  const clearance = Math.min(0.5, o.width / 4) * SCALE;
  const b = bbox(body);
  const target =
    (o.position === 'left' ? b.minX + R : o.position === 'right' ? b.maxX - R : (b.minX + b.maxX) / 2) + o.offset * SCALE;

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

  // Look near the target (staying over the design) for the place where the ring joins best:
  // first on the top edge, if that's not too far away (the loop should stay near the target, so
  // the print hangs straight), and then lower down. The ring takes the nearest place that's
  // nearly as good as the best one (or good enough), centered on it, e.g. over a letter's stem.
  const good = 2 * o.width;
  const step = 0.5 * SCALE;
  let best: Try | null = null;
  const search = (onTop: boolean, reach: number): Try | null => {
    const tries: { at: Try | null; d: number }[] = [];
    for (let d = -Math.floor(reach / step); d * step <= reach; d++) {
      const x = target + d * step;
      tries.push({ at: x < b.minX || x > b.maxX ? null : tryAt(x, onTop), d });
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
  const found =
    search(true, Math.max(2 * R, 0.15 * (b.maxX - b.minX))) ??
    search(false, 2 * R) ??
    // Nothing good nearby: the best of what there is, else straight down from the target.
    best ??
    tryAt(Math.min(b.maxX, Math.max(b.minX, target)), false);
  if (!found) throw new Error('nothing to hang');
  return finish(found);

  function finish(at: Try): PlacedHanger {
    const ring = difference(at.outer, circle(at.x, at.y, r, o.tolerance));
    return { ring, outer: at.outer, x: at.x / SCALE, y: at.y / SCALE, joint: at.joint };
  }
}
