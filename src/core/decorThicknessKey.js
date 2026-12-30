// src/core/decorThicknessKey.js
//
// Nazwa dekoru bez grubości („Egger U702 ST9 18mm (18.6mm) Kaszmir” -> „Egger U702 ST9 Kaszmir”) - pod taką
// nazwą dekor stoi na listach wyboru; o grubość aplikacja pyta po wyborze (core/decorChoice.js). Czyste.
export function decorKey(label) {
  return String(label || "")
    .replace(/\s*\(\s*\d{1,2}(?:[.,]\d)?\s*mm\s*\)/gi, "")
    .replace(/(^|\s)\d{1,2}(?:[.,]\d)?\s*mm(?=\s|$)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
