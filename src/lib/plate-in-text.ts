// A plate number typed into the particulars belongs in the Plate number field: the sheet has its own column for it.
// Philippine plates are three letters and three or four digits (ABC 123, ABC 1234), or for motorcycles digits then
// letters (123 ABC, 1234 AB). Plates are written in capitals, so lower-case words ("for 2026") are not read as plates,
// and capital words that come before an amount or a date (PHP 500, VAT 120, DEC 2026) are left alone.
const NOT_PLATES = new Set([
  "PHP", "PCS", "PAX", "QTY", "VAT", "TIN", "NOS", "KGS", "LTR", "LTS", "BOX", "SET", "DAY", "HRS", "MIN", "KMS",
  "KG", "ML", "PC", "OZ", "GB", "MB", "AM", "PM", "HR", "KM",
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "SEPT", "OCT", "NOV", "DEC",
]);

const CAR = /\b([A-Z]{3})[\s-]?(\d{3,4})\b/g;
const MOTORCYCLE = /\b(\d{3,4})[\s-]?([A-Z]{2,3})\b/g;
// "plate no. abc 1234", "plate #ABC1234", "plate: 123 abc": after the word, a plate in any case
const SAID = /\bplate\s*(?:no\.?|number|num\.?|#)?\s*[:#-]?\s*([A-Za-z]{3}[\s-]?\d{3,4}|\d{3,4}[\s-]?[A-Za-z]{2,3})\b/i;

// The first plate number found in the text, as it was typed, or null.
export function plateInText(text: string): string | null {
  const said = SAID.exec(text);
  if (said) return said[0].trim();
  for (const match of text.matchAll(CAR)) {
    if (!NOT_PLATES.has(match[1])) return match[0];
  }
  for (const match of text.matchAll(MOTORCYCLE)) {
    if (!NOT_PLATES.has(match[2])) return match[0];
  }
  return null;
}

// The plate as it goes in the Plate number field (ABC 1234), without the word "plate".
export function cleanPlate(found: string): string {
  const bare = found.replace(SAID, "$1").replace(/[\s-]+/g, " ").trim().toUpperCase();
  const car = /^([A-Z]{3}) ?(\d{3,4})$/.exec(bare);
  if (car) return `${car[1]} ${car[2]}`;
  const moto = /^(\d{3,4}) ?([A-Z]{2,3})$/.exec(bare);
  return moto ? `${moto[1]} ${moto[2]}` : bare;
}

// The particulars with the plate taken out, and no stray separators left behind.
export function withoutPlate(text: string, found: string): string {
  return text
    .replace(found, " ")
    .replace(/\s*[-,/:]\s*(?=[-,/:]|$)/g, "")
    .replace(/^\s*[-,/:]\s*/, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
