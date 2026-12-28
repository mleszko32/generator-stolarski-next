// src/ui/catalogSuggest.js
//
// Lista podpowiedzi pod polem wyszukiwania w katalogu hurtowni (zamiast <datalist>, który szuka tylko jednego ciągu
// znaków). Szukanie: core/catalogSearch.js. Wybór wpisuje opis pozycji do pola i wysyła zwykłe zdarzenie „change”.

import { searchCatalog } from "../core/catalogSearch.js";
import { escapeHtml } from "../utils/dom.js";

// free = pole przyjmuje też własny tekst: pusta pokazuje całą listę, a Enter wybiera tylko pozycję wskazaną strzałkami.
export function attachCatalogSuggest(input, getRows, labelFn, { free = false } = {}) {
  let box = null, items = [], active = 0;
  input.setAttribute("autocomplete", "off");

  function close() {
    if (!box) return;
    box.remove();
    box = null;
    window.removeEventListener("scroll", onScroll, true);
  }
  // Przewinięcie okna pod spodem zamyka listę (przewijanie samej listy - nie).
  function onScroll(e) { if (e.target !== box) close(); }

  function highlight(i) {
    active = (i + items.length) % items.length;
    [...box.querySelectorAll(".suggest-item")].forEach((el, n) => el.classList.toggle("active", n === active));
    box.querySelector(".suggest-item.active")?.scrollIntoView({ block: "nearest" });
  }

  function choose(i) {
    input.value = labelFn(items[i]);
    close();
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function place() {
    const r = input.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 520), window.innerWidth - 16);
    const below = window.innerHeight - r.bottom - 12;
    const up = below < 200 && r.top > below;
    Object.assign(box.style, {
      width: `${width}px`,
      left: `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`,
      top: up ? "" : `${r.bottom + 2}px`,
      bottom: up ? `${window.innerHeight - r.top + 2}px` : "",
      maxHeight: `${Math.min(320, up ? r.top - 12 : below)}px`,
    });
  }

  async function update() {
    const query = input.value;
    const rows = await getRows();
    // w czasie ładowania katalogu tekst mógł się zmienić albo pole stracić fokus
    if (query !== input.value || document.activeElement !== input) return;
    const all = free && !query.trim();
    const found = all ? { rows: rows.slice(0, 100), total: rows.length } : searchCatalog(rows, query);
    items = found.rows;
    if (!all && !query.trim()) { close(); return; }
    if (!box) {
      box = document.createElement("div");
      box.className = "suggest-box";
      box.addEventListener("mousedown", (e) => {
        e.preventDefault(); // fokus zostaje w polu
        const el = e.target.closest(".suggest-item");
        if (el) choose(+el.dataset.i);
      });
      document.body.appendChild(box);
      window.addEventListener("scroll", onScroll, true);
    }
    box.innerHTML = items.length
      ? items.map((row, i) => `<div class="suggest-item" data-i="${i}">${escapeHtml(labelFn(row))}</div>`).join("")
        + (found.total > items.length ? `<div class="suggest-note">Pokazano ${items.length} z ${found.total} - dopisz słowo, żeby zawęzić.</div>` : "")
      : `<div class="suggest-note">${rows.length ? "Brak pozycji w katalogu." : "Katalog niedostępny (zaloguj się albo wgraj plik)."}</div>`;
    place();
    box.scrollTop = 0;
    active = -1;
    if (items.length && !free) highlight(0);
  }

  input.addEventListener("focus", () => { input.select(); if (free) update(); else getRows(); });
  input.addEventListener("input", update);
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (e) => {
    if (!box) return;
    if (e.key === "Escape") close();
    else if (!items.length) return;
    else if (e.key === "ArrowDown") highlight(active + 1);
    else if (e.key === "ArrowUp") highlight(active < 0 ? -1 : active - 1);
    else if (e.key === "Enter" && active >= 0) choose(active);
    else return;
    e.preventDefault();
    e.stopPropagation(); // Esc zamyka listę, nie całe okno
  });
}
