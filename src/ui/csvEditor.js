// src/ui/csvEditor.js
// Edytor i eksport CSV listy formatek (przycisk "Eksport CSV" w oknie Produkcja).
import { collectProjectParts } from "../engine/cabinet.js";
import { aggregateByFurniture, furnitureLegend, getMergeParts, setMergeParts } from "../core/furnitureGroups.js";
import { furnitureFilterHtml, bindFurnitureFilter, currentExcluded } from "./furnitureFilter.js";
import { state } from "../core/state.js";
import { escapeHtml, downloadFile } from "../utils/dom.js";
import { openModal, showAlert } from "../utils/modal.js";
import { getPartEdges, describeEdges } from "../engine/edgeBanding.js";
import { buildFc2Csv, fc2SymbolSlots, getFc2Settings, filterRows, fileSlug } from "../engine/fc2Export.js";
import { scheduleCheckpoint } from "../core/history.js";
import { baseCategory, partMaterialLabel } from "../core/materialCatalog.js";
import { openCechOrder } from "./cechOrderModal.js";
import { C, FONT } from "../render/drawingPalette.js";

const DISPLAY_FILTERS = [
    { value: 'all', label: 'Wszystko' },
    { value: 'Korpus', label: 'Korpus' },
    { value: 'Front', label: 'Fronty' },
    { value: 'Plecy', label: 'Plecy' },
    { value: 'Szuflada', label: 'Szuflady' }
];
const CAT_ORDER = { 'Korpus': 1, 'Front': 2, 'Szuflada': 3, 'Plecy': 4, 'Inne': 5 };

// meta: { materialId, edges, furniture, label } - materiał i krawędzie nie edytowane w tabeli, potrzebne
// do eksportu FC2; furniture = numer mebla z legendy (przedrostek opisu w FC2/SAS, kolumna „Mebel”),
// label = pełna nazwa mebla (do legendy w CSV i wycięcia z nazwy formatki w opisie).
// Kolejność pól input w wierszu jest ważna (indeksy w saveCsv / collectFc2).
function rowHtml(cat, name, length, width, qty, source, edges, meta = {}) {
    return `
      <tr data-category="${escapeHtml(cat)}" data-label="${escapeHtml(meta.label || '')}" data-mat="${escapeHtml(meta.materialId || '')}" data-edges="${escapeHtml(JSON.stringify(meta.edges || [true, true, true, true]))}">
        <td><input type="text" class="input csv-cat-input" data-cat="${escapeHtml(cat)}" value="${escapeHtml(cat)}"></td>
        <td><input type="text" class="input" value="${escapeHtml(name)}"></td>
        <td><input type="text" class="input csv-furn-input" value="${escapeHtml(meta.furniture || '')}" title="Numer mebla z legendy - przedrostek opisu formatki w FC2 / SAS"></td>
        <td><input type="number" class="input" value="${length}"></td>
        <td><input type="number" class="input" value="${width}"></td>
        <td><input type="number" class="input" value="${qty}"></td>
        <td><input type="text" class="input csv-small" value="${escapeHtml(source)}"></td>
        <td><input type="text" class="input csv-small" value="${escapeHtml(edges)}"></td>
        <td class="csv-del"><button type="button" class="btn btn-sm btn-danger btn-del-row" title="Usuń wiersz"><i class="ti ti-x" aria-hidden="true"></i></button></td>
      </tr>`;
}

// rawParts = formatki z collectProjectParts (każda z furnitureKey); tabela sumuje je w obrębie
// mebla tylko z zaznaczonych mebli.
function openCsvEditorModal(rawParts) {
    let displayFilter = 'all';
    const excludedMaterials = new Set();   // odznaczone materiały (tylko w tym oknie)
    const rules = state.project.edgeBanding;
    const fc2 = getFc2Settings(state.project);
    let excluded = currentExcluded(rawParts);
    const fc2Slots = fc2SymbolSlots(aggregateByFurniture(rawParts, state.project), state.project);

    function rowsHtml() {
        const partsList = aggregateByFurniture(rawParts, state.project, excluded, { merge: getMergeParts(state.project) });
        // „Korpus: <dekor>” obok „Korpus”, każdy dekor zgrupowany razem; w kategorii po meblu
        partsList.sort((a, b) => (CAT_ORDER[baseCategory(a.category)] || 99) - (CAT_ORDER[baseCategory(b.category)] || 99)
            || String(a.category).localeCompare(String(b.category), 'pl')
            || String(a.furnitureCode).localeCompare(String(b.furnitureCode), 'pl', { numeric: true }));
        return partsList.map(p => rowHtml(
            p.category || 'Inne', p.name, p.length, p.width, p.qty, (p.modules || []).join(' + '),
            describeEdges(getPartEdges(p, rules)), { materialId: p.materialId, edges: getPartEdges(p, rules), furniture: p.furnitureCode, label: p.furnitureLabel }
        )).join('');
    }
    const furnitureHtml = furnitureFilterHtml(rawParts);
    // Legenda numerów mebli (M1 = Szafa przy łóżku) - w opisie SAS/FC2 idzie tylko numer.
    const legend = furnitureLegend(state.project, rawParts);
    const legendText = () => legend.map(l => `${l.code} = ${l.label}`).join('\n');
    const legendHtml = legend.length ? `
            <div class="csv-legend">
              <b>Legenda mebli</b> <span class="hint">(w opisie formatki w SAS / FC2 jest tylko numer)</span>
              <div class="csv-legend-list">${legend.map(l => `<span><b>${escapeHtml(l.code)}</b> ${escapeHtml(l.label)}</span>`).join('')}</div>
              <div style="display:flex;gap:6px;margin-top:6px">
                <button type="button" class="btn btn-sm" id="csv-legend-copy"><i class="ti ti-clipboard" aria-hidden="true"></i> Kopiuj legendę</button>
                <button type="button" class="btn btn-sm" id="csv-legend-print"><i class="ti ti-printer" aria-hidden="true"></i> Drukuj legendę</button>
              </div>
            </div>` : '';

    const dlg = openModal({
        title: 'Menedżer formatek (Pre-flight)',
        subtitle: 'Przed eksportem możesz poprawić, dodać lub usunąć formatki. Zmiany dotyczą tylko pliku CSV.',
        width: 980,
        dismissable: false,
        body: `${furnitureHtml}${legendHtml}
            <div id="csv-display-filters" class="csv-filters"></div>
            <div id="csv-material-filters" class="csv-filters" style="margin-top:8px"></div>
            <div id="csv-filter-count" class="modal-sub" style="margin:8px 0"></div>
            <label style="display:block;margin-bottom:8px"><input type="checkbox" id="csv-merge" ${getMergeParts(state.project) ? 'checked' : ''}> Łącz jednakowe formatki z różnych mebli</label>
            <div class="csv-table-wrap">
              <table class="cost-table csv-table">
                <thead><tr>
                  <th>Kategoria</th><th>Nazwa elementu</th><th style="width:110px">Mebel</th><th style="width:90px">Dł. (mm)</th><th style="width:90px">Szer. (mm)</th>
                  <th style="width:70px">Ilość</th><th>Źródło / Szafki</th><th style="width:110px">Okleina</th><th style="width:50px"></th>
                </tr></thead>
                <tbody id="csv-editor-tbody">${rowsHtml()}</tbody>
              </table>
            </div>
            <details class="fc2-settings" style="margin-top:12px">
              <summary><b>Eksport FC2 / SAS</b> - symbole materiałów i okleiny (zapamiętywane w projekcie)</summary>
              <div class="fc2-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;margin-top:8px">
                ${fc2Slots.map(sl => `<label class="field"><span>${escapeHtml(sl.label)}</span><input type="text" class="input fc2-symbol" data-key="${escapeHtml(sl.key)}" value="${escapeHtml(fc2.symbols[sl.key] || '')}" placeholder="${escapeHtml(sl.auto || sl.label)}" title="Puste = ${escapeHtml(sl.auto || sl.label)} (z projektu)">
                  <input type="text" class="input fc2-edge-slot" data-key="${escapeHtml(sl.key)}" value="${escapeHtml(fc2.edges[sl.key] || '')}" placeholder="okleina: jak wspólna" title="Okleina tej płyty (puste = wspólna)"></label>`).join('')}
                <label class="field"><span>Okleina wspólna</span><input type="text" class="input" id="fc2-edge" value="${escapeHtml(fc2.edgeSymbol)}"></label>
                <label class="field" style="align-self:end"><span><input type="checkbox" id="fc2-bolding" ${fc2.bolding ? 'checked' : ''}> Pogrubienie</span></label>
                <label class="field" style="align-self:end"><span><input type="checkbox" id="fc2-grain" ${fc2.grain ? 'checked' : ''}> Struktura (tylko SAS)</span></label>
              </div>
              <div class="hint">Okleina: dłuższe krawędzie = góra/dół, krótsze = lewa/prawa. Puste pole symbolu = indeks SAS płyty z projektu (dekor korpusu, płyta frontu z cennika), a gdy płyty nie ma w bazie SAS - jej nazwa; wpisz symbol tylko, żeby to zmienić. Opis = numer mebla z legendy + nazwa formatki (np. „M1 Bok”), bez polskich liter, maks. 50 znaków.
                SAS: „Kopiuj do SAS” → w eSAS w zamówieniu „Import danych” → „Wklej ze schowka” → „Importuj”. Do SAS formatki idą bez oklejania (okleina tylko w pliku FC2).</div>
            </details>`,
        footer: [
            { label: 'Dodaj pusty wiersz', icon: 'plus', onClick: () => addRow() },
            { label: 'Anuluj' },
            { label: 'Kopiuj do SAS', icon: 'clipboard', onClick: (close) => copySas(close) },
            { label: 'Zamówienie CECH (PDF)', icon: 'file-type-pdf', onClick: () => orderCech() },
            { label: 'Zapisz plik FC2', icon: 'file-export', onClick: (close) => saveFc2(close) },
            { label: 'Zapisz plik CSV', kind: 'primary', icon: 'device-floppy', onClick: (close) => saveCsv(close) },
        ],
    });
    // "Dodaj" po lewej, reszta po prawej
    dlg.footEl.firstElementChild.style.marginRight = 'auto';
    const root = dlg.modal;

    function getRowCategory(tr) {
        const catInput = tr.querySelector('.csv-cat-input');
        return (catInput ? catInput.value : tr.getAttribute('data-category') || 'Inne').trim();
    }

    const rowMaterial = (tr) => ({ category: getRowCategory(tr), materialId: tr.getAttribute('data-mat') || undefined });
    const materialName = (tr) => partMaterialLabel(rowMaterial(tr), state.project);
    const isShown = (tr) => filterRows([rowMaterial(tr)], state.project, { category: displayFilter, excludedMaterials }).length > 0;
    const shownRows = () => [...root.querySelectorAll('#csv-editor-tbody tr')].filter(isShown);

    // Lista materiałów = to, co jest teraz w tabeli (po zmianie grup, kategorii albo wierszy).
    function renderMaterialFilters() {
        const names = [...new Set([...root.querySelectorAll('#csv-editor-tbody tr')].map(materialName))]
            .sort((a, b) => a.localeCompare(b, 'pl'));
        const wrap = root.querySelector('#csv-material-filters');
        wrap.innerHTML = '<b>Materiał:</b>' + names.map(n => `<label><input type="checkbox" class="csv-mat" value="${escapeHtml(n)}" ${excludedMaterials.has(n) ? '' : 'checked'}> ${escapeHtml(n)}</label>`).join('');
        wrap.querySelectorAll('.csv-mat').forEach(box => {
            box.addEventListener('change', () => {
                if (box.checked) excludedMaterials.delete(box.value); else excludedMaterials.add(box.value);
                applyDisplayFilter();
            });
        });
    }

    // Nazwa pliku: kategoria (albo całe zlecenie), a przy jednym wybranym materiale - ten materiał.
    function fileSuffix() {
        const names = new Set(shownRows().map(materialName));
        const base = displayFilter === 'all' ? 'Cale_Zlecenie' : displayFilter;
        if (!excludedMaterials.size || names.size !== 1) return base;
        return fileSlug([...names][0]) || base;
    }

    function nothingToExport() {
        if (shownRows().length) return false;
        showAlert('Brak formatek do eksportu - zaznacz materiał albo zmień kategorię.');
        return true;
    }

    function applyDisplayFilter() {
        let visible = 0;
        root.querySelectorAll('#csv-editor-tbody tr').forEach(tr => {
            tr.setAttribute('data-category', getRowCategory(tr));
            const show = isShown(tr);
            tr.style.display = show ? '' : 'none';
            if (show) visible++;
        });
        const label = DISPLAY_FILTERS.find(f => f.value === displayFilter)?.label || 'Wszystko';
        root.querySelector('#csv-filter-count').textContent = visible === 0
            ? `Brak formatek w widoku: ${label}`
            : `Widoczne formatki: ${visible} (${label})`;
        root.querySelectorAll('.csv-filter-btn').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-filter') === displayFilter);
        });
    }

    function renderFilterButtons() {
        const wrap = root.querySelector('#csv-display-filters');
        wrap.innerHTML = DISPLAY_FILTERS.map(f => `<button type="button" class="btn btn-sm csv-filter-btn" data-filter="${f.value}">${f.label}</button>`).join('');
        wrap.querySelectorAll('.csv-filter-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                displayFilter = btn.getAttribute('data-filter');
                applyDisplayFilter();
            });
        });
    }

    function addRow() {
        const defaultCat = displayFilter === 'all' ? 'Inne' : displayFilter;
        root.querySelector('#csv-editor-tbody').insertAdjacentHTML('beforeend', rowHtml(defaultCat, 'Nowa formatka', 0, 0, 1, 'Ręcznie dodane', 'dookoła'));
        attachRowEvents();
        renderMaterialFilters();
        applyDisplayFilter();
    }

    function attachRowEvents() {
        root.querySelectorAll('.btn-del-row').forEach(btn => {
            btn.onclick = function() {
                this.closest('tr').remove();
                renderMaterialFilters();
                applyDisplayFilter();
            };
        });
        root.querySelectorAll('.csv-cat-input').forEach(inp => {
            inp.onchange = function() {
                this.closest('tr').setAttribute('data-category', this.value.trim());
                this.setAttribute('data-cat', this.value.trim());
                renderMaterialFilters();
                applyDisplayFilter();
            };
        });
    }

    function saveCsv(close) {
        if (nothingToExport()) return;
        let csvContent = "﻿Kategoria;Mebel;Nazwa mebla;Nazwa;Dlugosc(mm);Szerokosc(mm);Ilosc;Zrodlo;Okleina;Material\n";

        shownRows().forEach(tr => {
            const inputs = tr.querySelectorAll('input');
            const cat = inputs[0].value.replace(/"/g, '""');
            const material = materialName(tr).replace(/"/g, '""');

            const name = inputs[1].value.replace(/"/g, '""');
            const furn = inputs[2].value.replace(/"/g, '""');
            const len = inputs[3].value;
            const wid = inputs[4].value;
            const qty = inputs[5].value;
            const src = inputs[6].value.replace(/"/g, '""');
            const edge = inputs[7].value.replace(/"/g, '""');

            const furnLabel = (tr.getAttribute('data-label') || '').replace(/"/g, '""');
            csvContent += `"${cat}";"${furn}";"${furnLabel}";"${name}";${len};${wid};${qty};"${src}";"${edge}";"${material}"\n`;
        });

        const projName = state.project.name.replace(/\s+/g, '_');
        downloadFile(`Formatki_${fileSuffix()}_${projName}.csv`, csvContent, 'text/csv;charset=utf-8;');
        close();
    }

    // Eksport FC2: te same wiersze co CSV (z poprawkami z tabeli i filtrem kategorii), symbole z
    // pól pod tabelą. Okleina z ustawień krawędzi formatki; wpisane ręcznie „dookoła”/„brak” wygrywa.
    function saveFc2(close) {
        if (nothingToExport()) return;
        const { rows, allRows, settings } = collectFc2();
        const projName = state.project.name.replace(/\s+/g, '_');
        downloadFile(`FC2_${fileSuffix()}_${projName}.csv`, buildFc2Csv(rows, state.project, settings, 'fc2', allRows), 'text/csv;charset=utf-8;');
        close();
    }

    // SAS (eSAS): te same wiersze w układzie FastCut, do schowka - w eSAS „Import danych” → „Wklej ze schowka”.
    async function copySas(close) {
        if (nothingToExport()) return;
        const { rows, allRows, settings } = collectFc2();
        const text = buildFc2Csv(rows, state.project, settings, 'sas', allRows);
        try {
            await navigator.clipboard.writeText(text);
            close();
            showAlert(`Skopiowano ${text.trim().split('\r\n').filter(Boolean).length} formatek. W eSAS: zamówienie → „Import danych” → „Wklej ze schowka” → „Importuj”.`);
        } catch (e) {
            const projName = state.project.name.replace(/\s+/g, '_');
            downloadFile(`SAS_${fileSuffix()}_${projName}.csv`, text, 'text/csv;charset=utf-8;');
            close();
        }
    }

    // CECH: te same wiersze co do FC2 / SAS; okno zostaje otwarte pod spodem.
    function orderCech() {
        if (!nothingToExport()) openCechOrder(collectFc2().rows);
    }

    function collectFc2() {
        const symbols = {};
        root.querySelectorAll('.fc2-symbol').forEach(inp => { if (inp.value.trim()) symbols[inp.getAttribute('data-key')] = inp.value.trim(); });
        const settings = { symbols: { ...getFc2Settings(state.project).symbols, ...symbols }, edgeSymbol: root.querySelector('#fc2-edge').value.trim(), bolding: root.querySelector('#fc2-bolding').checked, grain: root.querySelector('#fc2-grain').checked };
        root.querySelectorAll('.fc2-symbol').forEach(inp => { if (!inp.value.trim()) delete settings.symbols[inp.getAttribute('data-key')]; });
        settings.edges = { ...getFc2Settings(state.project).edges };
        root.querySelectorAll('.fc2-edge-slot').forEach(inp => {
            const k = inp.getAttribute('data-key');
            if (inp.value.trim()) settings.edges[k] = inp.value.trim(); else delete settings.edges[k];
        });
        state.project.fc2Export = settings;
        scheduleCheckpoint();

        const rows = [];
        root.querySelectorAll('#csv-editor-tbody tr').forEach(tr => {
            const inputs = tr.querySelectorAll('input');
            const category = inputs[0].value.trim();
            const edgeText = inputs[7].value.trim();
            let edges;
            try { edges = JSON.parse(tr.getAttribute('data-edges')); } catch (e) { edges = [true, true, true, true]; }
            if (edgeText === 'dookoła') edges = [true, true, true, true];
            if (edgeText === 'brak') edges = [false, false, false, false];
            rows.push({ category, name: inputs[1].value, furnitureCode: inputs[2].value, furnitureLabel: tr.getAttribute('data-label') || '', length: inputs[3].value, width: inputs[4].value, qty: inputs[5].value, materialId: tr.getAttribute('data-mat') || undefined, edges });
        });
        return { rows: filterRows(rows, state.project, { category: displayFilter, excludedMaterials }), allRows: rows, settings };
    }

    // Zmiana wyboru grup przelicza tabelę od nowa (ręczne poprawki w wierszach przepadają);
    // wybór zapisuje się w projekcie - ten sam w planie rozkroju.
    function rebuildRows() {
        root.querySelector('#csv-editor-tbody').innerHTML = rowsHtml();
        attachRowEvents();
        renderMaterialFilters();
        applyDisplayFilter();
    }
    bindFurnitureFilter(root, rawParts, (next) => {
        excluded = next;
        rebuildRows();
    });
    root.querySelector('#csv-merge').addEventListener('change', (e) => {
        setMergeParts(state.project, e.target.checked);
        scheduleCheckpoint();
        rebuildRows();
    });

    root.querySelector('#csv-legend-copy')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(legendText()); showAlert('Skopiowano legendę mebli.'); }
        catch (e) { downloadFile(`Legenda_${state.project.name.replace(/\s+/g, '_')}.txt`, legendText(), 'text/plain;charset=utf-8;'); }
    });
    root.querySelector('#csv-legend-print')?.addEventListener('click', () => {
        const w = window.open('', '_blank');
        if (!w) return;
        w.document.write(`<!doctype html><meta charset="utf-8"><title>Legenda mebli</title>
          <style>body{font-family:${FONT};padding:20px}td{padding:4px 12px;font-size:14pt;border-bottom:1px solid ${C.slate300}}</style>
          <h2>${escapeHtml(state.project.name || 'Projekt')} - legenda mebli</h2>
          <table>${legend.map(l => `<tr><td><b>${escapeHtml(l.code)}</b></td><td>${escapeHtml(l.label)}</td></tr>`).join('')}</table>`);
        w.document.close();
        w.print();
    });

    renderFilterButtons();
    attachRowEvents();
    renderMaterialFilters();
    applyDisplayFilter();
}

// Akcja wołana z okna Produkcja (ui/productionHub.js): liczy formatki w chwili
// wywołania, nie polega na zmiennych z renderu panelu.
export function openCsvExport() {
  const allParts = collectProjectParts();
  if (allParts.length === 0) {
    showAlert("Twój projekt jest pusty. Dodaj szafkę, aby wygenerować formatki.");
    return;
  }
  openCsvEditorModal(allParts);
}
