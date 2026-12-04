import { describe, expect, it } from 'vitest';
import { textrude, type TextrudeOptions, type TextrudeResult } from '../src/index.js';
import { SCALE, Clipper, area, bbox, components, intersection, roundedRect, union } from '../src/geometry.js';
import { INTER, TWEMOJI, checkMeshes } from './helpers.js';

const base: TextrudeOptions = { font: INTER, fallbackFonts: [TWEMOJI], size: 20 };

async function render(text: string, options: TextrudeOptions = {}, logs?: string[]) {
  return textrude(text, { ...base, ...options, onLog: logs && ((e) => logs.push(`${e.level}: ${e.message}`)) });
}

/** Whether a point (mm, design coordinates) is inside any part. */
function solidAt(result: TextrudeResult, x: number, y: number) {
  const all = union(...result.parts.map((p) => p.shape));
  const pt = { X: Math.round(x * SCALE), Y: Math.round(y * SCALE) };
  // Nonzero winding over every ring (holes wind the other way).
  let winding = 0;
  for (const ring of all) if (Clipper.PointInPolygon(pt, ring) !== 0) winding += Clipper.Orientation(ring) ? 1 : -1;
  return winding !== 0;
}

/** The hole's center in design coordinates (`result.hanger` is relative to the top-left). */
function holeCenter(result: TextrudeResult) {
  const b = bbox(result.parts.flatMap((p) => p.shape));
  return { x: b.minX / SCALE + result.hanger!.x, y: b.minY / SCALE + result.hanger!.y };
}

/** Checks every design with a hanger needs: valid meshes, one piece, a clear hole in a ring. */
function expectGoodHanger(result: TextrudeResult, { hole = 4, width = 2.5 } = {}) {
  for (const flip of [false, true]) {
    for (const m of checkMeshes(result.to3MF({ printer: 'snapmaker-u1', flip }))) {
      expect(m.badEdges, `${m.name}: bad edges`).toBe(0);
      expect(m.volume, `${m.name}: volume`).toBeGreaterThan(0);
    }
  }
  // One piece: the loop and everything else.
  expect(components(union(...result.parts.map((p) => p.shape)))).toHaveLength(1);
  // Exactly one part holds the loop (or the only part, merged into a single path).
  const holders = result.parts.length > 1 ? result.parts.filter((p) => p.roles.includes('hanger')) : result.parts;
  expect(holders).toHaveLength(1);

  // The hole is empty (nothing at all in it), and ringed by the holder's material.
  const c = holeCenter(result);
  const r = hole / 2;
  const disk = roundedRect(c.x - r * 0.98, c.y - r * 0.98, c.x + r * 0.98, c.y + r * 0.98, r, 0.01);
  for (const p of result.parts) expect(Math.abs(area(intersection(p.shape, disk))), `${p.id} in the hole`).toBeLessThan(1e-3);
  for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0]]) expect(solidAt(result, c.x + dx! * (r + width / 2), c.y + dy! * (r + width / 2))).toBe(true);
  // The loop sticks out of the top: the top of the ring is the top of the whole design.
  expect(result.hanger!.y).toBeCloseTo(r + width, 1);
  return holders[0]!;
}

describe('hanger', () => {
  it('is off by default', async () => {
    const result = await render('Hi', { connect: true });
    expect(result.hanger).toBeNull();
    expect(result.parts.some((p) => p.roles.includes('hanger'))).toBe(false);
  });

  it('defaults to a 4 mm hole in a 2.5 mm ring, centered on top', async () => {
    const plain = await render('Noel', { background: 'navy' });
    const result = await render('Noel', { background: 'navy', hanger: true });
    expectGoodHanger(result);
    expect(result.hanger!.hole).toBe(4);
    expect(result.hanger!.x).toBeCloseTo(result.width / 2, 2);
    // The ring adds height above the design, but no width.
    expect(result.width).toBeCloseTo(plain.width, 3);
    expect(result.depth).toBeGreaterThan(plain.depth + 3);
    expect(result.depth).toBeLessThan(plain.depth + 9);
    expect(result.hanger!.joint).toBeGreaterThanOrEqual(2.5);
  });

  const modes: [string, string, TextrudeOptions][] = [
    ['letters connected by bridges', 'Ethan', { connect: true }],
    ['outline + bridges', 'MERRY XMAS', { color: 'red', strokeWidth: 2, strokeColor: 'white', connect: true }],
    ['background plate', 'Ethan', { color: 'white', background: '#b91c1c', backgroundRadius: 999 }],
    ['background, outline merged into it', 'Noel', { strokeWidth: 1.5, background: 'navy', backgroundRadius: 4 }],
    // (The loop dips deeper than the padding, into the letters.)
    ['background, little padding', 'Noel', { background: 'navy', backgroundPadding: 1 }],
    ['raised on a background', 'Joy', { background: 'gold', raised: true, textHeight: 1 }],
    ['raised outline on a background', 'Joy 🎄', { strokeWidth: 1, strokeColor: 'white', background: 'green', raised: true }],
    ['taller text', 'Ho Ho Ho', { strokeWidth: 1.5, connect: true, textHeight: 3 }],
    ['letter colors', 'Rainbow', { letterColors: ['red', 'orange', 'gold', 'green'], strokeWidth: 1.5, connect: true }],
    ['multi-line', 'Merry\nChristmas', { align: 'center', strokeWidth: 1.5, connect: true }],
    ['single path', 'Ethan', { strokeWidth: 1.5, connect: true, singlePath: true }],
    ['palette', 'Noel', { strokeWidth: 1.5, connect: true, palette: ['white', 'red', 'green'] }],
  ];
  for (const [name, text, options] of modes) {
    it(`makes one piece: ${name}`, async () => {
      expectGoodHanger(await render(text, { ...options, hanger: true }));
    });
  }

  it('belongs to the background, as thick as the plate', async () => {
    const inset = await render('Noel', { color: 'white', background: 'navy', hanger: true });
    expect(inset.parts.find((p) => p.roles.includes('hanger'))!.roles).toEqual(['background', 'hanger']);

    const raised = await render('Noel', { color: 'white', background: 'navy', raised: true, height: 2, textHeight: 1, hanger: true });
    const holder = raised.parts.find((p) => p.roles.includes('hanger'))!;
    expect(holder.roles).toEqual(['background', 'hanger']);
    expect([holder.z, holder.height]).toEqual([0, 2]);
    // Raised parts stay on the plate; the loop is plate only.
    expect(raised.parts.find((p) => p.roles.includes('text'))!.z).toBe(2);

    const merged = await render('Noel', { strokeWidth: 1.5, background: 'navy', hanger: true });
    expect(merged.parts.find((p) => p.roles.includes('hanger'))!.roles).toEqual(['stroke', 'background', 'hanger']);
  });

  it('belongs to the outline (the outermost part) without a background', async () => {
    const result = await render('Noel', { color: 'red', strokeWidth: 2, strokeColor: 'white', strokeHeight: 1.5, connect: true, hanger: true });
    const holder = result.parts.find((p) => p.roles.includes('hanger'))!;
    expect(holder.color).toBe('#ffffff');
    expect(holder.height).toBe(1.5);
  });

  it('places the hole as the stacked part prints, flipped or not', async () => {
    const result = await render('Noel', { background: 'navy', raised: true, textHeight: 1, hanger: true });
    for (const flip of [false, true]) {
      const meshes = checkMeshes(result.to3MF({ flip }));
      const plate = meshes.find((m) => m.name.startsWith('background'))!;
      expect([plate.minZ, plate.maxZ]).toEqual(flip ? [1, 3] : [0, 2]);
    }
  });

  it('takes the hole size, ring width, position, and offset', async () => {
    const opts: TextrudeOptions = { strokeWidth: 1.5, background: 'navy', backgroundRadius: 3, hanger: true };
    const big = await render('Noel', { ...opts, hangerHole: 6, hangerWidth: 3 });
    expectGoodHanger(big, { hole: 6, width: 3 });
    expect(big.hanger!.hole).toBe(6);

    const center = await render('Noel', opts);
    const left = await render('Noel', { ...opts, hangerPosition: 'left' });
    const right = await render('Noel', { ...opts, hangerPosition: 'right' });
    const moved = await render('Noel', { ...opts, hangerOffset: 5 });
    for (const r of [left, right, moved]) expectGoodHanger(r);
    expect(left.hanger!.x).toBeLessThan(center.hanger!.x - 10);
    expect(right.hanger!.x).toBeGreaterThan(center.hanger!.x + 10);
    expect(moved.hanger!.x).toBeCloseTo(center.hanger!.x + 5, 1);
    // On a plate, left and right are flush with the plate's ends... less its rounded corners.
    expect(left.hanger!.x).toBeLessThan(15);
    expect(right.hanger!.x).toBeGreaterThan(right.width - 15);
  });

  it('moves off a gap between words onto a letter', async () => {
    const result = await render('HI YO', { connect: true, hanger: true });
    expectGoodHanger(result);
    expect(result.hanger!.joint).toBeGreaterThanOrEqual(2.5);
  });

  it('warns when it can only join at a thin spot', async () => {
    const logs: string[] = [];
    const result = await render('l', { size: 10, hanger: true }, logs);
    expect(result.hanger!.joint).toBeLessThan(2.5);
    expect(logs.some((l) => /^warn: the hanger only joins the design at a thin spot/.test(l))).toBe(true);
  });

  it('notes when the pieces are not connected', async () => {
    const logs: string[] = [];
    await render('Ho Ho', { hanger: true }, logs);
    expect(logs.some((l) => /^note: the hanger only holds the piece it sits on/.test(l))).toBe(true);
    const quiet: string[] = [];
    await render('Ho Ho', { hanger: true, connect: true }, quiet);
    expect(quiet.some((l) => /hanger only holds/.test(l))).toBe(false);
  });

  it('rejects bad sizes and positions', async () => {
    await expect(render('Hi', { hanger: true, hangerHole: 0 })).rejects.toThrow(/hangerHole/);
    await expect(render('Hi', { hanger: true, hangerWidth: -1 })).rejects.toThrow(/hangerWidth/);
    await expect(render('Hi', { hanger: true, hangerPosition: 'top' as 'left' })).rejects.toThrow(/hangerPosition/);
  });
});
