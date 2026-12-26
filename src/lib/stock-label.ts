import { normalizeSize } from "./sizes";

export const clothingSizes = ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"];

export function labelSizeNumber(size: string): number | null {
  const index = clothingSizes.indexOf(normalizeSize(size));
  return index < 0 ? null : index + 1;
}

// For staff-facing text only. Forms submit the original value and stickers use labelSizeNumber.
export function sizeWithNumber(size: string): string {
  const number = labelSizeNumber(size);
  return number === null ? size : `${size} (${number})`;
}

// Older catalog names can end with an availability note intended for staff.
export function labelProductName(name: string): string {
  return name.replace(/\s+(?:[-–—]\s*)?(?:остал(?:ись|ось|ся|ась)\s+от\s+.+|(?:[2-5]?XL|X{2,5}L|[SML])\s+нет(?:[\s,.!].*)?)$/iu, "").trim();
}

// Scarf labels carry the model and serial number, but no clothing size.
export function scarfLabelName(product: string): string | null {
  const name = product.replace(/\s+[-–—]\s*кончились$/iu, "").trim();
  const suffix = name.match(/^(.+?)\s+шарф$/iu);
  if (suffix) return "Шарф " + suffix[1].toLowerCase();
  return /^шарф(?:\s|$)/iu.test(name) ? name : null;
}
