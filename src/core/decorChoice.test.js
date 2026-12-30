import { describe, it, expect } from "vitest";
import { decorKey, nameThickness } from "./decorThicknessKey.js";
import { decorChoices } from "./decorChoice.js";
import { catalogLabels, legendMaterialSuggestions } from "./materialCatalog.js";
import { decorThickness } from "./boardThickness.js";

describe("dekor bez grubości na listach", () => {
  it("decorKey usuwa grubość, także podaną w nawiasie", () => {
    expect(decorKey("Egger H3311 TM28/ST28 18mm (18.6mm) Dąb")).toBe("Egger H3311 TM28/ST28 Dąb");
    expect(decorKey("HDF biały 3 mm")).toBe("HDF biały");
    expect(decorKey("Egger W908 SM 18mm 2800x2070")).toBe("Egger W908 SM 2800x2070");
  });

  it("listy nie mają grubości ani powtórzeń, są Woodeco, CLEAF i Kronospan", () => {
    const list = legendMaterialSuggestions({});
    expect(list.filter((l) => decorThickness(l))).toEqual([]);
    expect(new Set(list).size).toBe(list.length);
    for (const p of ["Egger ", "Woodeco ", "CLEAF ", "Kronospan ", "Swiss Krono "]) expect(list.some((l) => l.startsWith(p))).toBe(true);
  });

  it("każda pozycja z katalogu z grubością dostaje pełną nazwę z grubością", () => {
    for (const label of catalogLabels({})) {
      const choices = decorChoices(label, {});
      if (!choices) continue;
      for (const c of choices) expect(nameThickness(c.label)).toBe(c.thickness);
    }
  });

  it("kilka grubości do wyboru", () => {
    const w = decorChoices("Egger W1000 ST9 Biały Premium", {});
    expect(w.map((c) => c.thickness)).toEqual(expect.arrayContaining([10, 18, 25]));
    expect(w.find((c) => c.thickness === 18).label).toBe("Egger W1000 ST9 18mm Biały Premium");
    const sk = decorChoices("Swiss Krono D3025 OW Dąb Sonoma", {});
    expect(sk.map((c) => c.thickness)).toEqual(expect.arrayContaining([16, 18]));
    expect(sk.find((c) => c.thickness === 16).label).toBe("Swiss Krono D3025 OW 16mm Dąb Sonoma");
  });

  it("nazwa z grubością i wpis spoza katalogu zostają bez zmian", () => {
    expect(decorChoices("Egger W1000 ST9 18mm Biały Premium", {})).toBeNull();
    expect(decorChoices("Coś własnego", {})).toBeNull();
    expect(decorChoices("", {})).toBeNull();
  });

  it("własna pozycja projektu z grubością", () => {
    const p = { materialCatalog: [{ producer: "", code: "", name: "Sklejka brzozowa 15mm" }] };
    expect(catalogLabels(p)).toContain("Sklejka brzozowa");
    expect(decorChoices("Sklejka brzozowa", p)).toEqual([{ thickness: 15, label: "Sklejka brzozowa 15mm" }]);
  });
});

describe("pozostałe płyty", () => {
  it("cienkie płyty (HDF, sklejka) też dostają grubość po wyborze", () => {
    expect(decorChoices("HDF Woodeco HD3000 Dąb Sonoma", {})).toEqual([{ thickness: 3, label: "HDF Woodeco HD3000 Dąb Sonoma 3mm" }]);
  });

  it("MDF Kronospan, Swiss Krono, Pfleiderer i akryl są na listach", () => {
    const list = catalogLabels({});
    expect(decorChoices("MDF Kronospan 110 SM Biały Korpusowy Dwustronna PLUS", {}).length).toBeGreaterThan(5);
    expect(list.some((l) => l.startsWith("Swiss Krono MDF U190"))).toBe(true);
    expect(decorChoices("Pfleiderer R20027 RU Dąb Lancelot", {})).toEqual([{ thickness: 18, label: "Pfleiderer R20027 RU 18mm Dąb Lancelot" }]);
    expect(list.some((l) => l.startsWith("Akryl "))).toBe(true);
    expect(list.some((l) => l.startsWith("Laminat "))).toBe(false);
  });

  it("żadna pozycja nie zostaje bez grubości, gdy katalog ją zna", () => {
    const bare = catalogLabels({}).filter((l) => !decorChoices(l, {}) && !/^(HDF biały|Finsa)/.test(l));
    expect(bare).toEqual([]);
  });
});
