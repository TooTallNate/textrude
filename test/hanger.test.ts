import { describe, expect, it } from 'vitest';
import { textrude, type TextrudeOptions, type TextrudeResult } from '../src/index.js';
import { SCALE, Clipper, area, bbox, components, difference, intersection, roundedRect, union } from '../src/geometry.js';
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

/** A hole's center in design coordinates (`result.hangers` are relative to the top-left). */
function holeCenter(result: TextrudeResult, i = 0) {
  const b = bbox(result.parts.flatMap((p) => p.shape));
  return { x: b.minX / SCALE + result.hangers[i]!.x, y: b.minY / SCALE + result.hangers[i]!.y };
}

/** Checks every design with hangers needs: valid meshes, one piece, clear holes in rings. */
function expectGoodHanger(result: TextrudeResult, { hole = 4, width = 2.5, count = 1 } = {}) {
  for (const flip of [false, true]) {
    for (const m of checkMeshes(result.to3MF({ printer: 'snapmaker-u1', flip }))) {
      expect(m.badEdges, `${m.name}: bad edges`).toBe(0);
      expect(m.volume, `${m.name}: volume`).toBeGreaterThan(0);
    }
  }
  // One piece: the loops and everything else.
  expect(components(union(...result.parts.map((p) => p.shape)))).toHaveLength(1);
  expect(result.hangers).toHaveLength(count);
  // A part holds the loop (or the only part, merged into a single path).
  const holders = result.parts.length > 1 ? result.parts.filter((p) => p.roles.includes('hanger')) : result.parts;
  expect(holders.length).toBeGreaterThanOrEqual(1);
  if (count === 1) expect(holders).toHaveLength(1);

  const r = hole / 2;
  for (let i = 0; i < count; i++) {
    // The hole is empty (nothing at all in it), and ringed by material.
    const c = holeCenter(result, i);
    const disk = roundedRect(c.x - r * 0.98, c.y - r * 0.98, c.x + r * 0.98, c.y + r * 0.98, r, 0.01);
    for (const p of result.parts) expect(Math.abs(area(intersection(p.shape, disk))), `${p.id} in hole ${i + 1}`).toBeLessThan(1e-3);
    for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0]]) expect(solidAt(result, c.x + dx! * (r + width / 2), c.y + dy! * (r + width / 2))).toBe(true);
    // A single loop sticks out of the top: the top of the ring is the top of the whole design.
    // (Of several, some may sit lower, on shorter letters under them.)
    if (count === 1) expect(result.hangers[i]!.y).toBeCloseTo(r + width, 1);
    else expect(result.hangers[i]!.y).toBeGreaterThanOrEqual(r + width - 1e-3);
    // Neighboring loops are kept apart.
    if (i) expect(result.hangers[i]!.x - result.hangers[i - 1]!.x).toBeGreaterThanOrEqual(2 * (r + width) + 1 - 1e-6);
  }
  return holders[0]!;
}

describe('hanger', () => {
  it('is off by default', async () => {
    const result = await render('Hi', { connect: true });
    expect(result.hangers).toEqual([]);
    expect(result.parts.some((p) => p.roles.includes('hanger'))).toBe(false);
  });

  it('defaults to a 4 mm hole in a 2.5 mm ring, centered on top', async () => {
    const plain = await render('Noel', { background: 'navy' });
    const result = await render('Noel', { background: 'navy', hanger: true });
    expectGoodHanger(result);
    expect(result.hangers[0]!.hole).toBe(4);
    expect(result.hangers[0]!.x).toBeCloseTo(result.width / 2, 2);
    // The ring adds height above the design, but no width.
    expect(result.width).toBeCloseTo(plain.width, 3);
    expect(result.depth).toBeGreaterThan(plain.depth + 3);
    expect(result.depth).toBeLessThan(plain.depth + 9);
    expect(result.hangers[0]!.joint).toBeGreaterThanOrEqual(2.5);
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

  for (const [name, text, options] of modes) {
    const count = text.length >= 8 ? 3 : 2;
    it(`makes one piece with ${count} loops: ${name}`, async () => {
      expectGoodHanger(await render(text, { ...options, hanger: true, hangerCount: count }), { count });
    });
  }

  it('keeps a single loop where it was', async () => {
    // Positions from before multiple loops existed.
    const cases: [string, TextrudeOptions, number][] = [
      ['Ethan', { connect: true }, 33.068],
      ['Noel', { background: 'navy', hangerPosition: 'left' }, 4.5],
      ['Joy', { strokeWidth: 2, connect: true, hangerOffset: 3 }, 12.377],
      ['HI YO', { connect: true }, 27.552],
    ];
    for (const [text, options, x] of cases) {
      const one = await render(text, { ...options, hanger: true });
      expect(one.hangers.map((h) => h.x)).toEqual([x]);
      const counted = await render(text, { ...options, hangerCount: 1 });
      expect(counted.hangers).toEqual(one.hangers);
      expect(counted.parts.map((p) => p.shape)).toEqual(one.parts.map((p) => p.shape));
    }
  });

  it('spaces several loops evenly, the edge distance in from the ends', async () => {
    const opts: TextrudeOptions = { color: 'white', background: 'navy', backgroundRadius: 2 };
    for (const count of [2, 3]) {
      const result = await render('MERRY CHRISTMAS', { ...opts, hangerCount: count });
      expectGoodHanger(result, { count });
      const xs = result.hangers.map((h) => h.x);
      // The default edge: the outer radius (2 + 2.5) plus 3 mm.
      expect(xs[0]).toBeCloseTo(7.5, 2);
      expect(xs[count - 1]).toBeCloseTo(result.width - 7.5, 2);
      const gaps = xs.slice(1).map((x, i) => x - xs[i]!);
      for (const g of gaps) expect(g).toBeCloseTo(gaps[0]!, 2);
      // (Every loop sits at the same height.)
      expect(new Set(result.hangers.map((h) => h.y)).size).toBe(1);
    }

    const edged = await render('MERRY CHRISTMAS', { ...opts, hangerCount: 3, hangerEdge: 20 });
    expect(edged.hangers.map((h) => h.x)).toEqual([20, edged.width / 2, edged.width - 20].map((x) => expect.closeTo(x, 2)));
    const shifted = await render('MERRY CHRISTMAS', { ...opts, hangerCount: 3, hangerEdge: 20, hangerOffset: 4 });
    expect(shifted.hangers.map((h) => h.x)).toEqual(edged.hangers.map((h) => expect.closeTo(h.x + 4, 2)));
  });

  it('spaces loops symmetrically on letters, and fuses each one', async () => {
    const result = await render('MERRY CHRISTMAS', { color: 'red', strokeWidth: 2, strokeColor: 'white', connect: true, hangerCount: 2 });
    expectGoodHanger(result, { count: 2 });
    for (const h of result.hangers) expect(h.joint).toBeGreaterThanOrEqual(2.5);
    // Each loop may slide over to a letter it can hold on to, but not far.
    const xs = result.hangers.map((h) => h.x);
    expect(Math.abs(xs[0]! - 7.5)).toBeLessThan(5);
    expect(Math.abs(result.width - xs[1]! - 7.5)).toBeLessThan(5);
  });

  it('moves the outer loops toward the ends, or makes fewer, when they do not fit', async () => {
    const logs: string[] = [];
    const tight = await render('Hi', { strokeWidth: 2, connect: true, hangerCount: 2 }, logs);
    expectGoodHanger(tight, { count: 2 });
    expect(logs.some((l) => /^note: 2 hangers don't fit 7\.5 mm in from the ends, so the outer ones are [\d.]+ mm in/.test(l))).toBe(true);
    expect(tight.hangers[0]!.x).toBeLessThan(7.5);

    const crowded: string[] = [];
    const few = await render('Hi', { strokeWidth: 2, connect: true, hangerCount: 5 }, crowded);
    expect(few.hangers.length).toBeLessThan(5);
    expectGoodHanger(few, { count: few.hangers.length });
    expect(crowded.some((l) => /^warn: only \d hangers? fits? along the top without running into each other/.test(l))).toBe(true);
  });

  it('notes that the position only applies to a single loop', async () => {
    const logs: string[] = [];
    await render('Noel', { background: 'navy', hangerCount: 2, hangerPosition: 'left' }, logs);
    expect(logs.some((l) => /^note: with 2 hangers.*hangerPosition is ignored/.test(l))).toBe(true);
  });

  it('belongs to the background, as thick as the plate', async () => {
    const inset = await render('Noel', { color: 'white', background: 'navy', hanger: true });
    expect(inset.parts.find((p) => p.roles.includes('hanger'))!.roles).toEqual(['background', 'hanger']);

    const raised = await render('Noel', { color: 'white', background: 'navy', raised: true, height: 2, textHeight: 1, hanger: true });
    const holder = raised.parts.find((p) => p.roles.includes('hanger'))!;
    expect(holder.roles).toEqual(['background', 'hanger']);
    expect([holder.z, holder.height]).toEqual([0, 2]);
    // Raised parts stay on the plate; the loop is plate only.
    const text = raised.parts.find((p) => p.roles.includes('text'))!;
    expect(text.z).toBe(2);
    expect(difference(text.shape, holder.shape)).toEqual([]);

    const merged = await render('Noel', { strokeWidth: 1.5, background: 'navy', hanger: true });
    expect(merged.parts.find((p) => p.roles.includes('hanger'))!.roles).toEqual(['stroke', 'background', 'hanger']);
  });

  it('belongs to the outline (the outermost part) without a background', async () => {
    const result = await render('Noel', { color: 'red', strokeWidth: 2, strokeColor: 'white', strokeHeight: 1.5, connect: true, hanger: true });
    const holder = result.parts.find((p) => p.roles.includes('hanger'))!;
    expect(holder.color).toBe('#ffffff');
    expect(holder.height).toBe(1.5);
  });

  it('splits inset lettering across two flat faces without moving the hanger', async () => {
    const opts = { background: 'navy', hanger: true, hangerOffset: 6, strokeWidth: 1, height: 2 };
    const plain = await render('Fork', opts);
    const result = await render('Fork', { ...opts, mirrorBack: true });
    expect(result.height).toBe(2);
    expect(result.hangers).toEqual(plain.hangers);
    expect(result.toSVG()).toEqual(plain.toSVG());
    const silhouette = union(...plain.parts.map((p) => p.shape));
    const { minX, maxX } = bbox(silhouette);
    for (const back of [false, true]) {
      const face = result.parts.filter((p) => Boolean(p.back) === back);
      expect(face).toHaveLength(2);
      expect(face.every((p) => p.height === 1 && p.z === (back ? 0 : 1))).toBe(true);
      const filled = union(...face.map((p) => p.shape));
      expect(difference(silhouette, filled)).toEqual([]);
      expect(difference(filled, silhouette)).toEqual([]);
      const text = face.find((p) => p.roles.includes('text'))!;
      const visible = back ? text.shape.map((r) => r.map(({ X, Y }) => ({ X: minX + maxX - X, Y }))) : text.shape;
      expect(difference(plain.parts.find((p) => p.roles.includes('text'))!.shape, visible)).toEqual([]);
    }
    for (const m of checkMeshes(result.to3MF())) expect(m.badEdges).toBe(0);
  });

  it('mirrors the relief across a single solid plate with hangers', async () => {
    const result = await render('Rib', {
      background: 'navy', raised: true, mirrorBack: true, hangerCount: 2, textHeight: 1, strokeWidth: 1, strokeHeight: 0.5,
    });
    const plate = expectGoodHanger(result, { count: 2 });
    expect(result.height).toBe(4);
    expect([plate.z, plate.height]).toEqual([1, 2]);
    const { minX, maxX } = bbox(plate.shape);
    for (const role of ['text', 'stroke'] as const) {
      const pair = result.parts.filter((p) => p.roles.includes(role));
      expect(pair).toHaveLength(2);
      const front = pair.find((p) => p.z === 3)!;
      const back = pair.find((p) => p.z < 1)!;
      expect(back.z + back.height).toBe(1);
      expect(back.filament).toBe(front.filament);
      expect(difference(back.shape, plate.shape)).toEqual([]);
      const reflected = back.shape.map((ring) => ring.map(({ X, Y }) => ({ X: minX + maxX - X, Y })));
      expect(area(intersection(front.shape, reflected))).toBeCloseTo(area(front.shape), 5);
    }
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
    expect(big.hangers[0]!.hole).toBe(6);

    const center = await render('Noel', opts);
    const left = await render('Noel', { ...opts, hangerPosition: 'left' });
    const right = await render('Noel', { ...opts, hangerPosition: 'right' });
    const moved = await render('Noel', { ...opts, hangerOffset: 5 });
    for (const r of [left, right, moved]) expectGoodHanger(r);
    expect(left.hangers[0]!.x).toBeLessThan(center.hangers[0]!.x - 10);
    expect(right.hangers[0]!.x).toBeGreaterThan(center.hangers[0]!.x + 10);
    expect(moved.hangers[0]!.x).toBeCloseTo(center.hangers[0]!.x + 5, 1);
    // On a plate, left and right are flush with the plate's ends... less its rounded corners.
    expect(left.hangers[0]!.x).toBeLessThan(15);
    expect(right.hangers[0]!.x).toBeGreaterThan(right.width - 15);
  });

  it('moves off a gap between words onto a letter', async () => {
    const result = await render('HI YO', { connect: true, hanger: true });
    expectGoodHanger(result);
    expect(result.hangers[0]!.joint).toBeGreaterThanOrEqual(2.5);
  });

  it('warns when it can only join at a thin spot', async () => {
    const logs: string[] = [];
    const result = await render('l', { size: 10, hanger: true }, logs);
    expect(result.hangers[0]!.joint).toBeLessThan(2.5);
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
    await expect(render('Hi', { hangerCount: 0 })).rejects.toThrow(/hangerCount/);
    await expect(render('Hi', { hangerCount: 1.5 })).rejects.toThrow(/hangerCount/);
  });
});
