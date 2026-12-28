// src/core/catalogSearch.js
//
// Podpowiedzi w polach „Szukaj w bazie SAS / Heban” (Kosztorys, ui/catalogSuggest.js). Czyste funkcje.
// Wiersz katalogu obu hurtowni zaczyna się od [kod, nazwa, jedn., cena, ...].

import { normText } from "./priceSearch.js";

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Słowo z zapytania -> wyrażenie do porównania z tekstem po normText.
function termRegex(term) {
  // Grubość i inne krótkie liczby („16”, „16mm”, „gr.16”): całe liczby, nie fragment „160” ani „16,4”.
  const num = term.match(/^(?:gr\.?)?(\d{1,2}(?:[.,]\d)?)(?:mm)?$/);
  if (num) return new RegExp(`(?<!\\d|\\d[.,])${num[1].replace(/[.,]/, "[.,]")}(?!\\d|[.,]\\d)`);
  // Polskie końcówki: „biała” = „biały” = „białe” (i „biel”), „czarna” = „czarny”.
  const stem = /^[a-z]{3,}[aey]$/.test(term) ? term.slice(0, -1) : term;
  if (stem === "bial" || stem === "biel") return /bial|biel/;
  return new RegExp(escapeRe(stem));
}

const haystacks = new WeakMap();
function haystack(row) {
  let h = haystacks.get(row);
  if (h === undefined) haystacks.set(row, (h = normText(`${row[0]} ${row[1]}`)));
  return h;
}

// II gatunek na koniec, pozycje bez ceny przed nim, reszta od najtańszej.
const penalty = (row) => (/\bii gat/.test(haystack(row)) ? 2 : row[3] > 0 ? 0 : 1);

// Wszystkie słowa (w dowolnej kolejności) muszą wystąpić w kodzie albo nazwie.
export function searchCatalog(rows, query, limit = 50) {
  const res = normText(query).split(/\s+/).filter(Boolean).map(termRegex);
  if (!res.length) return { rows: [], total: 0 };
  const found = rows.filter((row) => res.every((re) => re.test(haystack(row))));
  found.sort((a, b) => penalty(a) - penalty(b) || a[3] - b[3]);
  return { rows: found.slice(0, limit), total: found.length };
}
