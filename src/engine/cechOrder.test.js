import fs from "node:fs";
import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildCechOrders, cechEdgeCounts, cechMaterialCode, cechDescription } from "./cechOrder.js";
import { fillCechPdf } from "./cechPdf.js";

const project = {
  materials: { boardThickness: 18, decors: { Korpus: "Kronospan 8685 BS Biel Alpejska", Plecy: "HDF biały 3 mm" } },
};
const row = (over) => ({ category: "Korpus", name: "Bok", length: 720, width: 510, qty: 2, edges: [true, false, true, true], ...over });

describe("zamówienie CECH", () => {
  it("podaje kod dekoru, a okleinę liczy wg wymiaru", () => {
    expect(cechMaterialCode(row(), project)).toBe("8685 BS");
    expect(cechEdgeCounts(720, 510, [true, false, true, true])).toEqual({ height: 1, width: 2 });
    expect(cechEdgeCounts(100, 510, [true, false, true, true])).toEqual({ height: 2, width: 1 });
    expect(cechEdgeCounts(720, 510, [true, true, true, true], false)).toEqual({ height: 0, width: 0 });
    expect(cechDescription({ name: "Bok", furnitureCode: "M1" })).toBe("M1 Bok");
  });

  it("dzieli na grubości i po 100 pozycji", () => {
    const rows = [row({ category: "Plecy", name: "Plecy" }), ...Array.from({ length: 101 }, () => row())];
    const orders = buildCechOrders(rows, project);
    expect(orders.map((o) => [o.thickness, o.index, o.count, o.rows.length])).toEqual([[18, 1, 2, 100], [18, 2, 2, 1], [3, 1, 1, 1]]);
  });

  it("wypełnia formularz i usuwa puste strony", async () => {
    const [order] = buildCechOrders(Array.from({ length: 17 }, () => row({ name: "Półka łączona" })), project);
    const bytes = await fillCechPdf(
      fs.readFileSync("public/cech-formularz.pdf"),
      fs.readFileSync("node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf"),
      order, { company: "Stolarnia Łąka", orderNo: "1" },
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  });
});
