// src/engine/cechPdf.js
//
// Wpisuje zamówienie (engine/cechOrder.js) w oryginalny formularz CECH (public/cech-formularz.pdf,
// A4 poziomo, 7 stron, czarne znaczniki do skanu - dlatego nie rysujemy go od nowa). Współrzędne
// w punktach PDF odczytane z formularza. Puste strony są usuwane.
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const ROWS_PER_PAGE = 16;
// kolumny: [lewa krawędź, prawa krawędź]
const COL = { height: [53.9, 138.9], width: [138.9, 223.9], qty: [223.9, 292], material: [445, 515.9], desc: [515.9, 629.3] };
const BOX_X = { edgeHeight: [304.7, 341.6], edgeWidth: [381.3, 418.1] };
const BOX = 14.2;
// pierwsza strona ma nagłówek, więc tabela zaczyna się niżej i ma niższe wiersze
const table = (page) => (page === 0 ? { top: 462, h: 25.5 } : { top: 507.4, h: 28.35 });
// pola nagłówka: [x, y linii, szerokość]
const HEAD = {
  orderNo: [694.5, 556.7, 85], company: [28.3, 510.2, 204], phone: [243.8, 510.2, 96], email: [351.5, 510.2, 161],
  date: [524.4, 510.2, 82], thickness: [618, 510.2, 70], edge: [700.2, 510.2, 113],
};
const INK = rgb(0, 0, 0);

// Mniejsza czcionka, gdy się nie mieści; na końcu obcięcie.
function fit(font, text, maxWidth, size, min = 6) {
  let t = String(text ?? "");
  let s = size;
  while (s > min && font.widthOfTextAtSize(t, s) > maxWidth) s -= 0.5;
  while (t && font.widthOfTextAtSize(t, s) > maxWidth) t = t.slice(0, -1);
  return { text: t, size: s };
}

export async function fillCechPdf(templateBytes, fontBytes, order, header = {}) {
  const doc = await PDFDocument.load(templateBytes);
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: true });
  const used = Math.max(1, Math.ceil(order.rows.length / ROWS_PER_PAGE));
  while (doc.getPageCount() > used) doc.removePage(doc.getPageCount() - 1);
  const pages = doc.getPages();

  const draw = (page, value, x, y, maxWidth, size, center = false) => {
    const f = fit(font, value, maxWidth, size);
    const dx = center ? (maxWidth - font.widthOfTextAtSize(f.text, f.size)) / 2 : 0;
    page.drawText(f.text, { x: x + dx, y, size: f.size, font, color: INK });
  };

  const head = { ...header, thickness: String(order.thickness).replace(".", ",") };
  for (const [key, [x, y, w]] of Object.entries(HEAD)) {
    if (head[key]) draw(pages[0], head[key], x + 2, y + 4, w - 4, 10);
  }

  order.rows.forEach((row, i) => {
    const p = Math.floor(i / ROWS_PER_PAGE), n = i % ROWS_PER_PAGE;
    const page = pages[p];
    const { top, h } = table(p);
    const mid = top - h * (n + 0.5);
    const cell = (col, value, size, center) => draw(page, value, COL[col][0] + 3, mid - size / 3, COL[col][1] - COL[col][0] - 6, size, center);
    cell("height", String(row.height).replace(".", ","), 11, true);
    cell("width", String(row.width).replace(".", ","), 11, true);
    cell("qty", String(row.qty), 11, true);
    // „Materiał wpisz przy pierwszej pozycji na każdej kartce i przy każdej zmianie”
    if (n === 0 || order.rows[i - 1].material !== row.material) cell("material", row.material, 9, true);
    cell("desc", row.description, 8, false);
    for (const key of ["edgeHeight", "edgeWidth"]) {
      const count = row[key];
      if (!count) continue;
      const x = BOX_X[key][count - 1], y = mid - BOX / 2;
      page.drawLine({ start: { x: x + 3, y: y + 3 }, end: { x: x + BOX - 3, y: y + BOX - 3 }, thickness: 1.8, color: INK });
      page.drawLine({ start: { x: x + 3, y: y + BOX - 3 }, end: { x: x + BOX - 3, y: y + 3 }, thickness: 1.8, color: INK });
    }
  });
  return doc.save();
}
