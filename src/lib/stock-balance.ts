import { clothingSizes } from "./stock-label";
import { normalizeSize } from "./sizes";
import type { StockProduct, StockTotal } from "./inventory";

export type BalanceCell = number | "yes" | "no" | "unknown" | null;
export type BalanceRow = {
  productId: string;
  variantColor: string;
  key: string;
  model: string;
  color: string;
  cells: BalanceCell[];
  counted: number | null;
};
export type ScarfRow = {productId:string;model:string;cells:BalanceCell[];counted:number|null};
export type BalanceSheet = { photoRoutes?:Record<string,string>; unidentified:Record<string,number>; sizes: string[]; rows: BalanceRow[]; scarves:{colors:string[];rows:ScarfRow[]} };

const sizeOrder = ["XXS","XS","S","M","L","XL","2XL","3XL","4XL","5XL","6XL","7XL"];
const collate = new Intl.Collator("ru", {numeric:true, sensitivity:"base"});
function compareSizes(a:string,b:string) {
  const x = sizeOrder.indexOf(a), y = sizeOrder.indexOf(b);
  return (x < 0 ? sizeOrder.length : x) - (y < 0 ? sizeOrder.length : y) || collate.compare(a,b);
}
export const colorKey = (name:string) => name.trim().toLocaleLowerCase("ru").replaceAll("ё","е");

export const variantKey = (product:string,color:string,size:string) => JSON.stringify([product,colorKey(color),normalizeSize(size)]);

export function buildBalanceSheet(products:StockProduct[], totals:StockTotal[]):BalanceSheet {
  const sizes = new Set(clothingSizes);
  const byProduct = new Map<string,StockTotal[]>();
  for (const t of totals) {
    const list = byProduct.get(t.product_id) ?? [];
    list.push(t);
    byProduct.set(t.product_id,list);
  }
  const palette = new Map<string,string>();
  const scarfModels = products.filter(p=>p.stock_by_color).map(p=>{
    const values = new Map<string,BalanceCell>();
    for (const c of p.stock_details.colors) {
      const key=colorKey(c.name); palette.set(key,c.name);
      values.set(key,c.sizes == null ? "unknown" : c.sizes.length ? "yes" : "no");
    }
    let counted:number|null=null;
    for (const t of byProduct.get(p.id) ?? []) {
      const key=colorKey(t.color);
      if (!palette.has(key)) palette.set(key,t.color);
      const old=values.get(key), number=Number(t.available);
      values.set(key,(typeof old==="number" ? old : 0)+number);
      counted=(counted ?? 0)+number;
    }
    return {productId:p.id,model:p.name,values,counted};
  });
  const scarfColors=[...palette.values()].sort(collate.compare);
  const scarves={colors:scarfColors,rows:scarfModels.sort((a,b)=>collate.compare(a.model,b.model)).map(({values,...row})=>({
    ...row,cells:scarfColors.map(name=>values.get(colorKey(name)) ?? null)
  }))};
  const variants = products.filter(p=>!p.stock_by_color).flatMap(product => {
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
      // Fully counted colours can have a narrower size run than the model.
      // Keep any separately counted sizes, including real zero balances.
      const covered = variant.listed?.size && Array.from(variant.listed).every(s=>variant.counts.has(s));
      const applicable = new Set([...(covered ? [] : modelSizes), ...(variant.listed ?? []), ...variant.counts.keys()]);
      for (const size of applicable) sizes.add(size);
      return {productId:product.id,variantColor:color ? variant.name : "",key:JSON.stringify([product.id,color]), model:product.name, applicable, ...variant};
    });
  });
  const columns = [...sizes].sort(compareSizes);
  const rows = variants.sort((a,b)=>collate.compare(a.model,b.model) || collate.compare(a.name,b.name)).map(variant=>({
    key:variant.key, productId:variant.productId,variantColor:variant.variantColor,model:variant.model, color:variant.name,
    counted:variant.counts.size ? [...variant.counts.values()].reduce((a,b)=>a+b,0) : null,
    cells:columns.map((size):BalanceCell=>{
      const count = variant.counts.get(size);
      if (count !== undefined) return count;
      if (!variant.applicable.size) return clothingSizes.includes(size) ? "unknown" : null;
      if (!variant.applicable.has(size)) return null;
      if (variant.listed === null) return "unknown";
      return variant.listed.has(size) ? "yes" : "no";
    })
  }));
  const unidentified:Record<string,number>={};
  const active=new Set(products.map(p=>p.id));
  for (const t of totals) {
    if (t.unidentified && active.has(t.product_id)) unidentified[variantKey(t.product_id,t.color,t.size)]=Number(t.unidentified);
  }
  return {sizes:columns, rows, scarves, unidentified, photoRoutes:Object.fromEntries(products.filter(p=>p.photo_count || p.stock_model_count).map(p=>[p.id,
    "/api/availability/"+p.id+(p.photo_count ? "/gallery" : "/photo?kind=model&index=0")]))};
}
