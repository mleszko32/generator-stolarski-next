// src/engine/cechOrder.js
//
// Zamówienie formatek w hurtowni CECH: wiersze listy formatek -> pozycje formularza
// (public/cech-formularz.pdf), osobny plik dla każdej grubości płyty, najwyżej 100 pozycji w pliku.
// „Wysokość” = długość formatki (wzdłuż słojów), „Szerokość” = szerokość; „Oklejanie Wys./Szer.”
// = ile krawędzi o tym wymiarze okleić (0-2). Czyste funkcje; PDF wypełnia engine/cechPdf.js.
import { partBoardName } from "./fc2Export.js";
import { parseBoardDecor } from "../core/boardMatch.js";
import { decorThickness, projectBoardThickness } from "../core/boardThickness.js";
import { baseCategory } from "../core/materialCatalog.js";

export const CECH_MAX_ROWS = 100;
const HDF_THICKNESS = 3;

// Kod do kolumny „Materiał”: „U702 ST9”, „K003 PW”, „HDF HD3037”; bez kodu - nazwa płyty.
export function cechMaterialCode(part, project) {
  const board = partBoardName(part, project);
  const d = parseBoardDecor(board);
  if (!d) return board || baseCategory(part.category) || "";
  const kind = d.kind === "board" ? "" : `${d.kind.toUpperCase()} `;
  return `${kind}${d.code}${d.structure ? ` ${d.structure}` : ""}`;
}

export function cechThickness(part, project) {
  const named = decorThickness(partBoardName(part, project));
  if (named) return named;
  return baseCategory(part.category) === "Plecy" ? HDF_THICKNESS : projectBoardThickness(project);
}

// Opis: numer mebla + nazwa formatki (bez pełnej nazwy mebla, którą numer zastępuje).
export function cechDescription(row) {
  const code = String(row.furnitureCode || "").trim();
  const label = String(row.furnitureLabel || "").trim();
  let name = String(row.name || "");
  if (code && label) name = name.split(label).join(" ").replace(/\s*[—–-]\s*(?=\(|$)/g, " ").replace(/\(\s*\)/g, "");
  name = name.replace(/\s+/g, " ").trim();
  return code && !name.includes(code) ? `${code} ${name}` : name;
}

// Liczba okleinowanych krawędzi: edges = [dłuższa 1, dłuższa 2, krótsza 1, krótsza 2].
export function cechEdgeCounts(length, width, edges, banding = true) {
  if (!banding) return { height: 0, width: 0 };
  const [l1, l2, w1, w2] = edges || [];
  const long = !!l1 + !!l2, short = !!w1 + !!w2;
  return length >= width ? { height: long, width: short } : { height: short, width: long };
}

// rows: jak do buildFc2Csv. Zwraca pliki: [{ thickness, index, count, rows: [{ height, width, qty,
// edgeHeight, edgeWidth, material, description }] }] - grubości od największej, w pliku wg materiału.
export function buildCechOrders(rows, project, { banding = true } = {}) {
  const groups = new Map();
  rows.forEach((r) => {
    const height = Math.round(parseFloat(r.length) * 10) / 10;
    const width = Math.round(parseFloat(r.width) * 10) / 10;
    const qty = parseInt(r.qty, 10);
    if (!(height > 0 && width > 0 && qty > 0)) return;
    const thickness = cechThickness(r, project);
    const edge = cechEdgeCounts(height, width, r.edges, banding);
    if (!groups.has(thickness)) groups.set(thickness, []);
    groups.get(thickness).push({
      height, width, qty, edgeHeight: edge.height, edgeWidth: edge.width,
      material: cechMaterialCode(r, project), description: cechDescription(r),
    });
  });
  return [...groups.keys()].sort((a, b) => b - a).flatMap((thickness) => {
    const list = groups.get(thickness).sort((a, b) => a.material.localeCompare(b.material, "pl"));
    const count = Math.ceil(list.length / CECH_MAX_ROWS);
    return Array.from({ length: count }, (_, i) => ({
      thickness, index: i + 1, count, rows: list.slice(i * CECH_MAX_ROWS, (i + 1) * CECH_MAX_ROWS),
    }));
  });
}
