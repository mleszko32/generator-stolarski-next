// src/ui/cechOrderModal.js
//
// Okno „Zamówienie CECH (PDF)” z Menedżera formatek: nagłówek formularza i wybór oklejania.
// Dane firmy zostają w przeglądarce (localStorage), obrzeże i oklejanie w projekcie (project.cechOrder).
// Biblioteka PDF i czcionka ładują się dopiero przy zapisie.
import { openModal, showAlert } from "../utils/modal.js";
import { escapeHtml, downloadFile } from "../utils/dom.js";
import { state } from "../core/state.js";
import { scheduleCheckpoint } from "../core/history.js";
import { buildCechOrders } from "../engine/cechOrder.js";
import { fileSlug } from "../engine/fc2Export.js";
import fontUrl from "dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url";

const CONTACT_KEY = "gsn-cech-contact";

function loadContact() {
  try { return JSON.parse(localStorage.getItem(CONTACT_KEY)) || {}; } catch (e) { return {}; }
}

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.arrayBuffer();
}

// rows = wiersze z Menedżera formatek (te same co do FC2 / SAS)
export function openCechOrder(rows) {
  const contact = loadContact();
  const saved = state.project.cechOrder || {};
  const field = (id, label, value) => `<label class="field"><span>${label}</span><input type="text" class="input" id="cech-${id}" value="${escapeHtml(value || "")}"></label>`;
  const dlg = openModal({
    title: "Zamówienie CECH (PDF)",
    subtitle: "Formularz hurtowni wypełniony formatkami z tabeli. Plik załączasz na cech.org albo w mailu.",
    width: 560,
    body: `${field("company", "Firma / imię i nazwisko", contact.company)}
      ${field("phone", "Telefon", contact.phone)}
      ${field("email", "E-mail", contact.email)}
      ${field("orderNo", "Nr zlecenia", state.project.name)}
      ${field("date", "Data zamówienia", new Date().toLocaleDateString("pl-PL"))}
      <label class="field"><span>Oklejanie</span><select class="input" id="cech-banding">
        <option value="yes">Wg ustawień formatek</option>
        <option value="no" ${saved.banding === false ? "selected" : ""}>Bez oklejania</option>
      </select></label>
      ${field("edge", "Obrzeże / grubość (np. ABS 1 mm)", saved.edge)}`,
    footer: [
      { label: "Anuluj" },
      { label: "Zapisz PDF", kind: "primary", icon: "file-export", onClick: (close) => save(close) },
    ],
  });

  async function save(close) {
    const value = (id) => dlg.modal.querySelector(`#cech-${id}`).value.trim();
    const banding = value("banding") === "yes";
    const edge = value("edge");
    try { localStorage.setItem(CONTACT_KEY, JSON.stringify({ company: value("company"), phone: value("phone"), email: value("email") })); } catch (e) { /* brak miejsca - nie zapamiętujemy */ }
    state.project.cechOrder = { banding, edge };
    scheduleCheckpoint();

    const orders = buildCechOrders(rows, state.project, { banding });
    if (!orders.length) { showAlert("Brak formatek do zamówienia."); return; }
    const header = {
      company: value("company"), phone: value("phone"), email: value("email"), orderNo: value("orderNo"),
      date: value("date"), edge: banding ? edge : "bez oklejania",
    };
    try {
      const { fillCechPdf } = await import("../engine/cechPdf.js");
      const [template, font] = await Promise.all([fetchBytes(`${import.meta.env.BASE_URL}cech-formularz.pdf`), fetchBytes(fontUrl)]);
      const name = fileSlug(state.project.name) || "projekt";
      for (const order of orders) {
        const part = order.count > 1 ? `_${order.index}z${order.count}` : "";
        const bytes = await fillCechPdf(template, font, order, header);
        downloadFile(`CECH_${name}_${order.thickness}mm${part}.pdf`, bytes, "application/pdf");
      }
      close();
      showAlert(`Zapisano plików: ${orders.length} (osobno dla każdej grubości płyty). Przejrzyj je przed wysłaniem.`);
    } catch (e) {
      showAlert(`Nie udało się zapisać PDF: ${escapeHtml(e.message)}`);
    }
  }
}
