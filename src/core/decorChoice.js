// src/core/decorChoice.js
//
// Wybór grubości dekoru. Na listach dekor stoi raz, bez grubości (core/decorThicknessKey.js), a po wybraniu
// dostaje pełną nazwę z grubością („… 18mm …”), z której liczą się szafki, formatki i ceny. Czyste.
import { BUILTIN_DECORS, decorLabel } from "./materialCatalog.js";
import { decorKey } from "./decorThicknessKey.js";
import { decorThickness } from "./boardThickness.js";
import { BOARD_THICKNESSES } from "./data/sasBoardDecors.js";

// grubości Swiss Krono / Kronospan spoza cenników hurtowni
const DEFAULT_THICKNESSES = [16, 18];

const TABLE = new Map(Object.entries(BOARD_THICKNESSES).map(([k, v]) => [k.toLowerCase(), v]));

// Nazwa z grubością, gdy w katalogu jest tylko postać bez niej: „Swiss Krono D3025 OW 16mm Dąb Sonoma”.
function withThickness(entry, th) {
  const head = [entry.producer, entry.code].filter(Boolean).join(" ");
  return [head, `${th}mm`, entry.name].filter(Boolean).join(" ");
}

// Możliwe grubości wybranego dekoru: [{ thickness, label }] rosnąco. null, gdy nazwa ma już grubość
// albo to nie dekor z katalogu (wpis własny zostaje, jak wpisany).
export function decorChoices(value, project) {
  const text = String(value || "").trim();
  if (!text || decorThickness(text)) return null;
  const low = text.toLowerCase();
  const own = Array.isArray(project && project.materialCatalog) ? project.materialCatalog : [];
  const entries = [...BUILTIN_DECORS, ...own].filter((d) => decorKey(decorLabel(d)).toLowerCase() === low);
  if (!entries.length) return null;

  const found = new Map();
  for (const d of entries) {
    const label = decorLabel(d);
    const th = decorThickness(label);
    if (th && !found.has(th)) found.set(th, label);
  }
  const bare = entries.find((d) => !decorThickness(decorLabel(d)));
  const listed = TABLE.get(low) || [];
  const extra = listed.length || found.size ? listed
    : bare && /^(Swiss Krono|Kronospan)$/.test(bare.producer) ? DEFAULT_THICKNESSES : [];
  const sample = [...found.values()][0];
  for (const th of extra) {
    if (found.has(th)) continue;
    if (bare) found.set(th, withThickness(bare, th));
    // płyta z grubością w nazwie (Egger): ta sama nazwa z inną liczbą
    else if (sample) found.set(th, sample.replace(/\s*\(\s*[\d.,]+\s*mm\s*\)/i, "").replace(/\d{1,2}(?:[.,]\d)?\s*mm/i, `${th}mm`));
  }
  return found.size ? [...found].sort((a, b) => a[0] - b[0]).map(([thickness, label]) => ({ thickness, label })) : null;
}
