import type { MeasureRow } from "./detailed-size-types";

// Labels in size_profile are dispatch labels. Customer size artwork is independent.
export function catalogMeasurementRows(profile: unknown, sizes: string[]): MeasureRow[] {
  if (!profile || typeof profile !== "object" || !Array.isArray(sizes) || !sizes.length || new Set(sizes).size !== sizes.length) return [];
  const { garment, columns, columnKeys, rows, colorGrids } = profile as Record<string, unknown>;
  if ((garment !== "top" && garment !== "trousers") || colorGrids || !Array.isArray(columns) || !Array.isArray(columnKeys)
      || !Array.isArray(rows) || rows.length !== sizes.length || columnKeys.length !== columns.length) return [];

  type Field = keyof MeasureRow["measures"];
  const trousers = garment === "trousers";
  const keys = new Map<string, Field>(trousers ? [
    ["halfWaistCm", "halfWaist"], ["lengthCm", "length"], ["hemWidthCm", "hemWidth"],
  ] : [
    ["chestWidthCm", "chest"], ["shouldersCm", "shoulders"], ["lengthCm", "length"],
  ]);
  const fields = new Map<Field, number>();
  for (const [index, key] of columnKeys.entries()) {
    if (typeof key !== "string" || typeof columns[index] !== "string") return [];
    const field = !trousers && key === "other" && /^(длина )?рукава?$/iu.test(columns[index]) ? "sleeve"
      : keys.get(key);
    if (!field) continue;
    if (fields.has(field)) return [];
    fields.set(field, index);
  }
  if (!fields.has(trousers ? "halfWaist" : "chest") || !fields.has("length")) return [];

  const bySize = new Map<string, MeasureRow>();
  for (const row of rows) {
    if (!row || typeof row.size !== "string" || !sizes.includes(row.size) || bySize.has(row.size)
        || !Array.isArray(row.values) || row.values.length !== columns.length) return [];
    const measures: MeasureRow["measures"] = {};
    for (const [key, index] of fields) {
      // A dispatch measurement can be a single value or an inclusive [min, max] in cm.
      const cm = row.values[index];
      const bounds = Array.isArray(cm) ? cm : [cm, cm];
      if (bounds.length !== 2) return [];
      const [min, max] = bounds;
      if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || min > max || max > 400) return [];
      measures[key] = [min, max];
    }
    bySize.set(row.size, { tag: row.size, measures, estimated: false });
  }
  return sizes.map(size => bySize.get(size)!);
}
