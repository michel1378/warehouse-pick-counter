"use client";
import { useState } from "react";
import Link from "next/link";

export type Label = { code:string; product:string; color:string; size:string; image:string };
export function Labels({labels,sample,page,batch,total}:{labels:Label[];sample:boolean;page:number;batch:string;total:number}) {
  const [paper,setPaper] = useState("40x30");
  const [from,setFrom] = useState(1);
  const [to,setTo] = useState(labels.length);
  const [width,height] = paper.split("x").map(Number);
  const valid = Number.isInteger(from) && Number.isInteger(to) && from >= 1 && from <= to && to <= labels.length;
  return <main className="label-page">
    <style>{`@page{size:${width}mm ${height}mm;margin:0}.label-page{--label-w:${width}mm;--label-h:${height}mm}`}</style>
    <div className="print-controls stock-page"><Link href="/inventory" className="stock-back">← Складской учёт</Link>
      <h1>{sample ? "Пробная этикетка" : "Печать этикеток"}</h1>
      {total>1000 && <nav aria-label="Группы этикеток" className="stock-buttons">
        {page>1 && <Link href={`/inventory/labels/${batch}?page=${page-1}`}>← Предыдущие</Link>}
        <span>Этикетки {(page-1)*1000+1}–{Math.min(page*1000,total)} из {total}</span>
        {page*1000<total && <Link href={`/inventory/labels/${batch}?page=${page+1}`}>Следующие →</Link>}
      </nav>}
      <div className="stock-fields"><label>Рулон<select value={paper} onChange={e=>setPaper(e.target.value)}>
        <option value="40x30">40 × 30 мм</option><option value="58x40">58 × 40 мм</option></select></label>
        <label>С этикетки<input type="number" min={1} max={labels.length} value={from || ""} onChange={e=>setFrom(Number(e.target.value))}/></label>
        <label>По этикетку<input type="number" min={from} max={labels.length} value={to || ""} onChange={e=>setTo(Number(e.target.value))}/></label>
        <button className="primary" disabled={!valid} onClick={()=>window.print()}>Печатать {valid ? to-from+1 : ""}</button>
      </div><p>В окне печати выберите свой принтер, размер рулона и масштаб 100 %. Отключите колонтитулы.</p>
    </div>
    <div className="label-stack">{(valid ? labels.slice(from-1,to) : []).map(l=><article className="stock-label" key={l.code}>
      <div className="label-body"><img src={l.image} alt={l.code}/><div>{l.size ? <><b>{l.size}</b><span>{l.color}</span></> : <strong>{l.color}</strong>}</div></div>
      <strong>{l.product}</strong><small>{l.code}</small>
    </article>)}</div>
  </main>;
}
