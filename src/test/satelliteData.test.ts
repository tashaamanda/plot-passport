import { describe, it, expect } from "vitest";
import { paintOverlay, FOREST_COLOUR, LOSS_COLOUR, packRGBA, type SatelliteData } from "../satelliteData";
import { chooseScale, MAX_PAINT_PIXELS } from "../satelliteLayer";

// 4x4 JRC grid (res 0.1) over west 0 / north 0; Hansen mask 2x2 (res 0.2).
const data: SatelliteData = {
  jrc: {
    data: Uint8Array.from([1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1]),
    width: 4, height: 4, west: 0, north: 0, res: 0.1,
  },
  hansenLoss: { data: Uint8Array.from([0, 0, 0, 1]), width: 2, height: 2, west: 0, north: 0, res: 0.2 },
};

describe("paintOverlay", () => {
  it("paints one square per JRC forest pixel and one per Hansen loss pixel", () => {
    // 8x8 canvas covering exactly the grid: each JRC pixel = 2x2 canvas px.
    const W = 8, H = 8;
    const forest = new Uint32Array(W * H);
    const loss = new Uint32Array(W * H);
    const n = paintOverlay(data, { width: W, height: H, lng: (x) => (x + 0.5) * 0.05, lat: (y) => -(y + 0.5) * 0.05 }, forest, loss);
    expect(n.forest).toBe(8 * 4); // 8 forest JRC pixels x 4 canvas px
    expect(n.loss).toBe(16); // one Hansen pixel = 4x4 canvas px
    expect(forest[0]).toBe(FOREST_COLOUR);
    expect(forest[3]).toBe(FOREST_COLOUR);
    expect(forest[4]).toBe(0);
    expect(loss[5 * W + 5]).toBe(LOSS_COLOUR);
    expect(loss[0]).toBe(0);
  });
  it("paints nothing outside the data", () => {
    const forest = new Uint32Array(4);
    const loss = new Uint32Array(4);
    const n = paintOverlay(data, { width: 2, height: 2, lng: () => 50, lat: () => 50 }, forest, loss);
    expect(n).toEqual({ forest: 0, loss: 0 });
  });
  it("uses the specified colours: Laurel 35%, brick 70%", () => {
    expect(FOREST_COLOUR).toBe(packRGBA(0xaf, 0xb5, 0x9d, 89));
    expect(LOSS_COLOUR).toBe(packRGBA(0xa8, 0x45, 0x2f, 179));
  });
});

describe("chooseScale", () => {
  it("keeps full resolution for a phone and drops it for a huge window", () => {
    expect(chooseScale(470, 500, 3)).toBe(2);
    expect(chooseScale(3000, 2000, 2) * chooseScale(3000, 2000, 2) * 6_000_000).toBeLessThanOrEqual(MAX_PAINT_PIXELS);
  });
});
