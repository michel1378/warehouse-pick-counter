const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020}
}).outputText, filename);

const {buildBalanceSheet} = require("../src/lib/stock-balance.ts");
const models = [
  {id:"a", name:"Альпака", sizes:["XL","S","M"], stock_details:{colors:[
    {name:"Серый", sizes:["S","XL"]}, {name:"Синий", sizes:null}
  ]}},
  {id:"b", name:"Шарф", sizes:[], stock_details:{colors:[]}}
];
const counts = [
  {product_id:"a",color:"серый",size:"XL",available:0},
  {product_id:"a",color:"красный",size:"XXL",available:3},
  {product_id:"a",color:"Красный",size:"2XL",available:2},
  {product_id:"hidden",color:"хаки",size:"7XL",available:4}
];
const sheet = buildBalanceSheet(models, counts);
assert.deepEqual(sheet.sizes,["S","M","XL","2XL"]);
const grey = sheet.rows.find(r=>r.color==="Серый");
assert.deepEqual(grey.cells,["yes","no",0,null]);
assert.equal(grey.counted,0);
const red = sheet.rows.find(r=>r.color==="красный");
assert.equal(red.counted,5);
assert.equal(red.cells[3],5);
const scarf = sheet.rows.find(r=>r.model==="Шарф");
assert.equal(scarf.counted,null);
assert.deepEqual(scarf.cells,Array(4).fill("unknown"));
assert.equal(sheet.rows.length,4);
assert.equal(buildBalanceSheet(models,[]).rows.length,3);
console.log("PASS catalog before receipts, unknown and excluded sizes, real zero takes precedence, QR-only colors and normalized size aliases, hidden-model isolation.");
