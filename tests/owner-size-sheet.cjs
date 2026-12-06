const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText, filename);

const { recommendAllColors, reviewedSizeData } = require("../src/lib/detailed-sizes.ts");
const input = (height, weight, fit = "regular") => ({ height, weight, fit, lengthPreference: "standard" });
const asProduct = d => ({ id: d.id, name: d.name, sizes: d.sizes, examples: [], fittings: [] });
for (const def of reviewedSizeData.products) {
  const product = asProduct(def);
  const sizes = def.sizes.filter(tag => !def.unavailableSizes.includes(tag));
  for (let h = 160; h <= 190; h += 5) {
    for (let w = 50; w <= 90; w += 5) {
      const byFit = ["closer", "regular", "relaxed"].map(fit => recommendAllColors(product, input(h, w, fit)));
      for (const [i, regular] of byFit[1].entries()) {
        const index = sizes.indexOf(regular.size);
        const context = [def.key, regular.colorId, h, w].join(" ");
        assert.ok(index >= 0, context);
        assert.equal(regular.basis, "owner", context);
        assert.equal(byFit[0][i].size, sizes[Math.max(0, index - 1)], context);
        assert.equal(byFit[2][i].size, sizes[Math.min(sizes.length - 1, index + 1)], context);
      }
    }
  }
}

const old = asProduct(reviewedSizeData.products.find(d => d.key === "old-textured-longsleeve"));
const sizesAt = (h, w) => ["closer", "regular", "relaxed"].map(fit => recommendAllColors(old, input(h, w, fit))[0].size);
assert.deepEqual(sizesAt(184, 79), ["L", "XL", "2XL"]);
assert.deepEqual(sizesAt(185, 80), sizesAt(184, 79));
assert.deepEqual(sizesAt(182.5, 77.5), sizesAt(180, 75));
assert.deepEqual(sizesAt(182.51, 77.51), sizesAt(185, 80));
assert.equal(recommendAllColors(old, input(185, 85))[0].size, "2XL");
assert.equal(recommendAllColors(old, input(191, 80))[0].requiresCheck, true);
assert.equal(recommendAllColors(old, input(0, 80))[0].size, null);
const alpaca = asProduct(reviewedSizeData.products.find(d => d.key === "alpaca-striped-buttons"));
assert.deepEqual(recommendAllColors(alpaca, input(185, 60)).map(r => r.size), ["L", "XL", "XL"]);
console.log("PASS owner size sheets, model and color boundaries, fit order and the 184/79 correction.");
