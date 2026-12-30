// Generuje src/core/data/sasBoardDecors.js (dekory spoza pozostałych list i grubości płyt) z cennik-mobilny/data.json.
// Do repozytorium trafiają WYŁĄCZNIE nazwy i grubości - żadnych cen ani indeksów (repo publiczne).
// Uruchom z katalogu głównego: node scripts/dekory/buduj.mjs
import fs from "node:fs";
import process from "node:process";
import { EGGER_SAS_DECORS } from "../../src/core/data/eggerSasDecors.js";
import { SWISS_KRONO_DECORS } from "../../src/core/data/swissKronoDecors.js";
import { KRONOSPAN_DECORS } from "../../src/core/data/kronospanDecors.js";
import { decorKey } from "../../src/core/decorThicknessKey.js";

const rows = JSON.parse(fs.readFileSync("cennik-mobilny/data.json", "utf8")).rows;
const skip = /II GAT|GATUNEK|BACKSPLASH|LAMINAT |BLAT|STOP FIRE|STOP FORE|DF\/|FLAMMEX|TRUDNOPAL|WILGOCI/i;
const boardTh = (v) => { const n = parseFloat(String(v).replace(",", ".")); return n >= 6 && n <= 40 ? n : null; };
const thickness = {};
const add = (label, th) => { if (th) (thickness[label] ??= new Set()).add(th); };

const extra = new Map();
const kronospan = new Set(KRONOSPAN_DECORS.map((d) => `${d.code} ${d.surface}`));
const eggerByCode = new Map();
for (const d of EGGER_SAS_DECORS) {
  const m = d.name.match(/^([WUHF]\d{3,4}) (ST\d+|SM) /);
  if (m && !/FLAMMEX|WILGOCI/i.test(d.name)) eggerByCode.set(`${m[1]} ${m[2]}`, decorKey(`Egger ${d.name}`));
}

// SAS: „Płyta meblowa WOODECO PU1506 SO 18mm Kaszmirowy Beż Soft V30”
const sasRe = /^Płyta meblowa (?:Mirror Gloss )?(WOODECO|CLEAF|KRONOSPAN) ([A-Z]{0,2}\d{2,5})(?: ([A-Z]{2}))? (\d+(?:[.,]\d+)?)mm(?: \([^)]*\))? (.*?)(?: V\d+)?$/;
const names = { WOODECO: "Woodeco", CLEAF: "CLEAF", KRONOSPAN: "Kronospan" };
for (const r of rows) {
  if (r[0] !== "SAS" || r[2] !== "P" || skip.test(r[4])) continue;
  const m = r[4].trim().match(sasRe);
  if (!m) continue;
  const producer = names[m[1]], code = [m[2], m[3]].filter(Boolean).join(" "), name = m[5].trim();
  if (producer === "Kronospan" && kronospan.has(code)) {
    const d = KRONOSPAN_DECORS.find((x) => `${x.code} ${x.surface}` === code);
    add(`Kronospan ${code} ${d.name}`, boardTh(m[4]));
    continue;
  }
  const label = `${producer} ${code} ${name}`;
  extra.set(label, { producer, code, name });
  add(label, boardTh(m[4]));
}

// Heban: grubości Swiss Krono i Egger
for (const r of rows) {
  if (r[0] !== "HEBAN" || r[2] !== "P" || !/płyty laminowane|egger/i.test(r[1])) continue;
  const text = `${r[3]} ${r[4]}`.toUpperCase();
  if (skip.test(text)) continue;
  const th = boardTh((text.match(/GR\.?\s*(\d+(?:[.,]\d+)?)/) || text.match(/^(\d{1,2})\./) || [])[1]);
  if (!th) continue;
  const egger = /(^|[^A-Z])(EG|EGG|EGGER)\b/.test(text) && text.match(/\b([WUHF]\d{3,4})\s*(ST\s?\d+|SM)\b/);
  if (egger) {
    const key = eggerByCode.get(`${egger[1]} ${egger[2].replace(/\s/g, "")}`);
    if (key) add(key, th);
    continue;
  }
  const sk = text.match(/\b([DUK])?(\d{3,5})\/([A-Z]{2})\b/);
  if (!sk) continue;
  const d = SWISS_KRONO_DECORS.find((x) => x.surface === sk[3] && (sk[1] ? x.code === sk[1] + sk[2] : x.code.slice(1) === sk[2]));
  if (d) add(`Swiss Krono ${d.code} ${d.surface} ${d.name}`, th);
}

const list = [...extra.values()].sort((a, b) => a.producer.localeCompare(b.producer) || a.code.localeCompare(b.code));
const ths = Object.keys(thickness).sort().map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify([...thickness[k]].sort((a, b) => a - b))},`);
fs.writeFileSync("src/core/data/sasBoardDecors.js", `// src/core/data/sasBoardDecors.js
//
// Wygenerowane przez scripts/dekory/buduj.mjs z cenników SAS i Heban - same nazwy i grubości, bez cen.
// SAS_BOARD_DECORS: płyty Woodeco, CLEAF i Kronospan spoza kronospanDecors.js.
// BOARD_THICKNESSES: grubości dostępne w hurtowniach dla dekoru (klucz = nazwa bez grubości).
export const SAS_BOARD_DECORS = Object.freeze([
${list.map((d) => `  ${JSON.stringify(d)},`).join("\n")}
]);

export const BOARD_THICKNESSES = Object.freeze({
${ths.join("\n")}
});
`);
const by = {};
for (const d of list) by[d.producer] = (by[d.producer] || 0) + 1;
process.stdout.write(`${JSON.stringify(by)} `);
process.stdout.write( `dekorów z grubościami: ${ths.length}\n`);
