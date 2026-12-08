import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { solidPng } from "@/modules/wallet/png";

describe("solidPng", () => {
  it("genera un PNG valido del tamano y color pedidos", async () => {
    const buf = solidPng(29, 17, [30, 60, 90]);
    const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([29, 17, 3]);
    expect([...data.subarray(0, 3)]).toEqual([30, 60, 90]);
    expect([...data.subarray(data.length - 3)]).toEqual([30, 60, 90]);
  });
  it("funciona con los tamanos que exige Apple", async () => {
    for (const [w, h] of [[29, 29], [58, 58], [87, 87], [160, 50], [320, 100]] as const) {
      const m = await sharp(solidPng(w, h, [0, 0, 0])).metadata();
      expect([m.width, m.height, m.format]).toEqual([w, h, "png"]);
    }
  });
});
