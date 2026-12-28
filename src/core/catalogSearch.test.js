import { describe, it, expect } from "vitest";
import { searchCatalog } from "./catalogSearch.js";

const rows = [
  ["16.U511/SM-2800X2070", "D.P.Biały gr.16 mm U511/SM.", "m2", 26.86],
  ["16.U511/SM-2800X2070  II GAT", "D.P.Biały.16 mm U511/SM. II gat.", "m2", 26.86],
  ["16.U8685/SM-2800X2070", "D.P.Biel Alpejska gr.16 mm", "m2", 28.29],
  ["MDF BIAŁY 16", "Płyta MDF biała gr.16", "m2", 0],
  ["18.U511/SM-2800X2070", "D.P.Biały gr.18 mm", "m2", 27],
  ["LISTWA", "Listwa 160x1600 biała", "szt.", 1],
  ["025.16,4 PŁ CDF", "BIAŁA Płyta CDF gr 16,4 mm", "m2", 200],
];
const codes = (q) => searchCatalog(rows, q).rows.map((r) => r[0]);

describe("searchCatalog", () => {
  it("słowa w dowolnej kolejności, odmiana i „biel”; II gatunek na końcu", () => {
    const expected = ["16.U511/SM-2800X2070", "16.U8685/SM-2800X2070", "MDF BIAŁY 16", "16.U511/SM-2800X2070  II GAT"];
    expect(codes("biała 16")).toEqual(expected);
    expect(codes("16mm BIALY")).toEqual(expected);
  });

  it("kod i fragment nazwy bez polskich znaków", () => {
    expect(codes("u511 18")).toEqual(["18.U511/SM-2800X2070"]);
    expect(codes("alpejska")).toEqual(["16.U8685/SM-2800X2070"]);
    expect(codes("16,4")).toEqual(["025.16,4 PŁ CDF"]);
  });

  it("puste zapytanie nic nie zwraca, limit nie zmienia licznika", () => {
    expect(searchCatalog(rows, "  ")).toEqual({ rows: [], total: 0 });
    const r = searchCatalog(rows, "biała", 2);
    expect(r.rows).toHaveLength(2);
    expect(r.total).toBe(7);
  });
});
