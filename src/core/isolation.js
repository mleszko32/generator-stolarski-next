// src/core/isolation.js
//
// Tryb „Tylko ta szafka” w widoku 3D: które elementy zostają widoczne. Zbiór to
// { moduleIds: Set, panelIds: Set }; sam projekt się nie zmienia. Czyste, z testami.
import { editTargets, groupMembers } from "./groupSelection.js";

// Co pokazać dla bieżącego zaznaczenia: klikniętą szafkę (nie całą grupę), a kilka
// elementów tylko po dobraniu ich Shift/Ctrl. null, gdy nic nie jest zaznaczone.
export function isolationSet(st) {
  const project = st.project;
  const exists = (list, id) => (list || []).some((o) => o.id === id);
  const selection = { moduleIds: st.selectedModules, panelIds: st.selectedSidePanels, picks: st.editPicks };
  const selPanels = [...(st.selectedSidePanels || [])];
  const activeId = exists(project.modules, st.activeModuleId) ? st.activeModuleId : null;
  let moduleIds = [], panelIds;

  if (activeId) {
    moduleIds = editTargets(project, selection, activeId);
    const g = groupMembers(project, "module", activeId);
    const withinGroup = [...(st.selectedModules || [])].every((id) => g.moduleIds.includes(id))
      && selPanels.every((id) => g.panelIds.includes(id));
    panelIds = withinGroup ? selPanels.filter((id) => st.editPicks && st.editPicks.has(id)) : selPanels;
  } else if (st.activeSidePanelId) {
    panelIds = [st.activeSidePanelId];
  } else {
    moduleIds = [...(st.selectedModules || [])];
    panelIds = selPanels;
  }

  moduleIds = moduleIds.filter((id) => exists(project.modules, id));
  panelIds = panelIds.filter((id) => exists(project.sidePanels, id));
  if (!moduleIds.length && !panelIds.length) return null;
  return { moduleIds: new Set(moduleIds), panelIds: new Set(panelIds) };
}

// Podgląd po zmianie w projekcie: zostaje ten sam, dopóki aktywny element jest w nim
// widoczny (albo nic nie jest aktywne); wybranie innego elementu (np. na liście po lewej)
// przełącza podgląd na niego. Po usunięciu wszystkich pokazywanych - null (koniec trybu).
export function nextIsolation(current, st) {
  const modules = st.project.modules || [], panels = st.project.sidePanels || [];
  const activeModule = st.activeModuleId && modules.some((m) => m.id === st.activeModuleId) ? st.activeModuleId : null;
  const activePanel = st.activeSidePanelId && panels.some((p) => p.id === st.activeSidePanelId) ? st.activeSidePanelId : null;
  if ((activeModule && !current.moduleIds.has(activeModule)) || (activePanel && !current.panelIds.has(activePanel))) {
    return isolationSet(st);
  }
  const moduleIds = new Set([...current.moduleIds].filter((id) => modules.some((m) => m.id === id)));
  const panelIds = new Set([...current.panelIds].filter((id) => panels.some((p) => p.id === id)));
  if (moduleIds.size === current.moduleIds.size && panelIds.size === current.panelIds.size) return current;
  return moduleIds.size || panelIds.size ? { moduleIds, panelIds } : null;
}
