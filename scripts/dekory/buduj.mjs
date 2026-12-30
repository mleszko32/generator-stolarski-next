// Generuje src/core/data/sasBoardDecors.js (dekory spoza pozostałych list i grubości płyt) z cennik-mobilny/data.json.
// Do repozytorium trafiają WYŁĄCZNIE nazwy i grubości - żadnych cen ani indeksów (repo publiczne).
// Uruchom z katalogu głównego: node scripts/dekory/buduj.mjs
import fs from "node:fs";
import process from "node:process";
import { EGGER_SAS_DECORS } from "../../src/core/data/eggerSasDecors.js";
import { SWISS_KRONO_DECORS } from "../../src/core/data/swissKronoDecors.js";
import { KRONOSPAN_DECORS } from "../../src/core/data/kronospanDecors.js";
import { decorKey, nameThickness } from "../../src/core/decorThicknessKey.js";
import { FINSA_SAS_DECORS } from "../../src/core/data/finsaSasDecors.js";

const HDF_NAMES = [...fs.readFileSync("src/core/materialCatalog.js", "utf8").matchAll(/^ {2}"(HDF [^"]+)",/gm)].map((m) => m[1]);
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

// --- Pozostałe płyty (MDF, akryl, szkło akrylowe REHAU, fornir, sklejki, surowe, CDF) jako pełne nazwy z grubością ---
const known = new Set([
  ...EGGER_SAS_DECORS.map((d) => `Egger ${d.name}`), ...FINSA_SAS_DECORS.map((d) => `Finsa ${d.name}`), ...HDF_NAMES,
].map((n) => decorKey(n).toLowerCase()));
const other = new Map();
const addOther = (name) => {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!known.has(decorKey(clean).toLowerCase()) && nameThickness(clean)) other.set(clean.toLowerCase(), clean);
};
const BRANDS = { EGGER: "Egger", KRONOSPAN: "Kronospan", WOODECO: "Woodeco", FINSA: "Finsa" };
const tidy = (s) => s
  .replace(/ - .*$/, "").replace(/\d{3,4}\s?x\s?\d{3,4}/gi, " ").replace(/\d{3}-\d{3}kg\/m3/gi, " ")
  .replace(/-?(TSCA|E1E05|E1|JP F0,3 \(F\*{4}\)\/GB ENF MR)(?=[\s-]|$)/g, " ").replace(/-?\bv\d{2,3}\b/gi, " ")
  .replace(/\b(EGGER|KRONOSPAN|WOODECO|FINSA)\b/g, (b) => BRANDS[b]).replace(/\s+/g, " ").trim();

for (const r of rows) {
  if (r[0] !== "SAS" || r[2] !== "P" || /Blat|Obrze/i.test(r[1]) || /II GAT|GATUNEK|PRÓBK|WZORNIK/i.test(r[4]) || /^Laminat/i.test(r[4])) continue;
  const n = r[4].trim();
  if (sasRe.test(n) || /^Płyta meblowa (EGGER|CLEAF)/.test(n) || (/FINSA/.test(n) && !/surow|TRUDNOPAL|WILGOCI/i.test(n))) continue;
  addOther(tidy(n.replace(/^Płyta (meblowa|MDF|HDF|OSB\d?|akrylowa|fornirowana)\b/, (all, type) =>
    ({ meblowa: "", akrylowa: "Akryl", fornirowana: "Fornirowana" })[type] ?? all.slice(6))));
}

// Heban: MDF / CDF / HDF Black Wood z dekorami Swiss Krono oraz płyty fornirowane (gatunek + podłoże + grubość)
const skName = (code, surface) => (SWISS_KRONO_DECORS.find((d) => d.code === code && d.surface === surface)
  || SWISS_KRONO_DECORS.find((d) => d.code === code) || { name: "" }).name;
const WOODS = ["Dąb", "Jesion", "Buk", "Orzech", "Sosna", "Brzoza", "Klon", "Olcha", "Czereśnia", "Mahoń", "Teak", "Palisander", "Jabłoń", "Grusza", "Wenge", "Bubinga", "Modrzew", "Heban"];
for (const r of rows) {
  if (r[0] !== "HEBAN" || r[2] !== "P") continue;
  const t = r[4].toUpperCase();
  if (/II GAT|GATUNEK|LIŚĆ|ODPAD|TABLICA/.test(t)) continue;
  const th = (t.match(/GR\.?\s*(\d+(?:[.,]\d+)?)/) || [])[1];
  if (!th) continue;
  const code = t.match(/\b(?:OD\/?)?([DUK]\d{3,5})\s?\/?\s?(PE|SM|BS|SE|OW|VL|EM)\b/);
  const type = /SWISSCDF|\bCDF\b/.test(t) ? "CDF" : /BLACK WOOD/.test(t) && /HDF/.test(t) ? "HDF Black Wood"
    : /VELVET/.test(t) ? "MDF Be.Velvet" : /MDF/.test(t) && /LAM/.test(t) ? "MDF" : "";
  if (/FORN|OKLEIN/.test(t)) {
    const wood = WOODS.find((w) => new RegExp(`(^|[^A-ZĄĆĘŁŃÓŚŹŻ])${w.toUpperCase()}`).test(t));
    const base = /MDF/.test(t) ? "MDF" : /STOLARSK/.test(t) ? "stolarska" : /WIÓR/.test(t) ? "wiórowa" : "";
    if (wood && base) addOther(`Fornirowana ${wood}, płyta ${base} ${th}mm`);
    continue;
  }
  if (!type || (!code && type !== "CDF")) continue;
  const extra = [/JEDNOS|1 X/.test(t) && "jednostronna", /HLS|WILGOC/.test(t) && "wilgocioodporna", /STOP|FIRE/.test(t) && "trudnopalna"].filter(Boolean).join(" ");
  const maker = type === "MDF Be.Velvet" ? "" : "Swiss Krono";
  const dec = code ? [code[1], code[2], skName(code[1], code[2])].join(" ") : "surowa";
  addOther([maker, type, dec, extra, `${th}mm`].filter(Boolean).join(" "));
}

const others = [...other.values()].sort((a, b) => a.localeCompare(b, "pl"));
fs.writeFileSync("src/core/data/otherBoards.js", `// src/core/data/otherBoards.js
//
// Wygenerowane przez scripts/dekory/buduj.mjs z cenników SAS i Heban - same nazwy z grubością, bez cen.
// MDF, płyty akrylowe i REHAU Crystal / Tone, fornirowane, sklejki, płyty surowe, kompaktowe, CDF, HDF Black Wood.
export const OTHER_BOARDS = Object.freeze([
${others.map((n) => `  ${JSON.stringify(n)},`).join("\n")}
]);
`);
process.stdout.write(`pozostałe płyty: ${others.length}\n`);
