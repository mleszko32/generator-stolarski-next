import { describe, it, expect } from "vitest";
import { edgeKey, getPartEdges, withEdges, partEdgeBandingMm, totalEdgeBandingMeters, edgeBandingByDecor, describeEdges } from "./edgeBanding.js";

const bok = { category: "Korpus", name: "Bok (L/P)", length: 720, width: 510, qty: 2 };
const plecy = { category: "Plecy", name: "Plecy 720x600", length: 716, width: 596, qty: 1 };

describe("okleina - reguły domyślne", () => {
  it("formatka korpusu jest oklejana dookoła, plecy wcale", () => {
    expect(getPartEdges(bok)).toEqual([true, true, true, true]);
    expect(getPartEdges(plecy)).toEqual([false, false, false, false]);
    expect(partEdgeBandingMm(bok)).toBe(2 * (720 + 510));
    expect(partEdgeBandingMm(plecy)).toBe(0);
  });
});

describe("okleina - wybór krawędzi", () => {
  it("liczy tylko wybrane krawędzie (2 dłuższe = 2 × długość)", () => {
    const rules = withEdges({}, bok, [true, true, false, false]);
    expect(partEdgeBandingMm(bok, rules)).toBe(2 * 720);
    const one = withEdges({}, bok, [true, false, false, false]);
    expect(partEdgeBandingMm(bok, one)).toBe(720);
    const mixed = withEdges({}, bok, [true, false, true, false]);
    expect(partEdgeBandingMm(bok, mixed)).toBe(720 + 510);
  });

  it("wybór dotyczy wszystkich identycznych formatek (klucz kategoria|nazwa|wymiary)", () => {
    const rules = withEdges({}, bok, [true, false, false, false]);
    const other = { ...bok, qty: 5 };
    expect(edgeKey(other)).toBe(edgeKey(bok));
    expect(getPartEdges(other, rules)).toEqual([true, false, false, false]);
    // inna formatka nie jest dotknięta
    expect(getPartEdges({ ...bok, length: 700 }, rules)).toEqual([true, true, true, true]);
  });

  it("wybór równy regule domyślnej usuwa wpis; plecy można oklejać na życzenie", () => {
    let rules = withEdges({}, bok, [true, false, false, false]);
    expect(Object.keys(rules)).toHaveLength(1);
    rules = withEdges(rules, bok, [true, true, true, true]);
    expect(rules).toEqual({});

    const backs = withEdges({}, plecy, [true, true, true, true]);
    expect(partEdgeBandingMm(plecy, backs)).toBe(2 * (716 + 596));
  });

  it("withEdges nie mutuje przekazanej mapy", () => {
    const rules = { x: [true, true, true, true] };
    withEdges(rules, bok, [false, false, false, false]);
    expect(Object.keys(rules)).toEqual(["x"]);
  });

  it("suma w metrach uwzględnia ilość sztuk i wybór krawędzi", () => {
    const rules = withEdges({}, bok, [true, true, false, false]);
    expect(totalEdgeBandingMeters([bok], rules)).toBeCloseTo((2 * 720 * 2) / 1000, 5);
    expect(totalEdgeBandingMeters([bok])).toBeCloseTo((2 * (720 + 510) * 2) / 1000, 5);
  });
});

describe("describeEdges", () => {
  it("opisuje wybór słowami", () => {
    expect(describeEdges([true, true, true, true])).toBe("dookoła");
    expect(describeEdges([false, false, false, false])).toBe("brak");
    expect(describeEdges([true, true, false, false])).toBe("2 dł.");
    expect(describeEdges([true, false, true, false])).toBe("1 dł. + 1 szer.");
    expect(describeEdges([false, false, true, true])).toBe("2 szer.");
  });
});

describe("okleina a materiał frontu", () => {
  const front = (materialId) => ({ category: "Front", name: "Drzwi Lewe", length: 716, width: 597, qty: 1, materialId });

  it("dwa fronty o tych samych wymiarach w różnych materiałach mają osobne ustawienia", () => {
    const rules = withEdges({}, front("mat-a"), [true, true, false, false]);
    expect(getPartEdges(front("mat-a"), rules)).toEqual([true, true, false, false]);
    expect(getPartEdges(front("mat-b"), rules)).toEqual([true, true, true, true]);
  });

  it("stary klucz bez materiału nadal działa", () => {
    const rules = { "Front|Drzwi Lewe|716|597": [false, false, false, false] };
    expect(getPartEdges(front("mat-a"), rules)).toEqual([false, false, false, false]);
    const next = withEdges(rules, front("mat-a"), [true, true, true, true]);
    expect(getPartEdges(front("mat-a"), next)).toEqual([true, true, true, true]);
    expect(getPartEdges(front("mat-b"), next)).toEqual([false, false, false, false]);
  });
});

describe("okleina - rozbicie na dekory", () => {
  const project = { materials: { decors: { Korpus: "U702", Szuflada: "U702" } }, pricing: { frontMaterials: [{ id: "a", name: "Lakier" }, { id: "b", name: "Laminat U702" }] } };

  it("ten sam dekor w korpusie i szufladzie to jedna pozycja, plecy bez okleiny pomijane", () => {
    const szuflada = { category: "Szuflada", name: "Bok szuflady", length: 500, width: 90, qty: 2 };
    const biala = { category: "Korpus: W1000", name: "Bok", length: 700, width: 500, qty: 2 };
    const r = edgeBandingByDecor([bok, szuflada, biala, plecy], null, project);
    expect(r.map((x) => x.label)).toEqual(["U702 · taśma 23 mm", "W1000 · taśma 23 mm"]);
    expect(r[0].meters).toBeCloseTo((2 * 2 * (720 + 510) + 2 * 2 * (500 + 90)) / 1000);
  });

  it("sklejka 2×18 to jedna płyta z taśmą 43 mm, osobno od zwykłej", () => {
    const polka = { category: "Korpus", name: "Panel poziomy [sklejane ×2]", length: 1000, width: 400, qty: 2 };
    const r = edgeBandingByDecor([bok, polka], null, project);
    expect(r.map((x) => x.tape)).toEqual([23, 43]);
    expect(r[1].meters).toBeCloseTo(2 * (1000 + 400) / 1000); // jedna sklejka, nie dwie
    expect(totalEdgeBandingMeters([polka])).toBeCloseTo(r[1].meters);
  });
});

describe("okleina - fronty lakierowane", () => {
  it("isLacquerFront rozpoznaje lakier z cennika, laminat nie", async () => {
    const { isLacquerFront } = await import("../core/materialCatalog.js");
    const project = { pricing: { frontMaterials: [{ id: "a", name: "Lakier RAL 9016" }, { id: "b", name: "Laminat" }] } };
    expect(isLacquerFront({ category: "Front", materialId: "a" }, project)).toBe(true);
    expect(isLacquerFront({ category: "Front", materialId: "b" }, project)).toBe(false);
    expect(isLacquerFront({ category: "Front" }, project)).toBe(true); // brak materiału = pierwsza pozycja
    expect(isLacquerFront({ category: "Korpus" }, project)).toBe(false);
  });
});

describe("okleina - front laminowany w dekorze korpusu", () => {
  it("front z materiału o nazwie dekoru korpusu liczy się razem z korpusem", () => {
    const project = { materials: { decors: {} }, pricing: { frontMaterials: [{ id: "b", name: "Egger W1000" }] } };
    const korpus = { category: "Korpus: Egger W1000", name: "Bok", length: 700, width: 500, qty: 1 };
    const front = { category: "Front", materialId: "b", name: "Front", length: 700, width: 400, qty: 1 };
    const r = edgeBandingByDecor([korpus, front], null, project);
    expect(r).toHaveLength(1);
    expect(r[0].label).toBe("Egger W1000 · taśma 23 mm");
  });
});
