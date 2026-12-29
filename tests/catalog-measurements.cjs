// Run with Node 22.18+ from the project root.
const assert = require("node:assert/strict");
const { catalogMeasurementRows } = require("../src/lib/catalog-measurements.ts");

const sample = {
  garment: "top", columns: ["Длина", "Рукав", "Плечи", "Грудь"],
  columnKeys: ["lengthCm", "other", "shouldersCm", "chestWidthCm"],
  rows: [{ size: "L", values: [72, 62, 49, 56] }, { size: "M", values: [70, 61, 47, 54] }],
};
const sizes = ["M", "L"];
const rows = catalogMeasurementRows(sample, sizes);
assert.deepEqual(rows.map(row => row.tag), sizes);
assert.deepEqual(rows[0].measures, { shoulders: [47, 47], chest: [54, 54], length: [70, 70], sleeve: [61, 61] });
assert.deepEqual(catalogMeasurementRows(sample, ["S", "M"]), []);
for (const bad of [null, {}, { ...sample, colorGrids: {} }, { ...sample, garment: "jeans" },
  { ...sample, rows: [sample.rows[0], sample.rows[0]] },
  { ...sample, rows: [{ size: "L", values: [72, 62, 49, 0] }, sample.rows[1]] },
  { ...sample, columnKeys: ["lengthCm", "other", "chestWidthCm", "chestWidthCm"] },
]) assert.deepEqual(catalogMeasurementRows(bad, sizes), []);
// Range endpoints belong to the same size, even if the input rows are reordered.
const ranged = { ...sample, rows: [
  { size: "L", values: [[71, 73], 62, 49, 56] },
  { size: "M", values: [70, 61, 47, [53, 55]] },
] };
const parsed = catalogMeasurementRows(ranged, sizes);
assert.deepEqual(parsed[0].measures.chest, [53, 55]);
assert.deepEqual(parsed[1].measures.length, [71, 73]);
assert.deepEqual(parsed[1].measures.sleeve, [62, 62]);
for (const invalid of [[], [70], [70, 71, 72], [70, 69], [0, 68], [70, 401],
  ["70", 72], [null, 72], [70, NaN], [70, Infinity], "70–72"]) {
  const bad = { size: "L", values: [invalid, 62, 49, 56] };
  assert.deepEqual(catalogMeasurementRows({ ...sample, rows: [bad, sample.rows[1]] }, sizes), []);
}
// Dispatch sizes can differ from the chart shown to the customer.
const trousers = {
  garment: "trousers", columns: ["Выход", "Полупояс", "Длина"],
  columnKeys: ["hemWidthCm", "halfWaistCm", "lengthCm"],
  rows: [{ size: "L", values: [29, 41, 104] }, { size: "M", values: [30, 39, 102] }],
};
const pantsRows = catalogMeasurementRows(trousers, sizes);
assert.deepEqual(pantsRows.map(row => row.tag), sizes);
assert.deepEqual(pantsRows[0].measures, { halfWaist: [39, 39], length: [102, 102], hemWidth: [30, 30] });
assert.deepEqual(pantsRows[1].measures, { halfWaist: [41, 41], length: [104, 104], hemWidth: [29, 29] });
assert.deepEqual(catalogMeasurementRows({ ...trousers, garment: "top" }, sizes), []);
assert.deepEqual(catalogMeasurementRows({ ...sample, garment: "trousers" }, sizes), []);
for (const keys of [["other", "other", "lengthCm"], ["hemWidthCm", "halfWaistCm", "other"],
  ["halfWaistCm", "halfWaistCm", "lengthCm"]]) {
  assert.deepEqual(catalogMeasurementRows({ ...trousers, columnKeys: keys }, sizes), []);
}
console.log("Catalog measurements OK");
