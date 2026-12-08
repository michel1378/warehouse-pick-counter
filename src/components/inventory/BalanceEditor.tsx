"use client";
import { useEffect, useRef, useState } from "react";
import { saveStockCount } from "@/app/availability/adjust";
import type { MoveResult } from "@/lib/inventory";
import { colorKey, type BalanceSheet } from "@/lib/stock-balance";
import styles from "./StockBalanceBoard.module.css";

export type EditCell = {scarf:boolean;productId:string;color:string;size:string;expected:number|null;add?:boolean};
export function BalanceEditor({cell,sheet,onClose,onSaved,onConflict}:{cell:EditCell;sheet:BalanceSheet;
  onClose:()=>void;onSaved:(result:MoveResult)=>void;onConflict:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const node=dialog.current;
    node?.showModal();
    return ()=>node?.close();
  },[]);
  const [product,setProduct]=useState(cell.productId),[color,setColor]=useState(cell.color),[size,setSize]=useState(cell.size);
  const [quantity,setQuantity]=useState(cell.expected===null ? "" : String(cell.expected));
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[conflict,setConflict]=useState(false);
  const [id,setId]=useState(()=>crypto.randomUUID());
  const models=new Map((cell.scarf ? sheet.scarves.rows : sheet.rows).map(row=>[row.productId,row.model]));
  const fixed=!!cell.color && !cell.add;
  const renameAllowed = fixed && cell.scarf && cell.expected!==null;
  async function submit(event:React.FormEvent) {
    event.preventDefault();
    if (busy || conflict) return;
    if (cell.add || !fixed) {
      const row=sheet.rows.find(r=>r.productId===product && colorKey(r.variantColor)===colorKey(color));
      const scarf=sheet.scarves.rows.find(r=>r.productId===product);
      const current=cell.scarf ? scarf?.cells[sheet.scarves.colors.findIndex(c=>colorKey(c)===colorKey(color))] : row?.cells[sheet.sizes.indexOf(size)];
      if (typeof current==="number") {setError("У этого цвета уже есть остаток. Откройте его ячейку в таблице.");return;}
    }
    setBusy(true);setError("");
    try {
      const result=await saveStockCount({id,product,color,size:cell.scarf?"1":size,expected:cell.expected,quantity:Number(quantity),
        originalColor:renameAllowed && color.trim()!==cell.color ? cell.color : null});
      if ("result" in result) {onSaved(result.result);return;}
      setError(result.error);
      if (result.conflict) {setConflict(true);onConflict();}
    } catch {setError("Не удалось получить подтверждение. Повторите сохранение.");}
    finally {setBusy(false);}
  }
  return <dialog ref={dialog} className={styles.dialog} aria-label="Редактирование остатка"
    onCancel={e=>{e.preventDefault();if(!busy) onClose();}}><form className={styles.editor} onSubmit={submit} onChange={()=>{setId(crypto.randomUUID());setError("");}}>
    <fieldset disabled={busy || conflict}><legend>{cell.add ? "Добавить цвет" : "Изменить остаток"}</legend>
      <label>Модель<select value={product} required disabled={!cell.add} onChange={e=>setProduct(e.target.value)}>
        {[...models].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label>Цвет<input required autoFocus={!fixed} readOnly={fixed && !renameAllowed} maxLength={80} value={color} onChange={e=>setColor(e.target.value)}/></label>
      {renameAllowed && color.trim()!==cell.color && <small>Цвет изменится у всех шарфов этой модели с пометкой «{cell.color}». Их QR сохранятся.</small>}
      {!cell.scarf && <label>Размер{cell.add ? <select value={size} onChange={e=>setSize(e.target.value)}>{sheet.sizes.map(s=><option key={s}>{s}</option>)}</select> : <input readOnly value={size}/>}</label>}
      <label>Фактический остаток, шт.<input required type="number" autoFocus={fixed} min="0" max="100000" step="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
      <button className="primary" type="submit">{busy?"Сохраняем…":"Сохранить"}</button>
    </fieldset>
    <button className="secondary" type="button" disabled={busy} onClick={onClose}>Закрыть</button>
    {error && <p className="error" role="alert">{error}</p>}
  </form></dialog>;
}
