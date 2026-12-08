import { normalizeSize } from "./sizes";
import type { StockProduct, StockTotal } from "./inventory";

export type BalanceCell = number | "yes" | "no" | "unknown" | null;
export type BalanceRow = {
  key: string;
  model: string;
  color: string;
  cells: BalanceCell[];
  counted: number | null;
};
export type BalanceSheet = { sizes: string[]; rows: BalanceRow[] };

const sizeOrder = ["XXS","XS","S","M","L","XL","2XL","3XL","4XL","5XL","6XL","7XL"];
const collate = new Intl.Collator("ru", {numeric:true, sensitivity:"base"});
function compareSizes(a:string,b:string) {
  const x = sizeOrder.indexOf(a), y = sizeOrder.indexOf(b);
  return (x < 0 ? sizeOrder.length : x) - (y < 0 ? sizeOrder.length : y) || collate.compare(a,b);
}
const colorKey = (name:string) => name.trim().toLocaleLowerCase("ru");

export function buildBalanceSheet(products:StockProduct[], totals:StockTotal[]):BalanceSheet {
  const sizes = new Set<string>();
  const byProduct = new Map<string,StockTotal[]>();
  for (const t of totals) {
    const list = byProduct.get(t.product_id) ?? [];
    list.push(t);
    byProduct.set(t.product_id,list);
  }
  const variants = products.flatMap(product => {
    const modelSizes = product.sizes.map(normalizeSize);
    const colors = new Map<string,{name:string;listed:Set<string> | null;counts:Map<string,number>}>();
    for (const c of product.stock_details.colors) {
      colors.set(colorKey(c.name), {name:c.name, listed:c.sizes ? new Set(c.sizes.map(normalizeSize)) : null, counts:new Map()});
    }
    for (const t of byProduct.get(product.id) ?? []) {
      const key = colorKey(t.color);
      const variant = colors.get(key) ?? {name:t.color, listed:null, counts:new Map<string,number>()};
      const size = normalizeSize(t.size);
      variant.counts.set(size, (variant.counts.get(size) ?? 0) + Number(t.available));
      colors.set(key, variant);
    }
    if (!colors.size) colors.set("", {name:"Не указан",listed:null,counts:new Map()});
    return Array.from(colors, ([color, variant]) => {
      const applicable = new Set([...modelSizes, ...(variant.listed ?? []), ...variant.counts.keys()]);
      for (const size of applicable) sizes.add(size);
      return {key:JSON.stringify([product.id,color]), model:product.name, applicable, ...variant};
    });
  });
  const columns = [...sizes].sort(compareSizes);
  const rows = variants.sort((a,b)=>collate.compare(a.model,b.model) || collate.compare(a.name,b.name)).map(variant=>({
    key:variant.key, model:variant.model, color:variant.name,
    counted:variant.counts.size ? [...variant.counts.values()].reduce((a,b)=>a+b,0) : null,
    cells:columns.map((size):BalanceCell=>{
      const count = variant.counts.get(size);
      if (count !== undefined) return count;
      if (!variant.applicable.size) return "unknown";
      if (!variant.applicable.has(size)) return null;
      if (variant.listed === null) return "unknown";
      return variant.listed.has(size) ? "yes" : "no";
    })
  }));
  return {sizes:columns, rows};
}
