// src/engine/edgeBanding.js
//
// Oklejanie krawędzi. Domyślnie stolarnia okleja WSZYSTKIE formatki dookoła
// (zgłoszone przez użytkownika), więc obwód = 2*(długość+szerokość). Wyjątek: plecy
// z HDF i blaty (kategorie "Plecy", "Blat") - domyślnie bez okleiny. Formatka L
// (wieniec/półka narożna) ma ten sam obwód co jej prostokąt opisany, bo wcięcie w
// rogu nie zmienia obwodu, więc wystarczy length/width.
//
// Wybór krawędzi (project.edgeBanding): mapa klucz formatki -> [dł.1, dł.2, szer.1,
// szer.2] (true = okleić). Klucz to ta sama tożsamość, po której lista formatek
// zlicza sztuki (kategoria|nazwa|długość|szerokość), więc wybór dotyczy wszystkich
// identycznych formatek w projekcie. Brak wpisu = reguła domyślna (dookoła albo nic).
// Formatka z materialId (fronty, boki dokładane, blendy) ma klucz z materiałem - ta sama
// tożsamość co wiersz listy formatek, więc dwa fronty o tych samych wymiarach w różnych
// materiałach mają osobne ustawienia. Stary klucz bez materiału (projekty sprzed tej
// zmiany) dalej działa jako zapasowy.
import { baseCategory, partMaterialLabel } from "../core/materialCatalog.js";

export const EDGE_BANDING_EXCLUDED_CATEGORIES = ['Plecy', 'Blat'];
// Zapas okleiny doliczany do zamówienia (odpad na końcach, docinanie).
export const EDGE_BANDING_RESERVE = 0.10;

// Kolejność krawędzi w tablicach: dłuższa 1, dłuższa 2, krótsza 1, krótsza 2.
export const EDGE_NAMES = ['dłuższa 1', 'dłuższa 2', 'krótsza 1', 'krótsza 2'];

export function isEdgeBanded(part) {
  return !EDGE_BANDING_EXCLUDED_CATEGORIES.includes(baseCategory(part.category)); // „Plecy: HDF …” też bez okleiny
}

const baseEdgeKey = (part) => `${part.category}|${part.name}|${part.length}|${part.width}`;

export function edgeKey(part) {
  const base = baseEdgeKey(part);
  return part.materialId ? `${base}|${part.materialId}` : base;
}

// rules: project.edgeBanding (albo null). Zwraca [dł.1, dł.2, szer.1, szer.2].
export function getPartEdges(part, rules = null) {
  const r = rules && (rules[edgeKey(part)] || rules[baseEdgeKey(part)]);
  if (Array.isArray(r) && r.length === 4) return r.map(Boolean);
  // Formatka może mieć własny domyślny wybór (np. panel poziomy - tylko przód).
  if (Array.isArray(part.defaultEdges) && part.defaultEdges.length === 4) return part.defaultEdges.map(Boolean);
  const all = isEdgeBanded(part);
  return [all, all, all, all];
}

// Zapisuje wybór krawędzi; wybór równy regule domyślnej usuwa wpis (mapa nie puchnie).
// Zwraca nową mapę reguł (nie mutuje argumentu).
export function withEdges(rules, part, edges) {
  const next = { ...(rules || {}) };
  const def = getPartEdges(part, null);
  // Wybór równy domyślnemu usuwa wpis - chyba że zostałby stary klucz bez materiału, który
  // by go nadpisał; wtedy zapisujemy domyślny wybór jawnie.
  if (edges.every((e, i) => Boolean(e) === def[i]) && !(part.materialId && next[baseEdgeKey(part)])) delete next[edgeKey(part)];
  else next[edgeKey(part)] = edges.map(Boolean);
  return next;
}

// Liczba sklejonych płyt (panel 36 mm = 2 × 18): formatki mają w nazwie „[sklejane ×N]” (engine/cabinet.js),
// a ich qty to już N × liczba paneli. Okleina idzie na krawędź całej sklejki, nie na każdą warstwę.
export function partLayers(part) {
  const m = /\[sklejane ×(\d+)\]/.exec(String((part && part.name) || ''));
  return m ? Math.max(1, parseInt(m[1], 10)) : 1;
}

// Taśma w sklepie: 23 mm (płyta 18/19) i 43 mm (sklejka 2 × 18/19).
export const EDGE_TAPE_WIDTHS = [23, 43];
export const edgeTapeWidth = (part) => (partLayers(part) > 1 ? 43 : 23);

// Sztuki do okleiny: sklejka to jeden element (qty / warstwy).
const edgePieces = (part) => (parseFloat(part.qty) || 1) / partLayers(part);

export function partEdgeBandingMm(part, rules = null) {
  const [l1, l2, w1, w2] = getPartEdges(part, rules);
  const len = parseFloat(part.length) || 0;
  const wid = parseFloat(part.width) || 0;
  return (l1 + l2) * len + (w1 + w2) * wid;
}

export function totalEdgeBandingMeters(parts, rules = null) {
  const mm = parts.reduce((sum, p) => sum + partEdgeBandingMm(p, rules) * edgePieces(p), 0);
  return mm / 1000;
}

// Dekor do okleiny: sam dekor bez kategorii („Korpus: U702” i „Szuflada: U702” -> „U702”), żeby ten sam
// kolor w korpusie, szufladach i plecach był jedną pozycją. Front laminowany liczy się pod nazwą materiału (ten sam dekor co korpus = jedna pozycja),
// kategorie bez wybranego dekoru - „bez dekoru”. Front liczy się pod nazwą swojego materiału.
export function edgeDecorName(part, project = null) {
  if (part.category === 'Front') {
    // front laminowany: nazwa materiału z cennika (bez „Front:” i płyty), więc ten sam dekor co korpus = jedna pozycja
    const list = (project && project.pricing && project.pricing.frontMaterials) || [];
    const m = list.find((x) => x.id === part.materialId) || list[0];
    return (m && String(m.name || '').trim()) || 'Front';
  }
  const label = partMaterialLabel(part, project);
  const i = label.indexOf(': ');
  return i >= 0 ? label.slice(i + 2) : 'bez dekoru';
}

// Okleina rozbita na dekory i szerokość taśmy (23 / 43 mm): obrzeże kupuje się w kolorze płyty.
// Grupy w kolejności pierwszego wystąpienia, bez okleiny pomijane. Zwraca [{ label, decor, tape, meters }]
// (netto, bez zapasu).
export function edgeBandingByDecor(parts, rules = null, project = null) {
  const map = new Map();
  parts.forEach((p) => {
    const mm = partEdgeBandingMm(p, rules) * edgePieces(p);
    if (mm <= 0) return;
    const decor = edgeDecorName(p, project);
    const tape = edgeTapeWidth(p);
    const key = `${decor}|${tape}`;
    const g = map.get(key) || { label: `${decor} · taśma ${tape} mm`, decor, tape, mm: 0 };
    g.mm += mm;
    map.set(key, g);
  });
  return [...map.values()].map(({ mm, ...g }) => ({ ...g, meters: mm / 1000 }));
}

// Tekst „Korpus: U702: 12,3 mb · Front: …: 4,0 mb” (bez HTML - wstawiając do innerHTML użyj escapeHtml).
export function formatEdgeByDecor(list) {
  return list.map((d) => `${d.label}: ${d.meters.toFixed(1)} mb`).join(' · ');
}

// Opis słowny do etykiet i list: "dookoła", "brak" albo "2 dł. + 1 szer.".
export function describeEdges(edges) {
  const n = edges.filter(Boolean).length;
  if (n === 4) return 'dookoła';
  if (n === 0) return 'brak';
  const long = edges[0] + edges[1];
  const short = edges[2] + edges[3];
  return [long ? `${long} dł.` : '', short ? `${short} szer.` : ''].filter(Boolean).join(' + ');
}
