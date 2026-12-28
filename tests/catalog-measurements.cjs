// Run with Node 22.18+ from the project root.
const assert = require("node:assert/strict");
const { catalogTopRows } = require("../src/lib/catalog-measurements.ts");

const sample = {
  garment: "top", columns: ["Длина", "Рукав", "Плечи", "Грудь"],
  columnKeys: ["lengthCm", "other", "shouldersCm", "chestWidthCm"],
  rows: [{ size: "L", values: [72, 62, 49, 56] }, { size: "M", values: [70, 61, 47, 54] }],
};
const sizes = ["M", "L"];
const rows = catalogTopRows(sample, sizes);
assert.deepEqual(rows.map(row => row.tag), sizes);
assert.deepEqual(rows[0].measures, { shoulders: [47, 47], chest: [54, 54], length: [70, 70], sleeve: [61, 61] });
assert.deepEqual(catalogTopRows(sample, ["S", "M"]), []);
for (const bad of [null, {}, { ...sample, colorGrids: {} }, { ...sample, garment: "jeans" },
  { ...sample, rows: [sample.rows[0], sample.rows[0]] },
  { ...sample, rows: [{ size: "L", values: [72, 62, 49, 0] }, sample.rows[1]] },
  { ...sample, columnKeys: ["lengthCm", "other", "chestWidthCm", "chestWidthCm"] },
]) assert.deepEqual(catalogTopRows(bad, sizes), []);
console.log("Catalog measurements OK");
