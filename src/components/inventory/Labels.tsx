"use client";
import { useState } from "react";
import Link from "next/link";
import type { LabelBatch } from "@/lib/label-batches";
import { labelSizeNumber, scarfLabelName } from "@/lib/stock-label";
import { variantName } from "./BatchList";

export type Label = { code:string; product:string; color:string; size:string | null; image:string };
export function Labels({labels,sample,page,batch,total,info}:{info:LabelBatch|null;labels:Label[];sample:boolean;page:number;batch:string;total:number}) {
  const [paper,setPaper] = useState("40x30");
  const start=(page-1)*1000+1, end=start+labels.length-1;
  const [from,setFrom] = useState(start);
  const [to,setTo] = useState(end);
  const [width,height] = paper.split("x").map(Number);
  const valid = Number.isInteger(from) && Number.isInteger(to) && from >= start && from <= to && to <= end;
  const selected = valid ? labels.slice(from-start,to-start+1) : [];
  const unmapped = [...new Set(selected.flatMap(l=>l.size!==null && labelSizeNumber(l.size)===null ? [l.size] : []))];
  return <main className="label-page">
    <style>{`@page{size:${width}mm ${height}mm;margin:0}.label-page{--label-w:${width}mm;--label-h:${height}mm}`}</style>
    <div className="print-controls stock-page"><Link href="/inventory" className="stock-back">← Складской учёт</Link>
      <h1>{sample ? "Пробная этикетка" : "Печать этикеток"}</h1>
      {info && <section className="batch-summary"><Link href="/inventory/batches">Все партии</Link>
        <h2>Партия П-{info.batch_number}{info.note && " · "+info.note}</h2>
        <ul>{info.batch_manifest.map((line,i)=><li key={i}>{variantName(line)} · {line.quantity} шт.</li>)}</ul>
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
      {total>0 && <><div className="stock-fields"><label>Рулон<select value={paper} onChange={e=>setPaper(e.target.value)}>
        <option value="40x30">40 × 30 мм</option><option value="58x40">58 × 40 мм</option></select></label>
        <label>С этикетки<input type="number" min={start} max={end} value={from || ""} onChange={e=>setFrom(Number(e.target.value))}/></label>
        <label>По этикетку<input type="number" min={from} max={end} value={to || ""} onChange={e=>setTo(Number(e.target.value))}/></label>
        <button className="primary" disabled={!valid} onClick={()=>window.print()}>Печатать {valid ? to-from+1 : ""}</button>
      </div><p>В окне печати выберите свой принтер, размер рулона и масштаб 100 %. Отключите колонтитулы.</p></>}
    </div>
    <div className="label-stack">{selected.map(label=>{
      const accessory = label.size===null;
      const scarf = accessory ? scarfLabelName(label.product) : null;
      const number = label.size===null ? null : labelSizeNumber(label.size);
      return <article className="stock-label" key={label.code}>
        <div className="label-body"><img src={label.image} alt={label.code}/><div>
          {number!==null && <b>{number}</b>}
          {accessory ? <strong className={scarf && paper==="40x30" && label.color.length>=9 ? "scarf-label-color long-color" : "scarf-label-color"}>{label.color}</strong> : <span>{label.color}</span>}
        </div></div>
        {(!accessory || scarf) && <>
          <strong className={scarf ? "scarf-model" : undefined}>{scarf ?? label.product}</strong>
          <small>{label.code}</small>
        </>}
      </article>;
    })}</div>
  </main>;
}
