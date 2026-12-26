"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { LabelBatch } from "@/lib/label-batches";
import { labelSizeNumber, scarfLabelName, sizeWithNumber } from "@/lib/stock-label";
import { variantName } from "./BatchList";

export type Label = { code:string; product:string; color:string; size:string | null; image:string };
const variantKey = (label:Label) => JSON.stringify([label.product,label.color]);

export function Labels({labels,sample,page,batch,total,info}:{info:LabelBatch|null;labels:Label[];sample:boolean;page:number;batch:string;total:number}) {
  const [variant,setVariant] = useState("");
  const [size,setSize] = useState("");
  const [range,setRange] = useState<{from:number;to:number} | null>(null);
  const variants = useMemo(()=>{
    const groups=new Map<string,{name:string;count:number}>();
    for (const label of labels) {
      const key=variantKey(label);
      const group=groups.get(key);
      if (group) group.count++;
      else groups.set(key,{name:label.product+" · "+label.color,count:1});
    }
    return groups;
  },[labels]);
  const matching=variant ? labels.filter(l=>variantKey(l)===variant) : labels;
  const sizes=new Map<string,number>();
  for (const l of matching) if(l.size!==null) sizes.set(l.size,(sizes.get(l.size) ?? 0)+1);
  const filtered=size ? matching.filter(l=>l.size===size) : matching;
  const start=variant || size ? 1 : (page-1)*1000+1, end=start+filtered.length-1;
  const {from,to}=range ?? {from:start,to:end};
  const valid = Number.isInteger(from) && Number.isInteger(to) && from >= start && from <= to && to <= end;
  const selected = valid ? filtered.slice(from-start,to-start+1) : [];
  const unmapped = [...new Set(selected.flatMap(l=>l.size!==null && labelSizeNumber(l.size)===null ? [l.size] : []))];
  return <main className="label-page">
    <style>{`@page{size:58mm 40mm;margin:0}.label-page{--label-w:58mm;--label-h:40mm}`}</style>
    <div className="print-controls stock-page"><Link href="/inventory" className="stock-back">← Складской учёт</Link>
      <h1>{sample ? "Пробная этикетка" : "Печать этикеток"}</h1>
      {info && <section className="batch-summary"><Link href="/inventory/batches">Все партии</Link>
        <h2>Партия П-{info.batch_number}{info.note && " · "+info.note}</h2>
        <details open={info.batch_manifest.length===1}><summary>Состав при выпуске</summary>
          <ul>{info.batch_manifest.map((line,i)=><li key={i}>{variantName(line)} · {line.quantity} шт.</li>)}</ul>
        </details>
        <p>{info.time} · {info.actor_name} · Выпущено {info.issued} · Погашено {info.voided}</p>
        {total>0 && <p>Старые наклейки 00- и новые KK- с одинаковыми цифрами относятся к одной вещи. На каждую вещь наклеивайте отдельный код.</p>}
      </section>}
      {unmapped.length>0 && <p role="status">Для размера «{unmapped.join("», «")}» нет номера в шкале S–5XL. На этих наклейках будут модель, цвет и QR.</p>}
      {total===0 && <p>Все QR этой партии погашены.</p>}
      {total>1000 && <nav aria-label="Группы этикеток" className="stock-buttons">
        {page>1 && <Link href={`/inventory/labels/${batch}?page=${page-1}`}>← Предыдущие</Link>}
        <span>Этикетки {(page-1)*1000+1}–{Math.min(page*1000,total)} из {total}</span>
        {page*1000<total && <Link href={`/inventory/labels/${batch}?page=${page+1}`}>Следующие →</Link>}
      </nav>}
      {total>0 && <>{!sample && (variants.size>1 || sizes.size>1 || size) && <div className="label-filters">
        {variants.size>1 && <label>Модель и цвет<select value={variant} onChange={e=>{
          setVariant(e.target.value); setSize(""); setRange(null);
        }}>
          <option value="">Все цвета ({labels.length})</option>
          {Array.from(variants,([key,v])=><option key={key} value={key}>{v.name} ({v.count})</option>)}
        </select></label>}
        {sizes.size>0 && <label>Размер<select value={size} onChange={e=>{setSize(e.target.value);setRange(null);}}>
          <option value="">Все размеры ({matching.length})</option>
          {Array.from(sizes,([value,count])=><option key={value} value={value}>{sizeWithNumber(value)} · {count} шт.</option>)}
        </select></label>}
      </div>}
      {!sample && <p role="status">{variant || size ? "В выборке" : total>1000 ? "На этой странице" : "В партии"} {filtered.length} этикеток.
        {variant || size ? " Нумерация внутри выборки начинается с 1." : ""} Повторная печать сохраняет номера QR и остаток.</p>}
      <div className="label-range">
        <label>С этикетки<input type="number" min={start} max={end} value={from || ""} onChange={e=>setRange({from:Number(e.target.value),to})}/></label>
        <label>По этикетку<input type="number" min={from} max={end} value={to || ""} onChange={e=>setRange({from,to:Number(e.target.value)})}/></label>
        <button className="primary" disabled={!valid} onClick={()=>window.print()}>Печатать {valid ? to-from+1 : ""}</button>
      </div>
      {!valid && <p role="alert">Укажите диапазон от {start} до {end}.</p>}
      <p>В окне печати выберите бумагу <strong>58 × 40 мм</strong> и масштаб 100 %. Отключите колонтитулы.</p></>}
    </div>
    <div className="label-stack">{selected.map(label=>{
      const accessory = label.size===null;
      const scarf = accessory ? scarfLabelName(label.product) : null;
      const number = label.size===null ? null : labelSizeNumber(label.size);
      return <article className="stock-label" key={label.code}>
        <div className="label-body"><img src={label.image} alt={label.code}/><div>
          {number!==null && <b>{number}</b>}
          {accessory ? <strong className="scarf-label-color">{label.color}</strong> : <span>{label.color}</span>}
        </div></div>
        {(!accessory || scarf) && <>
          <strong className={scarf ? "scarf-model" : undefined}>{scarf ?? label.product}</strong>
          <small>{label.code}</small>
        </>}
      </article>;
    })}</div>
  </main>;
}
