const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020}
}).outputText, filename);

const {buildBalanceSheet} = require("../src/lib/stock-balance.ts");
const {labelSizeNumber,labelProductName} = require("../src/lib/stock-label.ts");
assert.deepEqual(["S","M","L","XL","2XL","3XL","4XL","5XL"].map(labelSizeNumber),[1,2,3,4,5,6,7,8]);
assert.equal(labelSizeNumber(" xxxxXL "),8);
assert.equal(labelSizeNumber("ОТ"),null);
assert.equal(labelProductName("Рубашка (в полоску) - ОСТАЛИСЬ ОТ L РАЗМЕРА"),"Рубашка (в полоску)");
assert.equal(labelProductName("Брюки ОСТАЛИСЬ ОТ 2XL"),"Брюки");
assert.equal(labelProductName("Лонгслив - XL НЕТ, ЗАКАЗЫ ПРИНИМАЕМ"),"Лонгслив");
assert.equal(labelProductName("Рубашка (в полоску)"),"Рубашка (в полоску)");
const models = [
  {id:"a", name:"Альпака", sizes:["XL","S","M"], stock_details:{colors:[
    {name:"Серый", sizes:["S","XL"]}, {name:"Синий", sizes:null}
  ]}},
  {id:"b", stock_by_color:true,name:"Шарф", sizes:[], stock_details:{colors:[]}}
];
const counts = [
  {product_id:"a",color:"серый",size:"XL",available:0},
  {product_id:"a",color:"красный",size:"XXL",available:3},
  {product_id:"a",color:"Красный",size:"2XL",available:2},
  {product_id:"b",color:"чёрный",size:"1",available:2},
  {product_id:"b",color:"черный",size:"ONE",available:3},
  {product_id:"hidden",color:"хаки",size:"7XL",available:4}
];
const sheet = buildBalanceSheet(models, counts);
assert.deepEqual(sheet.sizes,["S","M","L","XL","2XL","3XL","4XL","5XL"]);
const grey=sheet.rows.find(r=>r.color==="Серый");
assert.deepEqual(grey.cells,["yes","no",null,0,null,null,null,null]);
assert.equal(grey.counted,0);
const red=sheet.rows.find(r=>r.color==="красный");
assert.equal(red.counted,5);
assert.equal(red.cells[4],5);
assert.deepEqual(sheet.scarves.colors,["чёрный"]);
assert.deepEqual(sheet.scarves.rows[0].cells,[5]);
assert.equal(sheet.scarves.rows[0].counted,5);
assert.equal(sheet.rows.length,3);
assert.equal(buildBalanceSheet(models,[]).rows.length,2);
assert.equal(buildBalanceSheet(models,[]).scarves.rows[0].counted,null);
console.log("PASS separate clothing and scarf tables, all catalog models, numeric precedence, normalized colors and legacy sizes.");
