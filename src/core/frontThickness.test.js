import { describe, it, expect } from "vitest";
import { frontThickness } from "./boardThickness.js";
import { frontAllowance } from "./wallFill.js";
import { applyProjectKorpusThickness } from "./korpusDecorChange.js";

const project = () => ({
  materials: { boardThickness: 18 },
  front: {},
  modules: [],
  pricing: { frontMaterials: [{ id: "a", name: "Standard" }, { id: "b", name: "Egger W1000 ST9 25mm Biały" }, { id: "c", name: "Lakier" }] },
});

describe("grubość frontu z materiału", () => {
  it("z nazwy, z płyty lakieru, inaczej z projektu", () => {
    const p = project();
    expect(frontThickness({ materialId: "b" }, p)).toBe(25);
    expect(frontThickness({ materialId: "c" }, p)).toBe(18);
    p.materials.boardThickness = 19;
    expect(frontThickness({ materialId: "a" }, p)).toBe(19);
  });

  it("lico frontów liczy się z najgrubszego frontu szafki", () => {
    const p = project();
    const mod = { elements: [{ typ: "front", materialId: "a" }, { typ: "front", materialId: "b" }] };
    expect(frontAllowance(p, mod) - frontAllowance(p)).toBe(7);
  });
});

describe("dekor „Korpus” projektu", () => {
  it("z grubością w nazwie ustawia płytę projektu, bez grubości nie rusza", () => {
    const p = project();
    expect(applyProjectKorpusThickness(p, "Egger U702 PM/ST9 19mm Kaszmir")).toBe(true);
    expect(p.materials.boardThickness).toBe(19);
    expect(applyProjectKorpusThickness(p, "Coś własnego")).toBe(false);
    expect(p.materials.boardThickness).toBe(19);
  });
});
