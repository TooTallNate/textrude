/**
 * The textrude pipeline: text -> fonts -> layout -> stroke / background / bridges -> colors ->
 * parts, with SVG / 3MF / PNG output.
 */
import { loadFont, resolveStyle, isColorFont, findEmojiFont, type FontSource } from './fonts.js';
import { renderText, type FontChoice, type LayoutOptions } from './layout.js';
import {
  JoinType, SCALE, area, bbox, clean, components, difference, intersection, makeBridges, offset, roundedRect, union,
  type BridgePlacement,
} from './geometry.js';
import { defaultHangerEdge, placeHangers, type HangerPosition } from './hanger.js';
import type { Shape } from './types.js';
import { parseColor, toHex, lab, nearestIndex, reduceColors, type RGB } from './colors.js';
import { parseAnsi } from './ansi.js';
import { writeSvg, type SvgOptions } from './svg.js';
import { extrude, write3mf, type MeshObject } from './threemf.js';
import { renderPng, type PngOptions } from './raster.js';
import { PRINTERS, projectSettings, type PrinterProfile } from './printers.js';
import { TextrudeError } from './errors.js';

/** What a part of the design is. */
export type Role = 'text' | 'color' | 'stroke' | 'bridge' | 'background' | 'hanger';

export type LogLevel = 'info' | 'note' | 'success' | 'warn' | 'detail';

export interface LogEvent {
  level: LogLevel;
  message: string;
  /** For "detail" events: what the message describes (e.g. "font"). */
  label?: string;
}

export interface TextrudeOptions {
  // Font
  /** Font name, file path, or URL, or the font file's contents. Default "Arial". */
  font?: FontSource;
  /** Face index in a .ttc/.otc collection. */
  fontIndex?: number;
  /** Fonts for characters the main font lacks. Emoji also fall back to an installed color emoji font. */
  fallbackFonts?: FontSource[];
  /** Variable font axis settings, e.g. `{ wght: 700 }`. */
  variations?: Record<string, number>;

  // Style
  bold?: boolean;
  italic?: boolean;
  /** Always synthesize bold/italic. */
  synthetic?: boolean;
  /** Thicken outlines by this much per side (mm). Default: 2% of size for synthetic bold. */
  embolden?: number;
  /** Slant in degrees. Default: 12 for synthetic italic. */
  slant?: number;
  underline?: boolean;
  strikethrough?: boolean;
  decorationThickness?: number;
  /** Distance from the baseline to the top of the underline (mm). */
  underlineOffset?: number;

  // Text
  /** Font size (em) in mm. Default 20. */
  size?: number;
  /** Text color, or "none" for hollow text. Default "#000000". */
  color?: string;
  /** Colors cycled per letter. */
  letterColors?: string[];
  align?: 'left' | 'center' | 'right';
  lineSpacing?: number;
  letterSpacing?: number;
  /** Interpret ANSI escape sequences in the text (colors). Default true. */
  ansi?: boolean;

  // Stroke
  /** Outline width (mm). Default 0 (none). */
  strokeWidth?: number;
  /** Default: the background color, else "#ffffff". */
  strokeColor?: string;
  strokeAlign?: 'outside' | 'center' | 'inside';
  strokeJoin?: 'round' | 'miter' | 'square';
  miterLimit?: number;

  // Connecting
  /** Bridge separate pieces into one. */
  connect?: boolean;
  /** Default: the stroke width, else 10% of size. */
  bridgeWidth?: number;
  /** Default: the stroke color, else the text color. */
  bridgeColor?: string;
  /**
   * Where bridges join pieces side by side: at the "top", "middle", or "bottom" of the height
   * they share, or "auto" (default) for the shortest gap. Pieces above one another (like the dot
   * on an i) are always joined across the shortest gap.
   */
  bridgePlacement?: BridgePlacement;

  // Background
  /** A solid plate behind the design, in this color. */
  background?: string;
  /** Default: 25% of size. */
  backgroundPadding?: number;
  /** Corner radius, clamped like CSS border-radius. Default 0. */
  backgroundRadius?: number;
  /**
   * Put everything else on top of the background, instead of inset into it: the background is a
   * solid plate (so its back shows only the background), and the other parts' heights are how
   * far they stand above it.
   */
  raised?: boolean;
  /** Make the design readable on both faces of the background. Inset parts split their height between faces. */
  mirrorBack?: boolean;

  // Hanger
  /**
   * A loop on top of the design, to hang it (e.g. as a Christmas tree ornament). It's part of the
   * background plate, or else of the letters it sits on, as tall as that part. Also turned on by
   * `hangerCount`.
   */
  hanger?: boolean;
  /** Number of loops, evenly spaced along the top. Default 1. */
  hangerCount?: number;
  /** Hole diameter (mm). Default 4. */
  hangerHole?: number;
  /** Width of the ring around the hole (mm). Default 2.5. */
  hangerWidth?: number;
  /** Where a single loop goes along the top: "center" (default), "left", or "right". */
  hangerPosition?: HangerPosition;
  /**
   * With several loops: the distance from the ends of the design to the centers of the outermost
   * loops (mm). Default: the loop's outer radius plus 3 mm (7.5 mm with the default sizes).
   */
  hangerEdge?: number;
  /** Move the loop (or every loop) right, or left if negative, by this much (mm). Default 0. */
  hangerOffset?: number;

  // Colors
  /** Filament colors in slot order: every color is mapped to the nearest. */
  palette?: string[];
  /** Merge similar colors until at most this many remain. */
  maxColors?: number;
  /** Colors bitmap emoji are reduced to. Default 8. */
  bitmapColors?: number;

  // Parts
  /** Merge everything into a single part. */
  singlePath?: boolean;
  /** Max curve flattening error (mm). Default 0.01. */
  tolerance?: number;
  /** Part height (mm). Default 2. */
  height?: number;
  textHeight?: number;
  strokeHeight?: number;
  bridgeHeight?: number;
  backgroundHeight?: number;
  textFilament?: number;
  strokeFilament?: number;
  bridgeFilament?: number;
  backgroundFilament?: number;

  /** Progress and diagnostic messages. */
  onLog?: (event: LogEvent) => void;
}

export interface Part {
  /** Name, e.g. "text #000000". */
  id: string;
  roles: Role[];
  /** `#rrggbb` */
  color: string;
  /** Height (mm). */
  height: number;
  /** Where the part's bottom sits (mm), with the design face-up. */
  z: number;
  /** A rear copy of a part in a two-sided design. */
  back?: boolean;
  /** 1-based filament slot. */
  filament: number;
  shape: Shape;
}

export interface UsedFont {
  name: string;
  /** A color (emoji) font. */
  color: boolean;
  source: 'primary' | 'fallback' | 'emoji';
}

export interface ThreeMfExportOptions {
  /** A built-in printer id (see {@link PRINTERS}) or a custom profile, to embed filament colors. */
  printer?: string | PrinterProfile;
  /** Override the profile's process preset. */
  processPreset?: string;
  /** Override the profile's filament preset. */
  filamentPreset?: string;
  /** Override the profile's bed type. */
  bedType?: string;
  /** Bed position of the object's center (mm). Default: the printer's bed center, else 100,100. */
  position?: [number, number];
  /** Print face-down: turn the model over, so its face is on the build plate. */
  flip?: boolean;
  /** Which side is flat when parts have different heights. See {@link MeshOptions.flush}. */
  flush?: Flush;
  /** Plate name (and object name, for a single text). Default: the text, without emoji. */
  name?: string;
}

export interface TextrudeResult {
  /** The text that was rendered (escape sequences removed). */
  text: string;
  fonts: UsedFont[];
  parts: Part[];
  /** Set when pieces were bridged together. */
  bridged: { islands: number; bridges: number; remaining: number } | null;
  /**
   * The hanger loops, left to right (empty without `hanger`): the center of each hole (mm, from
   * the design's left and top edges), the hole's diameter, and how wide the loop joins the design
   * (mm).
   */
  hangers: { x: number; y: number; hole: number; joint: number }[];
  /** Overall size (mm). */
  width: number;
  depth: number;
  height: number;
  /** One `<path>` per part. */
  toSVG(options?: SvgOptions & { flip?: boolean }): string;
  /** A 3MF with one part per color, each assigned its filament. */
  to3MF(options?: ThreeMfExportOptions): Uint8Array;
  /** A top-down preview image. */
  toPNG(options?: PngOptions): Uint8Array;
  /** The triangle mesh of each part, exactly as written to the 3MF (e.g. for a 3D preview). */
  toMeshes(options?: MeshOptions): PartMesh[];
}

/** The side of the design that's flat: its face (the side you look at) or its back. */
export type Flush = 'face' | 'back';

export interface MeshOptions {
  /** Print face-down: turn the model over, so its face is on the build plate. */
  flip?: boolean;
  /**
   * Which side is flat when parts (that start at the same level) have different heights. With
   * "back", taller parts stand out from the face (e.g. raised text); with "face", they stick out
   * of the back instead. Default: the side on the build plate ("face" with `flip`, else "back").
   */
  flush?: Flush;
}

/**
 * A part's closed triangle mesh, in mm: the design is centered on the origin with +Y up (as it
 * reads), extruded upwards from z=0 (the build plate).
 */
export interface PartMesh {
  part: Part;
  /** x, y, z for each vertex. */
  positions: Float32Array;
  /** Three vertex indices per triangle, counter-clockwise seen from outside. */
  indices: Uint32Array;
}

/**
 * Where each part of one object sits as printed: the z of its bottom, from the build plate.
 *
 * Parts that start at the same level (inset into the background, or raised on top of it) are
 * flush on the `flush` side. With `flip`, the object is turned over.
 */
export function placeParts(parts: Part[], { flip = false, flush }: MeshOptions = {}): number[] {
  const side = flush ?? (flip ? 'face' : 'back');
  if (side !== 'face' && side !== 'back') throw new TextrudeError('flush must be face or back');
  const levelTop = new Map<number, number>();
  for (const p of parts) levelTop.set(p.z, Math.max(levelTop.get(p.z) ?? 0, p.z + p.height));
  const round = (z: number) => Math.round(z * 1e6) / 1e6;
  // Both faces must stay against the plate or center plane, even with unequal heights.
  const twoSided = parts.some((p) => p.back);
  const zs = parts.map((p) => (side === 'face' && !twoSided ? round(levelTop.get(p.z)! - p.height) : p.z));
  if (!flip) return zs;
  const top = Math.max(...parts.map((p, i) => zs[i]! + p.height));
  return parts.map((p, i) => round(top - zs[i]! - p.height));
}

/** Parts in drawing order for flat images: lower parts first, so raised ones cover them. */
export const paintOrder = (parts: Part[]): Part[] => parts.filter((p) => !p.back).sort((a, b) => a.z - b.z);

/**
 * Meshes for objects (lists of parts) whose shapes share one coordinate space, centered on all
 * of them together.
 */
export function partMeshes(objects: Part[][], options: MeshOptions = {}): PartMesh[] {
  const b = bbox(objects.flat().flatMap((p) => p.shape));
  const cx = (b.minX + b.maxX) / 2 / SCALE;
  const cy = (b.minY + b.maxY) / 2 / SCALE;
  return objects.flatMap((parts) => {
    const zs = placeParts(parts, options);
    return parts.map((part, i) => {
      const { verts, tris } = extrude(part.shape, part.height, cx, cy, options.flip, zs[i]);
      return { part, positions: new Float32Array(verts.flat()), indices: new Uint32Array(tris.flat()) };
    });
  });
}

/**
 * Internal bookkeeping for {@link arrange}: parts whose filament was numbered automatically
 * (by color, rather than from a palette or an explicit override), and each result's palette
 * and logger.
 */
export const autoFilament = new WeakSet<Part>();
export const resultInfo = new WeakMap<TextrudeResult, { palette?: RGB[]; log: (level: LogLevel, message: string) => void }>();

const JOINS = { round: JoinType.jtRound, miter: JoinType.jtMiter, square: JoinType.jtSquare } as const;

function color(value: string, name: string): RGB | null {
  try {
    return parseColor(value);
  } catch (err) {
    throw new TextrudeError(`${name}: ${(err as Error).message}`);
  }
}

function colorList(values: string[] | undefined, name: string): RGB[] | undefined {
  if (!values) return undefined;
  const colors = values.map((v) => color(v, name));
  if (!colors.length || colors.some((c) => !c)) throw new TextrudeError(`${name}: expected a list of colors`);
  return colors as RGB[];
}

/** Strip emoji (which slicers can't display in names) and collapse whitespace. */
export function plainName(text: string): string {
  return (
    text
      .replace(/\n/g, ' ')
      .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}\u{e0020}-\u{e007f}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim() || 'textrude'
  );
}

interface Layer {
  role: Role;
  roles?: Role[];
  color: RGB;
  shape: Shape;
  filament?: number;
}

/** Turn text into multi-color geometry for 3D printing. */
export async function textrude(input: string, options: TextrudeOptions = {}): Promise<TextrudeResult> {
  const log = (level: LogLevel, message: string, label?: string) => options.onLog?.({ level, message, label });
  // Library code reports "warning: ..." / "note: ..." strings.
  const libLog = (msg: string) => {
    if (msg.startsWith('warning: ')) log('warn', msg.slice(9));
    else if (msg.startsWith('note: ')) log('note', msg.slice(6));
    else log('info', msg);
  };

  // Text: ANSI escapes become per-character colors; tabs expand to 4 spaces.
  const normalized = input.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  const ansi = options.ansi === false ? { text: normalized, colors: [], hasColor: false } : parseAnsi(normalized);
  const text = ansi.text;
  if (!text.trim()) throw new TextrudeError('no text to render');

  const size = options.size ?? 20;
  const tolerance = options.tolerance ?? 0.01;
  const minArea = (tolerance * 2) ** 2;
  const palette = colorList(options.palette, 'palette');
  const o: LayoutOptions = {
    size,
    align: options.align ?? 'left',
    lineSpacing: options.lineSpacing ?? 1,
    letterSpacing: options.letterSpacing ?? 0,
    tolerance,
    embolden: 0,
    slant: 0,
    underline: Boolean(options.underline),
    strikethrough: Boolean(options.strikethrough),
    decorationThickness: options.decorationThickness,
    underlineOffset: options.underlineOffset,
    letterColors: colorList(options.letterColors, 'letterColors'),
    charColors: ansi.hasColor ? ansi.colors : undefined,
    bitmapColors: Math.max(1, Math.round(options.bitmapColors ?? 8)),
    palette,
  };
  if (!['left', 'center', 'right'].includes(o.align)) throw new TextrudeError('align must be left, center, or right');
  const strokeWidth = options.strokeWidth ?? 0;
  const strokeAlign = options.strokeAlign ?? 'outside';
  const join = JOINS[options.strokeJoin ?? 'round'];
  if (join === undefined) throw new TextrudeError('strokeJoin must be round, miter, or square');
  const miterLimit = options.miterLimit ?? 4;
  const textColor = color(options.color ?? '#000000', 'color');
  const backgroundColor = options.background != null ? color(options.background, 'background') : null;
  // With a background, the stroke defaults to the background color (so it blends into the plate).
  const strokeColor = options.strokeColor != null ? color(options.strokeColor, 'strokeColor') : (backgroundColor ?? { r: 255, g: 255, b: 255 });
  const baseHeight = options.height ?? 2;
  const heightOf: Record<Role, number> = {
    text: options.textHeight ?? baseHeight,
    color: options.textHeight ?? baseHeight,
    stroke: options.strokeHeight ?? baseHeight,
    bridge: options.bridgeHeight ?? baseHeight,
    background: options.backgroundHeight ?? baseHeight,
    // (The hanger is part of another part, and takes its height.)
    hanger: baseHeight,
  };
  const raised = Boolean(options.raised && backgroundColor);
  if (options.mirrorBack && !backgroundColor) log('note', 'mirrorBack only applies with a background, so it is ignored');
  if (options.raised && !backgroundColor) log('note', 'raised only applies with a background, so it is ignored');
  const zOf = (role: Role) => (raised && role !== 'background' ? heightOf.background : 0);
  const filamentOverride: Partial<Record<Role, number>> = {
    text: options.textFilament,
    stroke: options.strokeFilament,
    bridge: options.bridgeFilament,
    background: options.backgroundFilament,
  };

  // Fonts.
  const loaded = await loadFont(options.font ?? 'Arial', options.fontIndex);
  const styled = resolveStyle(
    loaded.font,
    loaded.file,
    { bold: options.bold, italic: options.italic, synthetic: options.synthetic, variations: options.variations },
    libLog,
  );
  o.embolden = options.embolden ?? (styled.synthBold ? size * 0.02 : 0);
  o.slant = options.slant ?? (styled.synthItalic ? 12 : 0);
  const fonts: FontChoice[] = [{ font: styled.font, color: isColorFont(styled.font) }];
  const used: UsedFont[] = [{ name: styled.font.fullName, color: fonts[0]!.color, source: 'primary' }];
  for (const spec of options.fallbackFonts ?? []) {
    const f = (await loadFont(spec)).font;
    fonts.push({ font: f, color: isColorFont(f) });
    used.push({ name: f.fullName, color: isColorFont(f), source: 'fallback' });
  }
  const fontLabel = (f: UsedFont) => `${f.name}${f.color ? ' (color)' : ''}`;
  log('detail', fontLabel(used[0]!), 'font');
  if (used.length > 1) log('detail', used.slice(1).map(fontLabel).join(', '), 'fallback');
  const getEmojiFont = () => {
    const f = findEmojiFont();
    if (!f) return null;
    const entry: UsedFont = { name: f.fullName, color: true, source: 'emoji' };
    used.push(entry);
    log('detail', `${entry.name} (installed; pass --fallback-font to choose another)`, 'emoji');
    return { font: f, color: true };
  };

  // Layout.
  const { regions, solid } = renderText(fonts, text, o, { getEmojiFont, log: libLog });
  if (!solid.length) throw new TextrudeError('nothing to render');

  // Stroke: an outline around the whole design. For center/inside alignment the colored regions
  // are trimmed to make room for it.
  let stroke: Shape = [];
  let textRegions = regions;
  if (strokeWidth > 0) {
    const off = (s: Shape, d: number) => offset(s, d, join, miterLimit, tolerance);
    let outer = solid;
    let fillArea = solid;
    if (strokeAlign === 'outside') outer = off(solid, strokeWidth);
    else if (strokeAlign === 'center') [outer, fillArea] = [off(solid, strokeWidth / 2), off(solid, -strokeWidth / 2)];
    else if (strokeAlign === 'inside') fillArea = off(solid, -strokeWidth);
    else throw new TextrudeError('strokeAlign must be outside, center, or inside');
    if (strokeAlign !== 'outside') {
      fillArea = clean(fillArea, minArea);
      textRegions = regions.map((r) => ({ ...r, shape: clean(intersection(r.shape, fillArea), minArea) }));
    }
    stroke = clean(difference(outer, fillArea), minArea);
  }

  // Non-overlapping layers. Regions in the text color (or a user-chosen color) are "text";
  // colors that come from the font (emoji) are "color".
  const layers: Layer[] = [];
  for (const r of textRegions) {
    const c = r.color === 'fg' ? textColor : r.color;
    if (c && r.shape.length) layers.push({ role: r.color === 'fg' || r.user ? 'text' : 'color', color: c, shape: r.shape });
  }
  if (strokeColor && stroke.length) layers.push({ role: 'stroke', color: strokeColor, shape: stroke });
  if (!layers.length) throw new TextrudeError('nothing visible (text and stroke colors are both "none")');

  let connected: Shape | null = null;
  let mirrorSum = 0;
  let bridged: TextrudeResult['bridged'] = null;
  // The design before bridges and the background, which a hanger can hold on to.
  const design = options.hanger || options.hangerCount != null ? union(...layers.map((l) => l.shape)) : null;
  if (backgroundColor) {
    // A (rounded) plate behind everything, which also holds all the pieces together.
    const all = union(...layers.map((l) => l.shape));
    const b = bbox(all);
    mirrorSum = b.minX + b.maxX;
    const pad = options.backgroundPadding ?? size * 0.25;
    const plate = roundedRect(
      b.minX / SCALE - pad, b.minY / SCALE - pad, b.maxX / SCALE + pad, b.maxY / SCALE + pad,
      options.backgroundRadius ?? 0, tolerance,
    );
    // Inset, it shares a part with a same-colored stroke/text layer of the same height: carve the
    // plate around the *other* layers (rather than unioning two edge-adjacent shapes, which can
    // leave seams). Raised, everything else sits on top, so the plate stays solid.
    const sameAs = (l: Layer) => toHex(l.color) === toHex(backgroundColor) && heightOf[l.role] === heightOf.background;
    const target = raised ? undefined : (layers.find((l) => l.role === 'stroke' && sameAs(l)) ?? layers.find((l) => l.role === 'text' && sameAs(l)));
    if (raised) {
      layers.push({ role: 'background', color: backgroundColor, shape: plate });
    } else if (target) {
      const others = layers.filter((l) => l !== target).flatMap((l) => l.shape);
      target.shape = clean(difference(plate, others), minArea);
      target.roles = [target.role, 'background'];
    } else {
      layers.push({ role: 'background', color: backgroundColor, shape: clean(difference(plate, all), minArea) });
    }
    connected = plate;
    if (options.connect) log('note', 'background holds everything together, so no bridges are needed');
  } else if (options.connect) {
    const all = union(...layers.map((l) => l.shape));
    const width = options.bridgeWidth ?? (strokeWidth > 0 ? strokeWidth : size * 0.1);
    const placement = options.bridgePlacement ?? 'auto';
    if (!['auto', 'top', 'middle', 'bottom'].includes(placement)) {
      throw new TextrudeError(`bridgePlacement must be one of: auto, top, middle, bottom`);
    }
    const { bridges, count, islands } = makeBridges(all, width, tolerance, placement);
    if (count) {
      const bcolor =
        options.bridgeColor != null
          ? color(options.bridgeColor, 'bridgeColor')!
          : (layers.find((l) => l.role === 'stroke') ?? layers.find((l) => l.role === 'text') ?? layers[0]!).color;
      const target =
        layers.find((l) => l.role !== 'color' && toHex(l.color) === toHex(bcolor)) ?? layers.find((l) => toHex(l.color) === toHex(bcolor));
      if (target) {
        // Union with the full bar (which overlaps the target) so it fuses robustly, then carve
        // out the other regions to keep everything non-overlapping.
        const others = layers.filter((l) => l !== target).flatMap((l) => l.shape);
        target.shape = clean(difference(union(target.shape, bridges), others), minArea);
      } else {
        layers.push({ role: 'bridge', color: bcolor, shape: clean(difference(bridges, all), minArea) });
      }
      connected = union(all, bridges);
      const remaining = components(connected).length;
      bridged = { islands, bridges: count, remaining };
      log('success', `connected ${islands} pieces with ${count} bridge${count === 1 ? '' : 's'}`);
      if (remaining > 1) log('warn', `${remaining} separate pieces remain`);
    }
  }

  // Hanger: a ring on top, fused to the plate, or else to the part it sits on (taking its color
  // and height, so it prints flat with that part).
  const hangers: { cx: number; cy: number; hole: number; joint: number }[] = [];
  if (design) {
    const hole = options.hangerHole ?? 4;
    const ringWidth = options.hangerWidth ?? 2.5;
    const count = options.hangerCount ?? 1;
    const position = options.hangerPosition ?? 'center';
    const offsetX = options.hangerOffset ?? 0;
    const edge = options.hangerEdge;
    if (!(hole > 0)) throw new TextrudeError('hangerHole must be a positive number');
    if (!(ringWidth > 0)) throw new TextrudeError('hangerWidth must be a positive number');
    if (!Number.isInteger(count) || count < 1) throw new TextrudeError('hangerCount must be a whole number, at least 1');
    if (!['center', 'left', 'right'].includes(position)) throw new TextrudeError('hangerPosition must be one of: center, left, right');
    if (!Number.isFinite(offsetX)) throw new TextrudeError('hangerOffset must be a number');
    if (edge != null && !Number.isFinite(edge)) throw new TextrudeError('hangerEdge must be a number');
    if (count > 1 && options.hangerPosition && position !== 'center') {
      log('note', `with ${count} hangers, they're spread along the whole top, so hangerPosition is ignored (use hangerEdge or hangerOffset)`);
    }
    const body = connected ?? union(...layers.map((l) => l.shape));
    const placed = placeHangers(
      body,
      { hole, width: ringWidth, count, position, offset: offsetX, edge, tolerance },
      backgroundColor ? body : design,
    );
    if (placed.crowded) {
      const fit = placed.loops.length;
      log('warn', `only ${fit} hanger${fit === 1 ? '' : 's'} fit${fit === 1 ? 's' : ''} along the top without running into each other, so there ${fit === 1 ? 'is' : 'are'} ${fit}, not ${count}`);
    } else if (placed.narrowed) {
      const asked = edge ?? defaultHangerEdge(hole, ringWidth);
      log('note', `${count} hangers don't fit ${+asked.toFixed(2)} mm in from the ends, so the outer ones are ${placed.edge.toFixed(1)} mm in`);
    }
    for (const [i, loop] of placed.loops.entries()) {
      const overlap = (l: Layer) => Math.abs(area(intersection(l.shape, loop.outer)));
      const target = backgroundColor
        ? layers.find((l) => (l.roles ?? [l.role]).includes('background'))!
        : [...layers].sort((a, b) => Number(a.role === 'color') - Number(b.role === 'color') || overlap(b) - overlap(a))[0]!;
      const joined = union(target.shape, loop.ring);
      // Only inset layers share the hanger's volume. Raised letters need solid material below them.
      target.shape = raised ? joined : clean(difference(joined, layers.filter((l) => l !== target).flatMap((l) => l.shape)), minArea);
      const roles = target.roles ?? [target.role];
      if (!roles.includes('hanger')) target.roles = [...roles, 'hanger'];
      hangers.push({ cx: loop.x, cy: loop.y, hole, joint: loop.joint });
      if (loop.joint < ringWidth) {
        const which = count > 1 ? `hanger ${i + 1} of ${count}` : 'the hanger';
        log('warn', `${which} only joins the design at a thin spot (${loop.joint.toFixed(1)} mm wide): try moving it along the top, or adding a background`);
      }
    }
    const rings = union(...placed.loops.map((l) => l.ring));
    if (connected) connected = union(connected, rings);
    if (!backgroundColor && components(union(body, rings)).length > 1) {
      log('note', `the ${count > 1 ? 'hangers only hold the pieces they sit' : 'hanger only holds the piece it sits'} on: connect the pieces (or add a background) to hang the whole design`);
    }
  }

  // Map colors to the palette (filament slots) or merge them down to maxColors.
  if (palette) {
    const labs = palette.map(lab);
    for (const l of layers) {
      const i = nearestIndex(l.color, labs);
      l.color = palette[i]!;
      l.filament = i + 1;
    }
  } else if (options.maxColors) {
    const entries = new Map<string, { hex: string; color: RGB; area: number; fixed: boolean }>();
    for (const l of layers) {
      const hex = toHex(l.color);
      const e = entries.get(hex) ?? { hex, color: l.color, area: 0, fixed: false };
      e.area += Math.abs(area(l.shape));
      e.fixed ||= l.role !== 'color';
      entries.set(hex, e);
    }
    const map = reduceColors([...entries.values()], Math.max(1, Math.round(options.maxColors)));
    for (const l of layers) l.color = map.get(toHex(l.color))!;
  }

  // One part per (color, height, level).
  type Draft = Omit<Part, 'shape' | 'filament' | 'id'> & { shapes: Shape[]; filament?: number };
  const drafts: Draft[] = [];
  for (const l of layers) {
    const hex = toHex(l.color);
    const height = heightOf[l.role];
    const z = zOf(l.role);
    let part = drafts.find((p) => p.color === hex && p.height === height && p.z === z);
    if (!part) drafts.push((part = { color: hex, height, z, roles: [], shapes: [], filament: l.filament }));
    for (const role of l.roles ?? [l.role]) {
      if (!part.roles.includes(role)) part.roles.push(role);
      const f = filamentOverride[role];
      if (f != null) part.filament = f;
    }
    part.shapes.push(l.shape);
  }
  const hexOrder = [...new Set(drafts.map((p) => p.color))];
  let parts: Part[] = drafts.map(({ shapes, ...p }) => {
    const part = {
      ...p,
      id: `${p.roles.join('+')} ${p.color}`,
      filament: p.filament ?? hexOrder.indexOf(p.color) + 1,
      shape: shapes.length > 1 ? union(...shapes) : shapes[0]!,
    };
    if (p.filament == null) autoFilament.add(part);
    return part;
  });
  if (options.mirrorBack && backgroundColor && connected && !options.singlePath) {
    // Inset faces meet halfway through the original thickness. Raised faces share one solid plate.
    const front = raised ? parts.filter((p) => !p.roles.includes('background')) : parts;
    if (!raised) for (const p of front) p.height /= 2;
    const depth = Math.max(...front.map((p) => p.height));
    for (const p of parts) p.z += depth;
    const rear = front.map((p) => {
      const back: Part = {
        ...p, back: true, id: `back ${p.id}`, z: depth - p.height,
        // Reverse reflected rings to preserve the winding of outlines and holes.
        shape: p.shape.map((ring) => ring.map(({ X, Y }) => ({ X: mirrorSum - X, Y })).reverse()),
      };
      if (autoFilament.has(p)) autoFilament.add(back);
      return back;
    });
    // Cut rear inlays from the original silhouette so off-center hanger holes line up.
    const holder = rear.find((p) => p.roles.includes('hanger'));
    if (holder) {
      holder.shape = clean(difference(connected, rear.filter((p) => p !== holder).flatMap((p) => p.shape)), minArea);
    }
    parts.push(...rear);
  }
  if (options.singlePath) {
    const first = parts[0]!;
    const single = {
      ...first,
      id: `textrude ${first.color}`,
      // Raised parts stand on the plate, so the single part is as tall as the whole stack.
      height: raised ? Math.max(...parts.map((p) => p.z + p.height)) : first.height,
      z: 0,
      shape: connected ?? union(...parts.map((p) => p.shape)),
    };
    if (autoFilament.has(first)) autoFilament.add(single);
    parts = [single];
  }

  const box = bbox(parts.flatMap((p) => p.shape));
  const result: TextrudeResult = {
    text,
    fonts: used,
    parts,
    bridged,
    hangers: hangers.map((h) => ({
      x: +(h.cx - box.minX / SCALE).toFixed(3),
      y: +(h.cy - box.minY / SCALE).toFixed(3),
      hole: h.hole,
      joint: +h.joint.toFixed(3),
    })),
    width: (box.maxX - box.minX) / SCALE,
    depth: (box.maxY - box.minY) / SCALE,
    height: Math.max(...parts.map((p) => p.z + p.height)),
    toSVG({ flip, ...svg } = {}) {
      return writeSvg(
        paintOrder(parts).map((p) => ({ id: p.id.replace(/[^\w-]+/g, '-'), shape: p.shape, color: p.color })),
        { ...svg, mirror: svg.mirror ?? flip },
      );
    },
    to3MF(opts = {}) {
      return export3mf([{ name: plainName(text), parts }], palette, opts, log, result);
    },
    toPNG(opts = {}) {
      return renderPng(paintOrder(parts), opts);
    },
    toMeshes(opts = {}) {
      return partMeshes([parts], opts);
    },
  };
  resultInfo.set(result, { palette, log });
  return result;
}

/** Write objects (whose shapes share one coordinate space) to a 3MF, resolving the printer profile. */
export function export3mf(
  objects: (MeshObject & { parts: Part[] })[],
  palette: RGB[] | undefined,
  opts: ThreeMfExportOptions,
  log: (l: LogLevel, m: string) => void,
  size?: { width: number; depth: number },
): Uint8Array {
  const parts = objects.flatMap((o) => o.parts);
  let profile: PrinterProfile | null = null;
  if (typeof opts.printer === 'string') {
    const p = PRINTERS[opts.printer];
    if (!p) throw new TextrudeError(`unknown printer "${opts.printer}" (known: ${Object.keys(PRINTERS).join(', ')})`);
    profile = { ...p };
  } else if (opts.printer) {
    profile = { ...opts.printer };
  }
  if (profile) {
    if (opts.processPreset) profile.process = opts.processPreset;
    if (opts.filamentPreset) profile.filament = opts.filamentPreset;
    if (opts.bedType) profile.bedType = opts.bedType;
  }

  // Filament slots 1..N with their colors (palette slots keep their colors even if unused).
  const count = Math.max(...parts.map((p) => p.filament), palette?.length ?? 0);
  let projectConfig: string | null = null;
  if (profile) {
    const filamentColors = Array.from(
      { length: count },
      (_, i) => parts.find((p) => p.filament === i + 1)?.color ?? (palette?.[i] ? toHex(palette[i]) : '#ffffff'),
    );
    projectConfig = projectSettings(profile, filamentColors);
    if (profile.toolheads && count > profile.toolheads) {
      log('warn', `${count} filaments, but the ${profile.label} has ${profile.toolheads} toolheads (use --palette or --max-colors ${profile.toolheads})`);
    }
  } else if (count > 1) {
    log('note', "no printer profile given, so filament colors aren't embedded (the slicer keeps its current filament list)");
  }

  if (size && profile?.bedSize && (size.width > profile.bedSize[0] || size.depth > profile.bedSize[1])) {
    const [w, d] = profile.bedSize;
    log('warn', `the plate is ${size.width.toFixed(0)} × ${size.depth.toFixed(0)} mm, but the ${profile.label} bed is ${w} × ${d} mm`);
  }

  const position = opts.position ?? profile?.bedCenter ?? [100, 100];
  const name = opts.name ?? (objects.length === 1 ? objects[0]!.name : objects.map((o) => o.name).join(', '));
  const placed = objects.map((o) => {
    const zs = placeParts(o.parts, opts);
    return { name: o.name, parts: o.parts.map((p, i) => ({ ...p, z: zs[i] })) };
  });
  return write3mf(placed, { name, position, mirror: opts.flip, projectConfig });
}
