// src/ui/decorThicknessPrompt.js
//
// Pola wyboru płyty (input z <datalist> i pole zamiany w legendzie 3D): po wybraniu dekoru bez grubości dopisuje ją do nazwy - sama, gdy
// jest jedna, a przy kilku pyta. Jeden nasłuch na całą aplikację, w fazie przechwytywania, więc własna
// obsługa pola dostaje już pełną nazwę. Wybór grubości: core/decorChoice.js.
import { state } from "../core/state.js";
import { decorChoices } from "../core/decorChoice.js";
import { openModal } from "../utils/modal.js";
import { escapeHtml } from "../utils/dom.js";

// pole, dla którego pytanie już stoi na ekranie (kolejne „change” z tego pola jest pomijane)
let asking = null;

function apply(input, value) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function askThickness(input, name, choices) {
  const previous = input.defaultValue;
  let picked = false;
  asking = input;
  const body = document.createElement("div");
  body.innerHTML = `<div class="hub-sub mb-8">${escapeHtml(name)}</div>
    <div class="hub-actions" style="flex-wrap: wrap;">${choices.map((c, i) => `<button type="button" class="btn" data-i="${i}">${c.thickness} mm</button>`).join("")}</div>`;
  const { close } = openModal({
    title: "Jaka grubość płyty?",
    width: 420,
    body,
    onClose: () => {
      asking = null;
      if (picked) return;
      // rezygnacja: wraca poprzednia nazwa, bez zmiany w szafkach
      input.value = previous;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    },
  });
  body.querySelectorAll("button[data-i]").forEach((btn) => btn.addEventListener("click", () => {
    picked = true;
    close();
    apply(input, choices[Number(btn.dataset.i)].label);
  }));
}

export function initDecorThicknessPrompt() {
  document.addEventListener("change", (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || !input.matches("[list], .decor-legend-replace-input")) return;
    if (asking === input) { e.stopImmediatePropagation(); return; }
    const name = input.value.trim();
    const choices = decorChoices(name, state.project);
    if (!choices) return;
    if (choices.length === 1) {
      input.value = choices[0].label;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return; // to samo zdarzenie idzie dalej z pełną nazwą
    }
    e.stopImmediatePropagation();
    askThickness(input, name, choices);
  }, true);
}
