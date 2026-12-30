// src/ui/productionHub.js
//
// Jedno okno "Produkcja i raporty" zamiast stosu przycisków w lewym panelu:
// nawigacja po lewej (Formatki, Rozkrój i etykiety, Rysunki 2D, Okucia i
// okleina, Kosztorys), zawartość po prawej. Akcje (wydruki, CSV, kosztorys)
// to te same funkcje co dotąd (ui/sidebar.js), tylko w jednym miejscu.
import { applyProjectKorpusThickness } from "../core/korpusDecorChange.js";
import { escapeHtml, openHtmlWindow } from "../utils/dom.js";
import { furnitureChoices, filterByChoice } from "../core/furnitureGroups.js";
import { fmtMm, num, round1 } from "../utils/math.js";
import { state, getActiveModule } from "../core/state.js";
import { collectProjectParts, calculateAllProjectParts } from "../engine/cabinet.js";
import { calculateSelectedHardware } from "../engine/hardware.js";
import { calculateProjectCost } from "../engine/cost.js";
import { totalEdgeBandingMeters, edgeBandingByDecor, formatEdgeByDecor, EDGE_BANDING_RESERVE, getPartEdges, withEdges, describeEdges } from "../engine/edgeBanding.js";
import { edgeIconSvg } from "./edgeBandingUi.js";
import { scheduleCheckpoint } from "../core/history.js";
import { catalogLabels, addCatalogDecor, partMaterialLabel, DECOR_CATEGORIES, baseCategory } from "../core/materialCatalog.js";
import { getCornerDepths, getWorldFootprint } from "../core/layout.js";
import { update3D, captureViewerSnapshot, captureModuleSnapshot, exitIsolation } from "../render/viewer3d.js";
import { buildOfferHtml, getOfferSettings } from "../core/offer.js";
import { initPropertiesPanel } from "./properties.js";
import { mountCutPlan } from "./cutPlanModal.js";
import { mountFrontsDxf } from "./frontsDxfPanel.js";
import { generateAllWallSVGs } from "../render/wallElevations.js";
import { computeWorktops, getWorktopSettings, rectOf } from "../core/worktops.js";
import { renderProjectCheck } from './projectCheck.js';
import { C } from "../render/drawingPalette.js";
import { updateSidebar } from "./sidebar.js";
import { openCsvExport } from "./csvEditor.js";
import { printHardwareList } from "./hardwareList.js";
import { furnitureFilterHtml, bindFurnitureFilter, currentExcluded } from "./furnitureFilter.js";
import { loadSasCatalog, linkLabel, linkPrice, stockLabel } from "../core/sasCatalog.js";
import { loadHebanCatalog, hardwareHebanRows, hebanLinkLabel, hebanLinkPrice, hebanBasketItems, hebanBasketCsv } from "../core/hebanCatalog.js";
import { hardwareSasRows, basketItems, basketText, BASKET_BOOKMARKLET } from "../core/sasBasket.js";
import { drawerOptions } from "../core/blumDrawer.js";
import { showAlert } from "../utils/modal.js";
import { openTechnicalDrawing } from "./technicalDrawing.js";
import { openDrillSheetsDialog } from "./drillSheetsPrint.js";
import { mountKosztorys } from "./kosztorysModal.js";
import { collectDrawerBoxes, getDrawerBoxSettings, JOIN_METHODS, LAMELLO } from "../core/drawerBoxBuild.js";
import { openDrawerBoxDrawings } from "./drawerBoxDrawings.js";
import { drawersSectionHtml, bindDrawersSection } from "./drawersSection.js";
import { openCabinetInstructions, supportsInstructions } from "./cabinetInstructions.js";
import { getRcSettings, rcRearScrew, rcPinSideText } from "../core/rcSystem.js";

const SECTIONS = [
  { id: 'formatki', label: 'Formatki', icon: 'ti-list-details' },
  { id: 'rozkroj', label: 'Rozkrój i etykiety', icon: 'ti-cut' },
  { id: 'rysunki', label: 'Rysunki 2D', icon: 'ti-ruler-2' },
  { id: 'skrzynki', label: 'Szuflady', icon: 'ti-box' },
  { id: 'instrukcje', label: 'Instrukcje montażu', icon: 'ti-tools' },
  { id: 'sciany', label: 'Rzuty ścian', icon: 'ti-wall' },
  { id: 'blaty', label: 'Blaty', icon: 'ti-layout-board' },
  { id: 'okucia', label: 'Okucia i okleina', icon: 'ti-shopping-cart' },
  { id: 'kontrola', label: 'Kontrola projektu', icon: 'ti-checklist' },
  { id: 'kosztorys', label: 'Kosztorys', icon: 'ti-calculator' },
];

let groupMode = 'module';
// Lista formatek „wg szafki”: które szafki / meble są rozwinięte (klucze m:<nazwa>, g:<mebel>).
const openFolds = new Set();
let foldsReady = false;
const FOLD_OPEN_ALL_MAX = 4; // do tylu szafek wszystko rozwinięte od razu

const CATEGORY_ORDER = ['Korpus', 'Front', 'Szuflada', 'Plecy', 'Blat'];

const fmt = (n) => round1(num(n));

// Wiersze tabel formatek zarejestrowane do edycji okleiny (indeks w data-r).
let ebRows = [];

function partsTable(rows, showModules) {
  const rules = state.project.edgeBanding;
  return `<table class="hub-table">
    <thead><tr><th>Formatka</th><th>Wymiar (mm)</th><th class="num">Ilość</th>${showModules ? '<th>Szafka</th>' : ''}<th>Materiał</th><th title="Kliknij krawędź, żeby ją okleić lub odkleić; klik w środek: dookoła / brak. Dotyczy wszystkich identycznych formatek w projekcie.">Okleina</th></tr></thead>
    <tbody>${rows.map(r => {
      const idx = ebRows.push(r) - 1;
      const edges = getPartEdges(r, rules);
      return `<tr>
      <td>${escapeHtml(r.name)}</td>
      <td>${fmt(r.length)} × ${fmt(r.width)}</td>
      <td class="num">${r.qty}</td>
      ${showModules ? `<td>${escapeHtml((r.modules || []).join(', '))}</td>` : ''}
      <td>${escapeHtml(partMaterialLabel(r, state.project))}</td>
      <td class="eb-cell" data-r="${idx}" style="white-space:nowrap">${edgeIconSvg(edges, { interactive: true })} <span class="hub-sub">${escapeHtml(describeEdges(edges))}</span></td>
    </tr>`;
    }).join('')}</tbody>
  </table>`;
}

// Wybór dekorów płyt (Korpus / Plecy / Szuflada) z katalogu - podstawia się w kolumnie „Materiał”.
// Fronty biorą nazwę z cennika materiałów frontów (Kosztorys), wybieranego przy froncie.
function materialsBarHtml() {
  const decors = (state.project.materials && state.project.materials.decors) || {};
  const options = catalogLabels(state.project).map(l => `<option value="${escapeHtml(l)}"></option>`).join('');
  return `<div class="prop-box mb-8">
    <datalist id="decor-catalog">${options}</datalist>
    <div class="hub-sub mb-8">Materiały płyt (wybierz z listy albo wpisz własny; fronty - z cennika w Kosztorysie):</div>
    <div class="hub-actions" style="flex-wrap: wrap;">
      ${DECOR_CATEGORIES.map(cat => `<label class="field hub-sub">${cat}:
        <input type="text" class="input decor-input" data-cat="${cat}" list="decor-catalog" value="${escapeHtml(decors[cat] || '')}" placeholder="np. Egger W1000 ST9 Biały premium" style="min-width: 260px;" />
      </label>`).join('')}
    </div>
  </div>`;
}

function bindMaterialsBar(el, rerender) {
  el.querySelectorAll('.decor-input').forEach(input => {
    input.addEventListener('change', () => {
      const v = input.value.trim();
      if (!state.project.materials.decors) state.project.materials.decors = {};
      if (v) state.project.materials.decors[input.dataset.cat] = v;
      else delete state.project.materials.decors[input.dataset.cat];
      // „Korpus” z grubością w nazwie ustawia grubość płyty projektu (bryły 3D, formatki, wnętrza szafek).
      if (input.dataset.cat === "Korpus" && applyProjectKorpusThickness(state.project, v)) update3D();
      // Wpisany spoza listy trafia do katalogu projektu (podpowiedź przy kolejnych wyborach).
      if (v) addCatalogDecor(state.project, { name: v });
      scheduleCheckpoint();
      rerender();
    });
  });
}

function aggregate(rows) {
  const map = new Map();
  rows.forEach(p => {
    const key = `${p.category}|${p.name}|${p.length}|${p.width}|${p.materialId || ''}`;
    if (map.has(key)) map.get(key).qty += p.qty;
    else map.set(key, { name: p.name, length: p.length, width: p.width, qty: p.qty, category: p.category, materialId: p.materialId, defaultEdges: p.defaultEdges });
  });
  return [...map.values()];
}

function renderFormatki(el) {
  ebRows = [];
  const raw = collectProjectParts();
  const total = raw.reduce((s, p) => s + (parseInt(p.qty, 10) || 1), 0);
  const activeName = getActiveModule()?.name;
  let body = '';

  if (raw.length === 0) {
    body = `<p class="hub-empty">Projekt nie ma jeszcze formatek. Dodaj szafkę w trybie projektowania.</p>`;
  } else if (groupMode === 'module') {
    // Duży projekt: szafki zwijane i zebrane w meble (grupy), żeby nie przewijać wszystkich
    // tabel. Stan rozwinięcia pamiętany w openFolds; na start otwarta tylko aktywna szafka
    // (mały projekt - wszystkie).
    const choices = furnitureChoices(state.project, raw);
    const sections = choices.map(c => ({ ...c, parts: filterByChoice(raw, state.project, choices.filter(x => x.key !== c.key).map(x => x.key)) }));
    const moduleCount = new Set(raw.map(p => p.moduleName || 'Inne')).size;
    if (!foldsReady) {
      foldsReady = true;
      if (moduleCount <= FOLD_OPEN_ALL_MAX) raw.forEach(p => openFolds.add('m:' + (p.moduleName || 'Inne')));
      else if (activeName) openFolds.add('m:' + activeName);
      sections.forEach(sec => { if (moduleCount <= FOLD_OPEN_ALL_MAX || sec.parts.some(p => p.moduleName === activeName)) openFolds.add('g:' + sec.key); });
    }
    const qtyOf = (list) => list.reduce((sum, p) => sum + (parseInt(p.qty, 10) || 1), 0);
    const moduleFolds = (parts) => {
      const byModule = new Map();
      parts.forEach(p => {
        const k = p.moduleName || 'Inne';
        if (!byModule.has(k)) byModule.set(k, []);
        byModule.get(k).push(p);
      });
      let html = '';
      byModule.forEach((list, name) => {
        // Grupujemy po nazwie - przy dwóch szafkach o tej samej nazwie podgląd dostaje pierwsza.
        const mod = state.project.modules.find((m) => m.name === name);
        // Zdjęcie z podglądu 3D; klik przełącza aktywną szafkę i otwiera jej rysunek 2D.
        const snapshot = mod ? captureModuleSnapshot(mod.id, 40) : null;
        const thumb = snapshot ? `<img class="hub-group-thumb" src="${snapshot}" data-module-id="${escapeHtml(mod.id)}" title="Kliknij, żeby otworzyć rysunek 2D tej szafki" alt="">` : '';
        const key = 'm:' + name;
        html += `<details class="hub-fold${name === activeName ? ' active' : ''}" data-fold="${escapeHtml(key)}" data-name="${escapeHtml(name.toLowerCase())}" ${openFolds.has(key) ? 'open' : ''}>
          <summary>${thumb}<b>${escapeHtml(name)}</b> <span>${qtyOf(list)} szt.${name === activeName ? ' · aktywna' : ''}</span></summary>
          ${partsTable(aggregate(list), false)}
        </details>`;
      });
      return { html, count: byModule.size };
    };
    if (sections.length <= 1) {
      body = moduleFolds(raw).html;
    } else {
      sections.forEach(sec => {
        const inner = moduleFolds(sec.parts);
        const key = 'g:' + sec.key;
        body += `<details class="hub-fold hub-fold-mebel" data-fold="${escapeHtml(key)}" ${openFolds.has(key) ? 'open' : ''}>
          <summary><i class="ti ti-chevron-right hub-fold-chev" aria-hidden="true"></i><b>${escapeHtml(sec.label)}</b> <span>${inner.count} poz. · ${qtyOf(sec.parts)} szt.</span></summary>
          <div class="hub-fold-body">${inner.html}</div>
        </details>`;
      });
    }
    body = `<div class="hub-fold-bar">
        <input type="search" id="hub-fold-search" class="input" placeholder="Szukaj szafki..." />
        <button type="button" id="hub-fold-open" class="btn btn-sm">Rozwiń wszystko</button>
        <button type="button" id="hub-fold-close" class="btn btn-sm">Zwiń wszystko</button>
      </div>${body}`;
  } else if (groupMode === 'material') {
    const byCat = new Map();
    raw.forEach(p => {
      const k = p.category || 'Inne';
      if (!byCat.has(k)) byCat.set(k, []);
      byCat.get(k).push(p);
    });
    [...byCat.entries()].sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(baseCategory(a[0])), ib = CATEGORY_ORDER.indexOf(baseCategory(b[0]));
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a[0].localeCompare(b[0], 'pl');
    }).forEach(([name, list]) => {
      const count = list.reduce((s, p) => s + (parseInt(p.qty, 10) || 1), 0);
      const head = name === 'Front' ? name : partMaterialLabel({ category: name }, state.project);
      body += `<h4 class="hub-group">${escapeHtml(head)} <span>${count} szt.</span></h4>${partsTable(aggregate(list), false)}`;
    });
  } else {
    body = partsTable(calculateAllProjectParts(), true);
  }

  el.innerHTML = `
    <div class="hub-bar">
      <div><h3>Formatki</h3><div class="hub-sub">${total} sztuk w projekcie · okleina ${totalEdgeBandingMeters(raw, state.project.edgeBanding).toFixed(1)} mb netto (klikając krawędzie w kolumnie „Okleina” wybierasz, które okleić)${edgeDecorLine(raw)}</div></div>
      <div class="hub-actions">
        <label class="hub-sub">Grupuj:
          <select id="hub-group">
            <option value="module" ${groupMode === 'module' ? 'selected' : ''}>wg szafki</option>
            <option value="material" ${groupMode === 'material' ? 'selected' : ''}>wg materiału</option>
            <option value="flat" ${groupMode === 'flat' ? 'selected' : ''}>lista zbiorcza</option>
          </select>
        </label>
        <button type="button" id="hub-csv" class="btn btn-sm">Eksport CSV</button>
      </div>
    </div>
    ${materialsBarHtml()}
    ${body}`;
  el.querySelector('#hub-group').addEventListener('change', e => { groupMode = e.target.value; renderFormatki(el); });
  bindMaterialsBar(el, () => renderFormatki(el));
  // zwijanie szafek i mebli + wyszukiwarka (lista „wg szafki”)
  el.querySelectorAll('details.hub-fold').forEach(d => d.addEventListener('toggle', () => {
    if (d.open) openFolds.add(d.dataset.fold); else openFolds.delete(d.dataset.fold);
  }));
  const setAllFolds = (open) => el.querySelectorAll('details.hub-fold').forEach(d => { d.open = open; });
  el.querySelector('#hub-fold-open')?.addEventListener('click', () => setAllFolds(true));
  el.querySelector('#hub-fold-close')?.addEventListener('click', () => setAllFolds(false));
  el.querySelector('#hub-fold-search')?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    el.querySelectorAll('details.hub-fold[data-name]').forEach(d => { d.hidden = !!q && !d.dataset.name.includes(q); });
    // mebel bez pasujących szafek znika, z pasującymi rozwija się na czas szukania
    el.querySelectorAll('details.hub-fold-mebel').forEach(g => {
      const any = [...g.querySelectorAll('details.hub-fold[data-name]')].some(d => !d.hidden);
      g.hidden = !any;
      if (q && any) g.open = true;
    });
  });
  el.querySelectorAll('.hub-group-thumb[data-module-id]').forEach(img => {
    img.addEventListener('click', (ev) => {
      ev.preventDefault(); // miniatura jest w nagłówku zwijanej szafki - nie zwijaj jej
      const id = img.getAttribute('data-module-id');
      state.activeModuleId = id;
      state.selectedModules = new Set([id]);
      state.selectedSidePanels = new Set();
      state.activeSidePanelId = null;
      initPropertiesPanel();
      update3D();
      updateSidebar();
      openTechnicalDrawing();
      renderFormatki(el); // odśwież podpis "aktywna" przy nowo wybranej grupie
    });
  });
  // Okleina: klik w krawędź przełącza ją, klik w środek ikony - dookoła / brak.
  el.querySelectorAll('.eb-cell').forEach(cell => {
    const row = ebRows[+cell.dataset.r];
    cell.addEventListener('click', (ev) => {
      const edgeEl = ev.target.closest('.eb-edge');
      const allEl = ev.target.closest('.eb-all');
      if (!edgeEl && !allEl) return;
      const cur = getPartEdges(row, state.project.edgeBanding);
      let next;
      if (edgeEl) { next = cur.slice(); next[+edgeEl.dataset.i] = !next[+edgeEl.dataset.i]; }
      else { const all = cur.every(Boolean); next = [!all, !all, !all, !all]; }
      state.project.edgeBanding = withEdges(state.project.edgeBanding, row, next);
      scheduleCheckpoint();
      renderFormatki(el);
    });
  });
  el.querySelector('#hub-csv').addEventListener('click', () => openCsvExport());
}

const MODULE_TYPE_LABELS = {
  base_cabinet: 'Szafka dolna',
  upper_cabinet: 'Szafka wisząca',
  tall_cabinet: 'Słupek',
  corner_cabinet: 'Szafka narożna',
  slope_cabinet: 'Szafka pod skos',
};

// Opis szafki z wymiarami - czytelny także wtedy, gdy nie ma nazwy.
function moduleLabel(mod) {
  const type = MODULE_TYPE_LABELS[mod.type] || 'Szafka';
  const d = mod.dimensions || {};
  const h = fmt(d.height);
  let dims;
  if (mod.type === 'corner_cabinet') {
    const { depthA, depthB } = getCornerDepths(mod);
    dims = `ramię A ${fmt(d.width)} · ramię B ${fmt(d.legB)} · wys. ${h} · głęb. ${fmt(depthA)}/${fmt(depthB)}`;
  } else if (mod.type === 'slope_cabinet') {
    dims = `${fmt(d.width)} × ${h} (niska strona ${fmt((mod.slope && mod.slope.lowHeight) || 0)}) × ${fmt(d.depth)} mm (szer. × wys. × głęb.)`;
  } else {
    dims = `${fmt(d.width)} × ${h} × ${fmt(d.depth)} mm (szer. × wys. × głęb.)`;
  }
  return { name: (mod.name || '').trim() || type, type, dims };
}

const WT_FIELDS = [
  ['thickness', 'Grubość blatu (mm)', 1],
  ['depth', 'Głębokość blatu od ściany (mm)', 1],
  ['gapTolerance', 'Tolerancja szczeliny w rzędzie (mm)', 1],
  ['sideStart', 'Wysunięcie na początku rzędu (mm)', 1],
  ['sideEnd', 'Wysunięcie na końcu rzędu (mm)', 1],
  ['stockLength', 'Płyta pełna (mm)', 10],
  ['halfLength', 'Połówka płyty (mm)', 10],
  ['kerf', 'Szerokość cięcia (mm)', 1],
  ['minPiece', 'Min. kawałek przy dzieleniu (mm)', 10],
];

// Schemat blatów w rzucie z góry: szafki (szary), blaty (kolor), szwy złączeń.
// Kliknięcie szwu przełącza, który blat idzie przez (pełny), a który jest skrócony.
function worktopSchemeSVG(p, wt) {
  const { room, pieces, corners } = wt;
  const W = room.width, D = room.depth, pad = 260;
  const fs = Math.max(W, D) / 55;
  const colors = { tyl: C.wood, przednia: C.worktopFront, lewa: C.worktopLeft, prawa: C.worktopRight };
  let svg = `<svg viewBox="${-pad} ${-pad} ${W + pad * 2} ${D + pad * 2}" style="width:100%;max-width:640px;background:${C.slate50};border:1px solid ${C.slate200};border-radius:6px">`;
  svg += `<rect x="0" y="0" width="${W}" height="${D}" fill="${C.white}" stroke="${C.slate700}" stroke-width="${fs * 0.3}"/>`;
  (p.modules || []).forEach(m => {
    const fp = getWorldFootprint(m);
    svg += `<rect x="${parseFloat(m.position?.x) || 0}" y="${parseFloat(m.position?.z) || 0}" width="${fp.worldW}" height="${fp.worldD}" fill="${C.slate200}" stroke="${C.slate400}" stroke-width="${fs * 0.15}"/>`;
  });
  (p.sidePanels || []).forEach(sp => {
    const fp = getWorldFootprint(sp);
    svg += `<rect x="${parseFloat(sp.position?.x) || 0}" y="${parseFloat(sp.position?.z) || 0}" width="${fp.worldW}" height="${fp.worldD}" fill="${C.slate400}"/>`;
  });
  pieces.forEach(pc => {
    const r = rectOf(pc, room);
    svg += `<rect class="wt-drag" data-key="${pc.key}" data-wall="${pc.wallId}" data-base0="${pc.base.u0}" data-base1="${pc.base.u1}" style="cursor:grab" x="${r.x0}" y="${r.z0}" width="${r.x1 - r.x0}" height="${r.z1 - r.z0}" fill="${colors[pc.wallId]}" fill-opacity="0.55" stroke="${C.woodDark}" stroke-width="${fs * 0.15}"/>`;
    svg += `<text x="${(r.x0 + r.x1) / 2}" y="${(r.z0 + r.z1) / 2}" font-size="${fs}" text-anchor="middle" fill="${C.slate800}">${Math.round(pc.length)}</text>`;
  });
  corners.forEach(c => {
    const sm = c.seam;
    svg += `<g class="wt-seam" data-key="${c.key}" data-through="${c.through}" data-walls="${c.walls.join(',')}" style="cursor:pointer"><line x1="${sm.x0}" y1="${sm.z0}" x2="${sm.x1}" y2="${sm.z1}" stroke="${C.red600}" stroke-width="${fs * 0.5}"/><line x1="${sm.x0}" y1="${sm.z0}" x2="${sm.x1}" y2="${sm.z1}" stroke="transparent" stroke-width="${fs * 3}"/><circle cx="${(sm.x0 + sm.x1) / 2}" cy="${(sm.z0 + sm.z1) / 2}" r="${fs * 1.3}" fill="${C.red600}"/><text x="${(sm.x0 + sm.x1) / 2}" y="${(sm.z0 + sm.z1) / 2 + fs * 0.4}" font-size="${fs * 1.2}" fill="${C.white}" text-anchor="middle">⇄</text><text x="${(sm.x0 + sm.x1) / 2 + fs * 2}" y="${(sm.z0 + sm.z1) / 2 - fs * 1.6}" font-size="${fs * 0.9}" fill="${C.red800}">${c.joint === 'lyzwa' ? 'łyżwa' : 'styk'}</text></g>`;
  });
  svg += `<text x="${W / 2}" y="${-pad / 2}" font-size="${fs}" text-anchor="middle" fill="${C.slate500}">ściana tylna</text>`;
  svg += '</svg>';
  return svg;
}

function renderBlaty(el) {
  const p = state.project;
  const s = getWorktopSettings(p);
  const refresh = () => { update3D(); renderBlaty(el); };
  const save = (patch) => { p.worktop = { ...getWorktopSettings(p), ...patch }; refresh(); };
  const { pieces, corners, plan } = computeWorktops(p);
  const ov = s.overrides;
  const num = (v) => (v === undefined || v === '' ? '' : v);
  const rows = pieces.map(pc => {
    const o = ov[pc.key] || {};
    const first = pc.part === 1;
    return `<tr>
      <td>${escapeHtml(pc.wallLabel)}${pc.seam ? ` (${pc.part}/${pc.parts})` : ''}</td>
      <td>${fmtMm(pc.length)} × ${fmtMm(pc.depth)} × ${pc.thickness}</td>
      <td>${pc.joins.map(j => escapeHtml(j.role)).join(', ') || '—'}</td>
      <td>${first ? `<input type="number" class="wt-ov" data-key="${pc.key}" data-f="start" value="${num(o.start)}" placeholder="${Math.round(pc.base ? pc.base.u0 : pc.u0)}" style="width:80px">` : ''}</td>
      <td>${first ? `<input type="number" class="wt-ov" data-key="${pc.key}" data-f="length" value="${num(o.length)}" placeholder="auto" style="width:80px">` : ''}</td>
      <td>${first ? `<input type="number" class="wt-ov" data-key="${pc.key}" data-f="depth" value="${num(o.depth)}" placeholder="${s.depth}" style="width:70px">` : ''}</td>
      <td>${first ? `<input type="number" class="wt-ov" data-key="${pc.key}" data-f="thickness" value="${num(o.thickness)}" placeholder="${s.thickness}" style="width:60px">` : ''}</td>
      <td>${first ? `<label><input type="checkbox" class="wt-off" data-key="${pc.key}"> pomiń</label>` : ''}</td>
    </tr>`;
  }).join('');
  const offRows = Object.entries(ov).filter(([, o]) => o.disabled).map(([k]) => `<label class="hub-sub"><input type="checkbox" class="wt-on" data-key="${k}"> przywróć pominięty blat ${escapeHtml(k)}</label>`).join('<br>');
  const wallName = { tyl: 'tylna', przednia: 'przednia', lewa: 'lewa', prawa: 'prawa' };
  const cornerRows = corners.map(c => `<div class="hub-sub" style="margin-bottom:4px">Narożnik ${wallName[c.walls[0]]} / ${wallName[c.walls[1]]}: przez idzie blat <select class="wt-through" data-key="${c.key}">${c.walls.map(w => `<option value="${w}" ${c.through === w ? 'selected' : ''}>${wallName[w]}</option>`).join('')}</select> łączenie <select class="wt-cjoint" data-key="${c.key}"><option value="lyzwa" ${c.joint === 'lyzwa' ? 'selected' : ''}>na łyżwę</option><option value="styk" ${c.joint === 'styk' ? 'selected' : ''}>na styk</option></select></div>`).join('');
  const stockRows = plan.stocks.map(st => `<tr><td>${st.size} mm</td><td>${st.depth} × ${st.thickness}</td><td>${st.items.map(i => Math.round(i.length)).join(' + ')}</td><td class="num">${Math.round(st.waste)} mm</td></tr>`).join('');
  const scheme = pieces.length ? `<h4>Schemat (widok z góry)</h4><p class="hub-sub">Czerwony punkt to miejsce łączenia blatów. Kliknij go, żeby wybrać, który blat idzie przez (pełny), a który jest skrócony do jego krawędzi.</p>${worktopSchemeSVG(p, { room: computeWorktops(p).room, pieces, corners })}` : '';
  el.innerHTML = `
    <div class="hub-bar"><div><h3>Blaty</h3>
      <div class="hub-sub">Blat leży od ściany na 0 i ma stałą głębokość, więc nawis wynika z położenia szafek pod spodem. Blaty układane są nad ciągłymi rzędami szafek dolnych; w narożniku jeden blat idzie do ściany, drugi jest skrócony o jego głębokość (złącze kątowe „na łyżwę”, wykonywane frezem w warsztacie).</div></div></div>
    <label class="hub-sub"><input type="checkbox" id="wt-enabled" ${s.enabled ? 'checked' : ''}/> Dodaj blaty do projektu (3D, formatki, kosztorys)</label>
    <div class="field-grid" style="margin:12px 0">
      ${WT_FIELDS.map(([k, l, st]) => `<div class="field"><label>${l}</label><input type="number" class="wt-f" data-k="${k}" value="${s[k]}" step="${st}"></div>`).join('')}
      <div class="field"><label>Łączenie w narożnikach (domyślne)</label><select id="wt-joint"><option value="lyzwa" ${s.joint === 'lyzwa' ? 'selected' : ''}>Na łyżwę</option><option value="styk" ${s.joint === 'styk' ? 'selected' : ''}>Na styk</option></select></div>
    </div>
    ${offRows ? `<div style="margin-bottom:12px">${offRows}</div>` : ''}
    ${scheme}
    ${cornerRows ? `<div style="margin-bottom:12px">${cornerRows}</div>` : ''}
    ${pieces.length ? `<table class="hub-table"><thead><tr><th>Ściana</th><th>Wymiar (dł. × gł. × gr.)</th><th>Narożnik</th><th>Początek</th><th>Długość</th><th>Głębokość</th><th>Grubość</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <h4>Plan cięcia płyt ${s.stockLength} / ${s.halfLength} mm</h4>
    <p class="hub-sub">Płyty pełne: <b>${plan.fullCount}</b>, połówki: <b>${plan.halfCount}</b>, odpad łącznie: ${Math.round(plan.wasteMm)} mm${plan.oversize.length ? ' — <b>uwaga: kawałek dłuższy niż płyta</b>' : ''}</p>
    <table class="hub-table"><thead><tr><th>Płyta</th><th>Głęb. × gr.</th><th>Kawałki (mm)</th><th class="num">Odpad</th></tr></thead><tbody>${stockRows}</tbody></table>` : '<p class="hub-empty">Brak rzędów szafek dolnych przy ścianach (sprawdź położenie i obrót szafek) albo blaty wyłączone.</p>'}`;
  el.querySelector('#wt-enabled').addEventListener('change', e => { save({ enabled: e.target.checked }); updateSidebar(); });
  el.querySelectorAll('.wt-f').forEach(i => i.addEventListener('change', () => { const v = parseFloat(i.value); if (v >= 0) save({ [i.dataset.k]: v }); updateSidebar(); }));
  el.querySelector('#wt-joint').addEventListener('change', e => save({ joint: e.target.value }));
  // przesuwanie blatu wzdłuż ściany przeciąganiem na schemacie (co 10 mm)
  const svgEl = el.querySelector('svg');
  const SIGN = { tyl: ['x', 1], przednia: ['x', -1], prawa: ['z', 1], lewa: ['z', -1] };
  el.querySelectorAll('.wt-drag').forEach(rc => rc.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    const [axis, sign] = SIGN[rc.dataset.wall];
    const toWorld = (e) => { const pt = svgEl.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svgEl.getScreenCTM().inverse()); };
    const p0 = toWorld(ev);
    let du = 0;
    rc.setPointerCapture(ev.pointerId);
    rc.onpointermove = e => {
      const p = toWorld(e);
      du = Math.round(sign * (axis === 'x' ? p.x - p0.x : p.y - p0.y) / 10) * 10;
      rc.setAttribute('transform', axis === 'x' ? `translate(${sign * du} 0)` : `translate(0 ${sign * du})`);
    };
    rc.onpointerup = () => {
      rc.onpointermove = rc.onpointerup = null;
      if (!du) { rc.removeAttribute('transform'); return; }
      const b0 = parseFloat(rc.dataset.base0), b1 = parseFloat(rc.dataset.base1);
      setOv(rc.dataset.key, { start: b0 + du, length: b1 - b0 });
    };
  }));
  el.querySelectorAll('.wt-seam').forEach(g => g.addEventListener('click', () => {
    const [w1, w2] = g.dataset.walls.split(',');
    save({ corners: { ...s.corners, [g.dataset.key]: { ...(s.corners[g.dataset.key] || {}), through: g.dataset.through === w1 ? w2 : w1 } } });
  }));
  el.querySelectorAll('.wt-through').forEach(i => i.addEventListener('change', () => save({ corners: { ...s.corners, [i.dataset.key]: { ...(s.corners[i.dataset.key] || {}), through: i.value } } })));
  el.querySelectorAll('.wt-cjoint').forEach(i => i.addEventListener('change', () => save({ corners: { ...s.corners, [i.dataset.key]: { ...(s.corners[i.dataset.key] || {}), joint: i.value } } })));
  const setOv = (key, patch) => save({ overrides: { ...s.overrides, [key]: { ...(s.overrides[key] || {}), ...patch } } });
  el.querySelectorAll('.wt-ov').forEach(i => i.addEventListener('change', () => setOv(i.dataset.key, { [i.dataset.f]: i.value === '' ? '' : parseFloat(i.value) })));
  el.querySelectorAll('.wt-on').forEach(i => i.addEventListener('change', () => setOv(i.dataset.key, { disabled: false })));
  el.querySelectorAll('.wt-off').forEach(i => i.addEventListener('change', () => setOv(i.dataset.key, { disabled: i.checked })));
}

function renderRysunki(el) {
  const mods = state.project.modules || [];
  const activeId = state.activeModuleId;
  el.innerHTML = `
    <div class="hub-bar"><div><h3>Rysunki 2D</h3><div class="hub-sub">Rysunek wykonawczy z nawiertami (System 32, wkręty i kołki, zawiasy, podpórki). Wybierz szafkę, dla której chcesz otworzyć rysunek. W otwartym rysunku kliknij formatkę (bok, przegrodę, wieniec) i użyj „Drukuj formatkę (A4)” - arkusz z odwiertami w czytelnej skali, w razie potrzeby na kilku kartkach.</div></div><button type="button" class="btn btn-primary btn-sm" id="hub-drill-sheets" title="Wszystkie formatki z otworami z wybranych grup - każda na kartce A4, jednakowe razem z liczbą sztuk"><i class="ti ti-printer" aria-hidden="true"></i> Arkusze nawierceń mebli</button></div>
    ${mods.length === 0 ? '<p class="hub-empty">Projekt nie ma jeszcze szafek.</p>' : `
    <table class="hub-table">
      <thead><tr><th>Szafka</th><th>Wymiary</th><th></th></tr></thead>
      <tbody>${mods.map(m => {
        const l = moduleLabel(m);
        return `<tr class="${m.id === activeId ? 'hub-row-active' : ''}">
          <td><div class="hub-strong" style="font-size:13px;">${escapeHtml(l.name)}${m.id === activeId ? ' <span class="hub-sub">· aktywna</span>' : ''}</div><div class="hub-sub">${escapeHtml(l.type)}${m.type === 'corner_cabinet' ? ' · wydruk z rzutem z góry i formatkami' : ''}${m.type === 'slope_cabinet' ? ' · rysunki cięcia skosów' : ''}</div></td>
          <td>${escapeHtml(l.dims)}</td>
          <td class="num" style="width:150px;"><button type="button" class="btn btn-sm hub-draw" data-id="${m.id}">Otwórz rysunek</button></td>
        </tr>`;
      }).join('')}</tbody>
    </table>`}`;
  el.querySelector('#hub-drill-sheets')?.addEventListener('click', openDrillSheetsDialog);
  el.querySelectorAll('.hub-draw').forEach(btn => btn.addEventListener('click', () => {
    // Rysunek liczy się dla aktywnej szafki - przełączamy ją tak samo jak kliknięcie
    // na liście (panel boczny i 3D idą za wyborem).
    state.activeModuleId = btn.dataset.id;
    update3D();
    updateSidebar();
    initPropertiesPanel();
    openTechnicalDrawing();
    renderRysunki(el);
  }));
}

// Skrzynki szuflad drewnianych (MOVENTO): sposób łączenia i odstępy łączników
// (project.drawerBox, core/drawerBoxBuild.js), lista identycznych skrzynek scalonych
// w jedną pozycję i rysunki warsztatowe z otworami (ui/drawerBoxDrawings.js).
const DB_FIELDS = [
  ['edge', 'Łącznik tyłu/czoła od krawędzi [mm]'],
  ['edgeSpacing', 'Maks. rozstaw łączników boku z tyłem/czołem [mm] (0 = wg wysokości)'],
  ['bottomEdge', 'Łącznik dna od przodu i tyłu [mm] (min. 80)'],
  ['bottomSpacing', 'Maks. rozstaw łączników dna z bokami [mm]'],
  ['bottomFBSpacing', 'Maks. rozstaw łączników dna z tyłem i przodem [mm] (0 = jak z bokami)'],
  ['screwLength', 'Długość wkrętu / konfirmatu [mm]'],
  ['dowelLength', 'Długość kołka Ø8 [mm]'],
  ['lamelloEdge', 'Lamello: oś łącznika od końca formatki [mm]'],
  ['lamelloGroove', 'Lamello: długość rowka [mm] (0 = P-14 75, P-10 60)'],
];
// Dział Szuflady: zestawienie wszystkich szuflad (ui/drawersSection.js), pod nim skrzynki drewniane MOVENTO.
function renderSzuflady(el) {
  el.innerHTML = drawersSectionHtml(state.project) + '<hr class="divider"><div id="db-wood"></div>';
  bindDrawersSection(el, state.project, () => { scheduleCheckpoint(); renderSzuflady(el); });
  renderSkrzynki(el.querySelector('#db-wood'));
}

function renderSkrzynki(el) {
  const p = state.project;
  const s = getDrawerBoxSettings(p);
  const boxes = collectDrawerBoxes(p);
  const total = boxes.reduce((n, b) => n + b.qty, 0);
  const save = (patch) => { p.drawerBox = { ...getDrawerBoxSettings(p), ...patch }; scheduleCheckpoint(); renderSkrzynki(el); };
  el.innerHTML = `
    <div class="hub-bar"><div><h3>Skrzynki drewniane (MOVENTO)</h3>
      <div class="hub-sub">Rysunki warsztatowe skrzynek szuflad drewnianych (Blum MOVENTO): boki, dno, tył i czoło wewnętrzne z ponumerowanymi otworami pod łączniki i zaczep tylny prowadnicy. Jednakowe skrzynki z całego projektu są zebrane w jedną pozycję.</div></div>
      ${total ? `<button type="button" class="btn btn-primary" id="db-open"><i class="ti ti-printer" aria-hidden="true"></i> Otwórz rysunki (${total} szt.)</button>` : ''}
    </div>
    <div class="field-grid" style="margin:12px 0">
      <div class="field"><label>Łączenie skrzynki</label><select id="db-join">${Object.entries(JOIN_METHODS).map(([k, l]) => `<option value="${k}" ${s.join === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${DB_FIELDS.map(([k, l]) => `<div class="field"><label>${l}</label><input type="number" class="db-f" data-k="${k}" value="${s[k]}" min="0"></div>`).join('')}
    </div>
    <p class="hub-sub">${LAMELLO[s.join] ? `Lamello ${LAMELLO[s.join].name}: rowki frezarką Zeta P2 (głębokość ${LAMELLO[s.join].depth} mm), oś łącznika ${Math.max(LAMELLO[s.join].endMin, s.lamelloEdge)} mm od końca formatki (pole „Lamello: oś łącznika od końca”, min. producenta ${LAMELLO[s.join].endMin} mm), rozstaw maks. 300 mm - pozostałe pola odstępów dotyczą kołków, wkrętów i konfirmatów.` : "Odstępy i liczba łączników to wartości z poradników stolarskich, nie z katalogu — dopasuj je do swojego warsztatu."} Wymiary skrzynki i zaczep tylny prowadnicy są wg Blum.</p>
    ${boxes.length ? `<table class="hub-table">
      <thead><tr><th>Skrzynka</th><th class="num">Szt.</th><th>Formatki</th><th>Szafki</th></tr></thead>
      <tbody>${boxes.map(b => `<tr>
        <td><div class="hub-strong">${escapeHtml(b.name)}</div><div class="hub-sub">${escapeHtml(b.system)}</div>${(b.warnings || []).map(w => `<div class="notice-warn fs-xs">${escapeHtml(w)}</div>`).join("")}</td>
        <td class="num">${b.qty}</td>
        <td class="hub-sub">${b.panels.map(pn => `${escapeHtml(pn.name)} ${fmt(pn.length)}×${fmt(pn.width)}${pn.qty > 1 ? ` ×${pn.qty}` : ''}`).join('<br>')}</td>
        <td>${escapeHtml(b.modules.join(', '))}</td>
      </tr>`).join('')}</tbody>
    </table>` : '<p class="hub-empty">Brak skrzynek szuflad drewnianych. Rysunki dotyczą szuflad Blum MOVENTO — wybierz ten system szuflad w szafce (Szuflady → System szuflad) albo w ustawieniach projektu.</p>'}`;
  el.querySelector('#db-join').addEventListener('change', e => save({ join: e.target.value }));
  el.querySelectorAll('.db-f').forEach(i => i.addEventListener('change', () => { const v = parseFloat(i.value); if (v > 0 || (['lamelloGroove', 'bottomFBSpacing', 'edgeSpacing'].includes(i.dataset.k) && v === 0)) save({ [i.dataset.k]: v }); }));
  el.querySelector('#db-open')?.addEventListener('click', () => openDrawerBoxDrawings(boxes, s, p.name));
}

// Instrukcje montażu szafek (ui/cabinetInstructions.js): ta sama forma co skrzynki szuflad -
// lista szafek, otwarcie jednej albo wszystkich naraz (jedna szafka na stronę wydruku).
function renderInstrukcje(el) {
  const p = state.project;
  const mods = p.modules || [];
  const ok = mods.filter(supportsInstructions);
  const rc = getRcSettings(p);
  const saveRc = (patch) => { p.rcSystem = { ...getRcSettings(p), ...patch }; scheduleCheckpoint(); update3D(); renderInstrukcje(el); };
  el.innerHTML = `
    <div class="hub-bar"><div><h3>Instrukcje montażu</h3>
      <div class="hub-sub">Dla każdej szafki: gdzie stoi w projekcie, lista formatek, montaż w 3D z kolejnością kroków i formatki korpusu z otworami (wymiarowane jak rysunek 2D) - w tej samej formie co instrukcje skrzynek szuflad. Przy stole RC System dodatkowo karta wiercenia.</div></div>
      ${ok.length ? `<button type="button" class="btn btn-primary" id="in-all"><i class="ti ti-printer" aria-hidden="true"></i> Otwórz wszystkie (${ok.length})</button>` : ''}
    </div>
    <div class="field-grid" style="margin:12px 0">
      <label class="hub-sub"><input type="checkbox" id="rc-on" ${rc.enabled ? 'checked' : ''}/> Wiercę na stole RC System (karta wiercenia w instrukcjach)</label>
      ${rc.enabled ? `
      <div class="field"><label>Przednia wiertarka stoi (patrząc na szynę)</label><select id="rc-front-side">
        <option value="lewa" ${rc.frontSide !== 'prawa' ? 'selected' : ''}>po lewej</option>
        <option value="prawa" ${rc.frontSide === 'prawa' ? 'selected' : ''}>po prawej</option>
      </select></div>
      <div class="field"><label>Tylna wiertarka</label><select id="rc-rear">
        <option value="pin" ${rc.rearMode === 'pin' ? 'selected' : ''}>Na pinie w szynie (co 16 mm)</option>
        <option value="stop" ${rc.rearMode === 'stop' ? 'selected' : ''}>Zderzakiem do tylnej krawędzi (37 mm)</option>
      </select></div>
      ${rc.rearMode === 'pin' ? `
      <div class="field"><label>Kalibracja: głębokość zmierzonego boku [mm]</label><input type="number" class="rc-f" data-k="calibDepth" value="${rc.calibDepth ?? ''}" placeholder="np. 510"></div>
      <div class="field"><label>Kalibracja: tylny wkręt od tylnej krawędzi [mm]</label><input type="number" class="rc-f" data-k="calibRear" value="${rc.calibRear ?? ''}" placeholder="np. 40" step="0.5"></div>
      <div class="field"><label>Kalibracja: pin tylnej wiertarki (od jej końca szyny)</label><input type="number" class="rc-f" data-k="calibPin" value="${rc.calibPin ?? ''}" placeholder="np. 7" min="1" max="21"></div>
      <div class="field"><label>Kalibracja: pin przedniej wiertarki</label><input type="number" class="rc-f" data-k="calibFrontPin" value="${rc.calibFrontPin ?? ''}" placeholder="np. 3" min="0" max="21" title="0 = do zera listwy, bez pinu"></div>` : ''}
      <div class="field"><label>Pin przedniej wiertarki przy pracy</label><input type="number" class="rc-f" data-k="frontPin" value="${rc.frontPin ?? ''}" placeholder="np. 3" min="1" max="21"></div>` : ''}
    </div>
    ${rc.enabled && rc.rearMode === 'pin' && !(rc.calibDepth > 0 && rc.calibRear > 0) ? '<p class="notice-warn fs-xs">Bez kalibracji tylny otwór łączników wypada 29–45 mm od tyłu (najbliższy pin szyny) - rysunki pokazują 37 mm, a karta wiercenia każe sprawdzić pierwszą sztukę. Zmierz raz jeden bok i wpisz dwie liczby wyżej.</p>' : ''}
    ${rc.enabled && rc.rearMode === 'pin' && rc.calibDepth > 0 && rc.calibRear > 0 ? `<p class="hub-sub">Tylny otwór na pinie (kalibracja ${rc.calibDepth} mm → ${rc.calibRear} mm od tyłu): ${[320, 510, 521, 560, 650].map((D) =>{ const r = rcRearScrew(D, rc); return `${D} mm → ${r.pin !== null && r.pin !== undefined ? `przednia: ${rcPinSideText(r.frontPin, 'przód', rc)}, tylna: ${rcPinSideText(r.pin, r.from, rc)}, ` : r.stopFallback ? 'tylna zderzakiem, ' : ''}${Math.round((D - r.x) * 10) / 10} mm od tyłu`; }).join('; ')}. Stół przyjmuje formatki do 650 mm.Przestawienie przedniej wiertarki przesuwa formatkę - tylny pin przesuwa się w drugą stronę (przednia 2 zamiast 3 = tylna 8 zamiast 7).</p>`: ''}
    ${mods.length === 0 ? '<p class="hub-empty">Projekt nie ma jeszcze szafek.</p>' : `
    <table class="hub-table">
      <thead><tr><th>Szafka</th><th>Wymiary</th><th></th></tr></thead>
      <tbody>${mods.map(m => {
        const l = moduleLabel(m);
        const can = supportsInstructions(m);
        return `<tr>
          <td><div class="hub-strong" style="font-size:13px;">${escapeHtml(l.name)}</div><div class="hub-sub">${escapeHtml(l.type)}${can ? '' : ' · instrukcja jeszcze niedostępna dla tego typu szafki'}</div></td>
          <td>${escapeHtml(l.dims)}</td>
          <td class="num" style="width:150px;">${can ? `<button type="button" class="btn btn-sm in-open" data-id="${m.id}">Otwórz instrukcję</button>` : ''}</td>
        </tr>`;
      }).join('')}</tbody>
    </table>`}`;
  el.querySelector('#rc-on')?.addEventListener('change', (e) => saveRc({ enabled: e.target.checked }));
  el.querySelector('#rc-rear')?.addEventListener('change', (e) => saveRc({ rearMode: e.target.value }));
  el.querySelector('#rc-front-side')?.addEventListener('change', (e) => saveRc({ frontSide: e.target.value }));
  el.querySelectorAll('.rc-f').forEach((i) => i.addEventListener('change', () => { const v = parseFloat(i.value); saveRc({ [i.dataset.k]: Number.isFinite(v) && v > 0 ? v : null }); }));
  el.querySelector('#in-all')?.addEventListener('click', () => openCabinetInstructions(ok, p.name));
  el.querySelectorAll('.in-open').forEach(btn => btn.addEventListener('click', () => openCabinetInstructions(mods.filter(m => m.id === btn.dataset.id), p.name)));
}

let showEmptyWalls = false;
// Tryb wymiarowania rzutów - globalny dla całego wydruku (patrz
// render/wallElevations.js: dimMode), nie per ściana: 'fronts' (domyślny) =
// fronty widoczne, wymiar szer.×wys. na każdym; 'shelves' = fronty ukryte,
// widać półki i wolną wysokość każdej wnęki między nimi. Zgłoszona potrzeba -
// czytać albo rozmiary frontów, albo układ wnętrza, bez ręcznego przeliczania.
let wallDimMode = 'fronts';

// Rzuty ścian pomieszczenia: każda ściana widziana od środka, z szafkami,
// łańcuchem szerokości, poziomami i wymiarami pionowymi (render/wallElevations.js).
function renderSciany(el) {
  const all = generateAllWallSVGs(state.project, { dimMode: wallDimMode });
  const shown = all.filter(w => showEmptyWalls || w.wall.items.length > 0);
  el.innerHTML = `
    <div class="hub-bar">
      <div><h3>Rzuty ścian</h3><div class="hub-sub">Widok każdej ściany od środka pokoju: szafki z frontami, szerokości i odstępy w rzędzie pod podłogą, poziomy wysokości oraz wymiary pionowe. Szafka narożna jest pokazana na obu ścianach, przy których stoi.</div></div>
      <div class="hub-actions">
        <label class="hub-sub"><input type="checkbox" id="hub-empty-walls" ${showEmptyWalls ? 'checked' : ''} /> pokaż ściany bez szafek</label>
        <select id="hub-wall-dimmode" title="Co pokazać i wymiarować na frontach szafek">
          <option value="fronts" ${wallDimMode === 'fronts' ? 'selected' : ''}>Fronty + ich wymiary</option>
          <option value="shelves" ${wallDimMode === 'shelves' ? 'selected' : ''}>Bez frontów: półki + wolne wysokości</option>
        </select>
        <button type="button" id="hub-walls-print" class="btn btn-sm" ${shown.length ? '' : 'disabled'}>Drukuj rzuty ścian</button>
      </div>
    </div>
    ${shown.length === 0 ? '<p class="hub-empty">Żadna szafka nie stoi jeszcze przy ścianie (sprawdź położenie i obrót szafek).</p>' : shown.map(w => `<div class="hub-wall">${w.svg}</div>`).join('')}`;
  el.querySelector('#hub-empty-walls').addEventListener('change', e => { showEmptyWalls = e.target.checked; renderSciany(el); });
  el.querySelector('#hub-wall-dimmode').addEventListener('change', e => { wallDimMode = e.target.value; renderSciany(el); });
  el.querySelector('#hub-walls-print').addEventListener('click', () => {
    const pages = shown.map(w => `<div class="page">${w.svg}</div>`).join('');
    const html = `<!DOCTYPE html><html lang="pl"><head><meta charset="UTF-8"><title>Rzuty ścian</title>
      <style>
        @page { size: A3 landscape; margin: 10mm; }
        body { font-family: 'Segoe UI', Tahoma, sans-serif; margin: 0; padding: 20px; }
        .bar { margin-bottom: 14px; } .bar button { padding: 10px 20px; background: #059669; color: #fff; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; }
        .page { page-break-after: always; margin-bottom: 24px; }
        .page:last-child { page-break-after: auto; }
        .page svg { width: 100%; height: auto; max-height: 260mm; }
        @media print { .bar { display: none; } body { padding: 0; } .page { margin: 0; } }
      </style></head><body>
      <div class="bar"><button onclick="window.print()">Drukuj / Zapisz jako PDF</button></div>
      ${pages}</body></html>`;
    openHtmlWindow(html);
  });
}

// Okleina osobno na dekory (jedna linia pod sumą) albo nic, gdy jest najwyżej jeden dekor.
function edgeDecorLine(parts) {
  const list = edgeBandingByDecor(parts, state.project.edgeBanding, state.project);
  return list.length > 1 ? `<br>Okleina wg dekoru: ${escapeHtml(formatEdgeByDecor(list))}` : '';
}

function renderOkucia(el) {
  const hw = calculateSelectedHardware();
  const allParts = collectProjectParts();
  const edgeParts = filterByChoice(allParts, state.project, currentExcluded(allParts));
  const edge = totalEdgeBandingMeters(edgeParts, state.project.edgeBanding);
  el.innerHTML = `
    <div class="hub-bar">
      <div><h3>Okucia i okleina</h3><div class="hub-sub">Lista zakupów z zaznaczonych mebli (domyślnie z całego projektu). Okleina wg wyboru krawędzi z listy formatek (domyślnie dookoła, bez pleców HDF), ${edge.toFixed(1)} mb netto, z ${Math.round(EDGE_BANDING_RESERVE * 100)}% zapasu ${(edge * (1 + EDGE_BANDING_RESERVE)).toFixed(1)} mb.${edgeDecorLine(edgeParts)}</div></div>
      <div class="hub-actions"><button type="button" id="hub-hw-print" class="btn btn-sm">Drukuj listę zakupów</button>
        <button type="button" id="hub-hw-basket" class="btn btn-sm btn-primary" disabled>Do koszyka SAS</button>
        <button type="button" id="hub-hw-heban-csv" class="btn btn-sm" disabled>CSV do koszyka Heban</button></div>
    </div>
    ${furnitureFilterHtml(allParts)}
    ${hw.length === 0 ? `<p class="hub-empty">Lista zakupów jest pusta.</p>` : `
    <table class="hub-table">
      <thead><tr><th>Pozycja</th><th class="num">Ilość</th><th>J.m.</th><th>W SAS (cena po rabacie, stan)</th><th>W Heban (cena, razem)</th></tr></thead>
      <tbody>${hw.map((h, i) => `<tr><td>${escapeHtml(h.name)}</td><td class="num">${h.qty}</td><td>${escapeHtml(h.unit || '')}</td><td class="hub-sub" data-sas-row="${i}">…</td><td class="hub-sub" data-heban-row="${i}">…</td></tr>`).join('')}</tbody>
    </table>
    <div class="hub-card" style="margin-top:14px">
      <div class="hub-strong" style="margin-bottom:4px">Zakupy w sklepie SAS</div>
      <div class="hub-sub">Pozycje SAS dobierają się same (zawiasy, prowadniki, zestawy szuflad Blum, MOVENTO, nóżki); inną wybierzesz polem „Szukaj w bazie SAS” w Kosztorysie.
      „Do koszyka SAS” kopiuje listę - potem na stronie panelu SAS (esklep.sassc.com.pl) kliknij zakładkę „Do koszyka SAS” i sprawdź koszyk przed zamówieniem.
      Zakładkę dodasz raz: przeciągnij ten przycisk na pasek zakładek → <a class="btn btn-sm" id="hub-sas-bookmarklet" href="#" draggable="true">Do koszyka SAS</a>
      · gdy przeciąganie nie działa: <button type="button" class="btn btn-sm" id="hub-sas-bookmarklet-copy">Kopiuj kod zakładki</button> i wklej go jako adres nowej zakładki (Ctrl+Shift+O → Dodaj nową zakładkę, nazwa „Do koszyka SAS”).</div>
    </div>`}`;
  bindFurnitureFilter(el, allParts, () => renderOkucia(el));
  el.querySelector('#hub-hw-print').addEventListener('click', () => printHardwareList());
  const bm = el.querySelector('#hub-sas-bookmarklet');
  if (bm) {
    bm.setAttribute('href', BASKET_BOOKMARKLET);
    bm.style.userSelect = 'auto'; // .btn ma user-select: none, co w Chrome potrafi blokować przeciąganie linku
    bm.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/uri-list', BASKET_BOOKMARKLET);
      e.dataTransfer.setData('text/plain', BASKET_BOOKMARKLET);
      e.dataTransfer.setData('text/x-moz-url', BASKET_BOOKMARKLET + '\nDo koszyka SAS');
    });
    el.querySelector('#hub-sas-bookmarklet-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(BASKET_BOOKMARKLET); showAlert('Skopiowano kod zakładki. Utwórz nową zakładkę (Ctrl+Shift+O → Dodaj nową zakładkę), nazwij ją „Do koszyka SAS” i wklej kod w polu adresu URL.'); } catch (e) { showAlert('Nie udało się skopiować do schowka.'); }
    });
    bm.addEventListener('click', (e) => { e.preventDefault(); showAlert('Przeciągnij ten przycisk na pasek zakładek przeglądarki, a potem kliknij zakładkę na stronie panelu SAS.'); });
  }
  if (!hw.length) return;
  loadSasCatalog().then((cat) => {
    const links = (state.project.pricing && state.project.pricing.sas && state.project.pricing.sas.hardware) || {};
    hw.forEach((h, i) => {
      const cell = el.querySelector(`[data-sas-row="${i}"]`);
      if (!cell) return;
      if (!cat.rows.length) { cell.textContent = 'brak katalogu SAS'; return; }
      const list = hardwareSasRows(cat.rows, links, h.name, drawerOptions(state.project.pricing));
      cell.textContent = list
        ? `${linkLabel(list)} · razem ${(linkPrice(list) * Math.ceil(h.qty)).toFixed(2).replace('.', ',')} zł${list.length === 1 && stockLabel(list[0]) ? ' · ' + stockLabel(list[0]) : ''}`
        : '— wybierz w Kosztorysie';
    });
    const btn = el.querySelector('#hub-hw-basket');
    if (!btn || !cat.rows.length) return;
    btn.disabled = false;
    btn.addEventListener('click', async () => {
      const { items, missing } = basketItems(hw, cat.rows, links, drawerOptions(state.project.pricing));
      if (!items.length) { showAlert('Żadna pozycja nie ma odpowiednika w SAS z numerem do koszyka (wgraj nowy katalog SAS).'); return; }
      try { await navigator.clipboard.writeText(basketText(items)); } catch (e) { showAlert('Nie udało się skopiować do schowka.'); return; }
      showAlert(`Skopiowano ${items.length} pozycji do koszyka SAS. Otwórz panel SAS i kliknij zakładkę „Do koszyka SAS”.`
        + (missing.length ? ` Bez odpowiednika w SAS (kup osobno): ${missing.join(', ')}.` : ''));
    });
  });
  loadHebanCatalog().then((cat) => {
    const links = (state.project.pricing && state.project.pricing.heban && state.project.pricing.heban.hardware) || {};
    const opts = drawerOptions(state.project.pricing);
    hw.forEach((h, i) => {
      const cell = el.querySelector(`[data-heban-row="${i}"]`);
      if (!cell) return;
      if (!cat.rows.length) { cell.textContent = 'brak katalogu Heban'; return; }
      const list = hardwareHebanRows(cat.rows, links, h.name, opts);
      cell.textContent = list
        ? `${hebanLinkLabel(list)} · razem ${(hebanLinkPrice(list) * Math.ceil(h.qty)).toFixed(2).replace('.', ',')} zł`
        : '— wybierz w Kosztorysie';
    });
    const btn = el.querySelector('#hub-hw-heban-csv');
    if (!btn || !cat.rows.length) return;
    btn.disabled = false;
    btn.addEventListener('click', () => {
      const { items, missing } = hebanBasketItems(hw, cat.rows, links, opts);
      if (!items.length) { showAlert('Żadna pozycja nie ma odpowiednika w Hebanie (wgraj nowy katalog Heban).'); return; }
      const name = `Heban_okucia_${String(state.project.name || 'projekt').replace(/[^\p{L}\p{N}_-]+/gu, '_')}.csv`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([hebanBasketCsv(items)], { type: 'text/csv;charset=utf-8' }));
      a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      showAlert(`Zapisano ${name} (${items.length} pozycji). W panelu Hebanu zaimportuj plik CSV do koszyka i sprawdź go przed zamówieniem.`
        + (missing.length ? ` Bez odpowiednika w Hebanie (kup osobno): ${missing.join(', ')}.` : ''));
    });
  });
}

function renderKosztorys(el) {
  el.innerHTML = `
    <div class="hub-bar"><div><h3>Kosztorys</h3><div class="hub-sub">${escapeHtml(state.project.name || 'bez nazwy')} · ceny edytowalne, liczone na żywo, zapisują się razem z projektem.</div></div></div>
    <div id="hub-cost-root"></div>`;
  mountKosztorys(el.querySelector('#hub-cost-root'));
  renderOfferCard(el);
}

// Oferta dla klienta: dane firmy/klienta zapisują się w projekcie (state.project.offer),
// wydruk bierze cenę z kosztorysu (bez rozbicia na koszty i marżę) i zdjęcie
// bieżącego widoku 3D.
function renderOfferCard(el) {
  const o = getOfferSettings(state.project);
  const card = document.createElement('div');
  card.className = 'hub-card';
  card.style.marginTop = '14px';
  card.innerHTML = `
    <div class="hub-strong" style="margin-bottom:4px">Oferta dla klienta</div>
    <div class="hub-sub" style="margin-bottom:10px">Wydruk zawiera zakres zabudowy, wizualizację 3D (bieżący widok sceny) i cenę netto / VAT / brutto - bez kosztów i marży. Dane zapisują się razem z projektem.</div>
    <div class="field-grid">
      <div class="field"><label>Nazwa firmy</label><input type="text" class="offer-f" data-k="company" value="${escapeHtml(o.company)}"></div>
      <div class="field"><label>Klient</label><input type="text" class="offer-f" data-k="clientName" value="${escapeHtml(o.clientName)}"></div>
      <div class="field"><label>Numer oferty</label><input type="text" class="offer-f" data-k="number" value="${escapeHtml(o.number)}"></div>
      <div class="field"><label>Ważność oferty (dni)</label><input type="number" class="offer-f" data-k="validDays" value="${escapeHtml(o.validDays)}" min="0"></div>
    </div>
    <div class="field"><label>Dane kontaktowe (adres, telefon, e-mail)</label><textarea class="offer-f" data-k="contact" rows="2">${escapeHtml(o.contact)}</textarea></div>
    <div class="field"><label>Uwagi (termin realizacji, warunki płatności)</label><textarea class="offer-f" data-k="notes" rows="3">${escapeHtml(o.notes)}</textarea></div>
    <label class="hub-sub row-center" style="margin-bottom:12px"><input type="checkbox" id="offer-snap" checked> Dołącz zdjęcie widoku 3D</label>
    <button type="button" id="offer-print" class="btn btn-primary btn-sm">Podgląd i wydruk oferty</button>`;
  el.appendChild(card);

  card.querySelectorAll('.offer-f').forEach(inp => inp.addEventListener('input', () => {
    state.project.offer = { ...getOfferSettings(state.project), [inp.dataset.k]: inp.type === 'number' ? (parseFloat(inp.value) || 0) : inp.value };
    scheduleCheckpoint(); // inaczej cofnięcie późniejszej zmiany kasowałoby wpisane dane oferty
  }));
  card.querySelector('#offer-print').addEventListener('click', () => {
    const snapshot = card.querySelector('#offer-snap').checked ? captureViewerSnapshot() : null;
    const html = buildOfferHtml({ project: state.project, cost: calculateProjectCost(), snapshot });
    openHtmlWindow(html);
  });
}

function renderKontrola(el) {
  renderProjectCheck(el, (moduleId) => {
    state.activeModuleId = moduleId;
    closeProductionHub();
    update3D();
    updateSidebar();
    initPropertiesPanel();
  });
}

function renderRozkroj(el) {
  el.innerHTML = '<div id="hub-cutplan"></div><div id="hub-fronts-dxf"></div>';
  const dxf = mountFrontsDxf(el.querySelector('#hub-fronts-dxf'));
  // Zmiana rozmiaru arkusza w rozkroju zmienia też arkusze DXF.
  el.querySelector('#hub-cutplan').addEventListener('input', () => dxf.refresh());
  mountCutPlan(el.querySelector('#hub-cutplan'));
}

const RENDERERS = {
  formatki: renderFormatki,
  rozkroj: renderRozkroj,
  rysunki: renderRysunki,
  skrzynki: renderSzuflady,
  instrukcje: renderInstrukcje,
  sciany: renderSciany,
  blaty: renderBlaty,
  okucia: renderOkucia,
  kontrola: renderKontrola,
  kosztorys: renderKosztorys,
};

// Zakładki trybów w górnym pasku (ui/layout.js): Projekt / Produkcja / Wycena.
// Okno raportów odpowiada trybom Produkcja i Wycena (sekcja Kosztorys).
function setModeTab(mode) {
  document.querySelectorAll('.mode-tab').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
}

let escHandler = null;

export function closeProductionHub() {
  document.getElementById('production-hub')?.remove();
  if (escHandler) { document.removeEventListener('keydown', escHandler); escHandler = null; }
  setModeTab('projekt');
}

export function openProductionHub(section = 'formatki') {
  exitIsolation(); // miniatury i obraz do oferty mają pokazywać cały projekt
  document.getElementById('production-hub')?.remove();
  if (escHandler) document.removeEventListener('keydown', escHandler);

  const overlay = document.createElement('div');
  overlay.id = 'production-hub';
  overlay.className = 'hub-overlay';
  overlay.innerHTML = `
    <div class="hub-modal" role="dialog" aria-label="Produkcja i raporty">
      <div class="hub-nav">
        <div class="hub-title">Produkcja</div>
        ${SECTIONS.map(s => `<button type="button" class="hub-nav-item" data-section="${s.id}"><i class="ti ${s.icon}" aria-hidden="true"></i>${s.label}</button>`).join('')}
        <div class="hub-spacer"></div>
        <button type="button" id="hub-close" class="btn btn-sm">Zamknij</button>
      </div>
      <div class="hub-content" id="hub-content"></div>
    </div>`;
  document.body.appendChild(overlay);

  const contentEl = overlay.querySelector('#hub-content');
  function show(id) {
    overlay.querySelectorAll('.hub-nav-item').forEach(b => b.classList.toggle('active', b.dataset.section === id));
    setModeTab(id === 'kosztorys' ? 'wycena' : 'produkcja');
    contentEl.scrollTop = 0;
    RENDERERS[id](contentEl);
  }
  overlay.querySelectorAll('.hub-nav-item').forEach(b => b.addEventListener('click', () => show(b.dataset.section)));
  overlay.querySelector('#hub-close').addEventListener('click', closeProductionHub);
  overlay.addEventListener('click', e => { if (e.target === overlay) closeProductionHub(); });
  escHandler = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal-overlay, .hub-overlay ~ div[style*="z-index: 10000"]')) closeProductionHub(); };
  document.addEventListener('keydown', escHandler);
  show(section);
}
