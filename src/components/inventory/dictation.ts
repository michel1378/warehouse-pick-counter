import type { StockLine, StockProduct } from "@/lib/inventory";

export const blankLine = ():StockLine => ({product:"",color:"",size:"",quantity:1,codes:[]});
export type DraftLine = StockLine & { heard?:string };
const units:Record<string,number> = {один:1,одна:1,одну:1,два:2,две:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9,десять:10,одиннадцать:11,двенадцать:12,тринадцать:13,четырнадцать:14,пятнадцать:15,шестнадцать:16,семнадцать:17,восемнадцать:18,девятнадцать:19};
const tens:Record<string,number> = {двадцать:20,тридцать:30,сорок:40,пятьдесят:50,шестьдесят:60,семьдесят:70,восемьдесят:80,девяносто:90,сто:100};
const fold = (s:string) => s.toLowerCase().replaceAll("ё","е");
function quantities(s:string) {
  const numbers = new RegExp("(?<![а-я])("+Object.keys({...units,...tens}).join("|")+")(?![а-я])","gu");
  return s.replace(new RegExp("(?<![а-я])("+Object.keys(tens).join("|")+")\\s+("+Object.keys(units).filter(w=>units[w]<10).join("|")+")(?![а-я])","gu"),
    (_,a:string,b:string)=>String(tens[a]+units[b])).replace(numbers,word=>String(units[word] ?? tens[word]));
}
const colors:Record<string,string> = {сер:"серый",черн:"чёрный",бел:"белый",беж:"бежевый",син:"синий",зелен:"зелёный",коричнев:"коричневый",красн:"красный"};
export function interpret(text:string, products:StockProduct[]):DraftLine[] {
  let words = fold(text).replace(/(?:икс[ -]?эль|икс[ -]?эл)(?![а-я])/gu,"xl")
    .replace(/(?:икс[ -]?эс)(?![а-я])/gu,"xs").replace(/(?<![а-я])эм(?![а-я])/gu,"m")
    .replace(/(?<![а-я])эль?(?![а-я])/gu,"l").replace(/(?<![а-я])эс(?![а-я])/gu,"s");
  words = quantities(words).replace(/^(?:(?:на возврате|возвраты?|вернулось|вернулись|приехало|приехали|приняли)\s+)+/u,"").replace(/([2-6])\s+xl\b/gu,"$1xl");
  const chunks = words.split(/[,;\n]+|\s+(?:и\s+)?(?=\d+\s+(?!xl\b|размер))/iu).map(s=>s.trim()).filter(Boolean);
  return chunks.map(chunk=>{
    const count = chunk.match(/(?:^|\s)(\d{1,4})(?=\s|$)/u);
    const size = chunk.match(/(?:^|[^a-z0-9])([2-6]xl|xxxl|xxl|xl|xs|s|m|l)(?![a-z])/iu)?.[1]?.toUpperCase() ?? "";
    const tokens = chunk.match(/[а-я]{4,}/gu) ?? [];
    const matching = products.map(p=>{
      const name = fold(p.name);
      const score = tokens.filter(t=>!["разме","приех","верну","штук","возвр","альпа"].includes(t.slice(0,5)) && name.includes(t.slice(0,5))).length
        + Number(chunk.includes("альпак") && name.includes("альпак")) + Number(chunk.includes("марж") && name.includes("марж"));
      return {p,score};
    }).sort((a,b)=>b.score-a.score);
    const product = matching[0]?.score && matching[0].score > (matching[1]?.score ?? 0) ? matching[0].p : undefined;
    const shade = Object.entries(colors).find(([stem])=>tokens.some(t=>t.startsWith(stem)))?.[1] ?? "";
    const listed = product?.stock_details.colors ?? [];
    return { ...blankLine(), heard:chunk, product:product?.id ?? "", quantity:count ? Number(count[1]) : 0,
      size: product?.stock_by_color ? "1" : size.replace("XXXL","3XL").replace("XXL","2XL"),
      color: listed.find(c=>fold(c.name)===fold(shade))?.name ?? (listed.length===1 ? listed[0].name : listed.length ? "" : shade) };
  });
}
