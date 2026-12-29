const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const source = fs.readFileSync("src/lib/sections.ts", "utf8");
const nav = {};
require("node:vm").runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText, { exports: nav });

const paths = access => Array.from(nav.sectionsFor(access), item => item.href);
const catalog = ["/availability", "/availability?view=cards", "/sizes"];
const operations = ["/inventory", "/inventory?mode=receive", "/inventory?mode=pick",
  "/inventory?mode=return", "/inventory?mode=return_list", "/inventory/batches",
  "/inventory/labels/sample", "/inventory?mode=history"];
assert.deepEqual(paths("catalog"), catalog);
assert.deepEqual(paths("picking").sort(), [...catalog, ...operations, "/scan"].sort());
assert.deepEqual(paths("admin").sort(), [
  ...catalog.map(path => "/admin" + path), ...operations,
  "/admin", "/admin/statistics", "/admin/employees", "/admin/order-search",
].sort());
for (const access of ["admin", "picking", "catalog"]) {
  const links = paths(access);
  for (const href of links) {
    const url = new URL(href, "https://warehouse.test");
    assert.equal(nav.currentSection(url.pathname, url.searchParams), href);
    assert.equal(links.filter(path => path === href).length, 1);
  }
}
assert.equal(nav.inventoryView("__proto__"), "overview");
assert.equal(nav.inventoryView(["receive", "pick"]), "overview");
assert.equal(nav.currentSection("/inventory/labels/123", new URLSearchParams()), "/inventory/batches");
assert.equal(nav.currentSection("/admin/employees/123", new URLSearchParams()), "/admin/employees");
assert.equal(nav.currentSection("/admin/statistics", new URLSearchParams("period=week")), "/admin/statistics");
console.log("PASS direct warehouse sections, role visibility, active links, invalid views");
