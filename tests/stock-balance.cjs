const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020}
}).outputText, filename);

const {buildBalanceSheet} = require("../src/lib/stock-balance.ts");
const {labelSizeNumber,labelProductName,scarfLabelName,sizeWithNumber} = require("../src/lib/stock-label.ts");
assert.deepEqual(["S","M","L","XL","2XL","3XL","4XL","5XL"].map(labelSizeNumber),[1,2,3,4,5,6,7,8]);
assert.deepEqual(["S","M","L","XL","2XL","3XL","4XL","5XL"].map(sizeWithNumber),
  ["S (1)","M (2)","L (3)","XL (4)","2XL (5)","3XL (6)","4XL (7)","5XL (8)"]);
assert.deepEqual(["M","XXL","XXXXXL","XS","48","1",""].map(sizeWithNumber),
  ["M (2)","XXL (5)","XXXXXL (8)","XS","48","1",""]);
assert.equal(labelSizeNumber(" xxxxXL "),8);
assert.equal(labelSizeNumber("ОТ"),null);
assert.equal(labelProductName("Рубашка (в полоску) - ОСТАЛИСЬ ОТ L РАЗМЕРА"),"Рубашка (в полоску)");
assert.equal(labelProductName("Брюки ОСТАЛИСЬ ОТ 2XL"),"Брюки");
assert.equal(labelProductName("Лонгслив - XL НЕТ, ЗАКАЗЫ ПРИНИМАЕМ"),"Лонгслив");
assert.equal(labelProductName("Рубашка (в полоску)"),"Рубашка (в полоску)");
assert.equal(scarfLabelName("790 шарф"),"Шарф 790");
assert.equal(scarfLabelName("Магический шарф"),"Шарф магический");
assert.equal(scarfLabelName("ОГРОМНЕЙШИЙ ШАРФ - КОНЧИЛИСЬ"),"Шарф огромнейший");
assert.equal(scarfLabelName("Шарф 790"),"Шарф 790");
assert.equal(scarfLabelName("Шапки"),null);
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
const accessories=buildBalanceSheet([
  {id:"hat",name:"Шапки",stock_by_color:true,sizes:[],stock_details:{colors:[{name:"Чёрный",sizes:null},{name:"Серый",sizes:null}]}},
  {id:"scarf",name:"Шарф",stock_by_color:true,sizes:[],stock_details:{colors:[{name:"Белый",sizes:null}]}}
],[{product_id:"hat",color:"черный",size:"1",available:0}]);
const hats=accessories.scarves.rows.find(r=>r.productId==="hat");
assert.equal(hats.cells[accessories.scarves.colors.indexOf("Чёрный")],0);
assert.equal(hats.cells[accessories.scarves.colors.indexOf("Серый")],"unknown");
assert.equal(hats.cells[accessories.scarves.colors.indexOf("Белый")],null);
assert.equal(accessories.rows.length,0);
const limited=buildBalanceSheet([{
  id:"p",name:"Тест",sizes:["M","L","XL"],stock_details:{colors:[
    {name:"Белый",sizes:["M","XL"]}, {name:"Серый",sizes:["L"]}
  ]}
}],[
  {product_id:"p",color:"белый",size:"M",available:2},
  {product_id:"p",color:"белый",size:"XL",available:0},
  {product_id:"p",color:"серый",size:"L",available:3}
]);
assert.deepEqual(limited.rows.find(r=>r.color==="Белый").cells.slice(1,4),[2,null,0]);
assert.deepEqual(limited.rows.find(r=>r.color==="Серый").cells.slice(1,4),[null,3,null]);
console.log("PASS separate clothing and scarf tables, all catalog models, numeric precedence, normalized colors and legacy sizes.");
