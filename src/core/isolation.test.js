import { describe, it, expect } from "vitest";
import { isolationSet, nextIsolation } from "./isolation.js";

const project = () => ({
  modules: [{ id: "a", groupId: "g" }, { id: "b", groupId: "g" }, { id: "c" }],
  sidePanels: [{ id: "p", groupId: "g" }, { id: "q" }],
});
const st = (over = {}) => ({
  project: project(), activeModuleId: null, activeSidePanelId: null,
  selectedModules: new Set(), selectedSidePanels: new Set(), editPicks: new Set(), ...over,
});
const ids = (s) => s && { m: [...s.moduleIds].sort(), p: [...s.panelIds].sort() };
// kliknięcie szafki z grupy zaznacza całą grupę
const clickedA = (over) => st({ activeModuleId: "a", selectedModules: new Set(["a", "b"]), selectedSidePanels: new Set(["p"]), ...over });

describe("isolationSet", () => {
  it("klik w szafkę z grupy pokazuje tylko ją", () => {
    expect(ids(isolationSet(clickedA()))).toEqual({ m: ["a"], p: [] });
  });

  it("dobrane Shiftem w grupie pokazują się razem", () => {
    expect(ids(isolationSet(clickedA({ editPicks: new Set(["b", "p"]) })))).toEqual({ m: ["a", "b"], p: ["p"] });
  });

  it("dobrane spoza grupy - całe zaznaczenie", () => {
    const s = clickedA({ selectedModules: new Set(["a", "b", "c"]) });
    expect(ids(isolationSet(s))).toEqual({ m: ["a", "b", "c"], p: ["p"] });
  });

  it("aktywny bok dokładany i brak zaznaczenia", () => {
    expect(ids(isolationSet(st({ activeSidePanelId: "q" })))).toEqual({ m: [], p: ["q"] });
    expect(isolationSet(st())).toBeNull();
  });
});

describe("nextIsolation", () => {
  const current = { moduleIds: new Set(["a"]), panelIds: new Set() };

  it("odznaczenie nie kończy podglądu", () => {
    expect(nextIsolation(current, st())).toBe(current);
  });

  it("wybranie innej szafki przełącza podgląd", () => {
    const s = st({ activeModuleId: "c", selectedModules: new Set(["c"]) });
    expect(ids(nextIsolation(current, s))).toEqual({ m: ["c"], p: [] });
  });

  it("usunięcie pokazywanej szafki kończy podgląd", () => {
    const s = st();
    s.project.modules = s.project.modules.filter((m) => m.id !== "a");
    expect(nextIsolation(current, s)).toBeNull();
  });
});
