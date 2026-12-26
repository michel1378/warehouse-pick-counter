"use client";
import { useEffect, useRef, useState } from "react";
import { saveStockCount } from "@/app/availability/adjust";
import { stockCode, uniqueUnitCodes, type MoveResult } from "@/lib/inventory";
import { colorKey, variantKey, type BalanceSheet } from "@/lib/stock-balance";
import { sizeWithNumber } from "@/lib/stock-label";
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
  const [identify,setIdentify]=useState(false),[rawCodes,setRawCodes]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[conflict,setConflict]=useState(false);
  const [id,setId]=useState(()=>crypto.randomUUID());
  const models=new Map((cell.scarf ? sheet.scarves.rows : sheet.rows).map(row=>[row.productId,row.model]));
  const fixed=!!cell.color && !cell.add;
  const renameAllowed = fixed && cell.scarf && cell.expected!==null;
  const counted=Number(quantity);
  const validCount=quantity!=="" && Number.isInteger(counted) && counted>=0 && counted<=100000;
  const previousGap=sheet.unidentified[variantKey(product,fixed ? cell.color : color,cell.scarf ? "1" : size)] ?? 0;
  const delta=counted-(cell.expected ?? 0);
  const gap=validCount ? Math.max(0,previousGap-delta) : 0;
  const codes=identify && gap>0 ? rawCodes.trim().split(/\s+/).filter(Boolean) : [];
  const invalidCode=codes.some(c=>!stockCode.safeParse(c).success);
  const duplicate=!uniqueUnitCodes(codes);
  const tooMany=codes.length>Math.min(gap,1000);
  const codeError=invalidCode ? "Укажите QR вещей с KK- и 12 цифрами. Старые наклейки 00- тоже действуют." : duplicate ? "Один QR введён дважды." :
    tooMany ? "QR больше, чем можно погасить за этот пересчёт." : "";
  async function submit(event:React.FormEvent) {
    event.preventDefault();
    if (busy || conflict || !validCount || codeError) return;
    if (cell.add || !fixed) {
      const row=sheet.rows.find(r=>r.productId===product && colorKey(r.variantColor)===colorKey(color));
      const scarf=sheet.scarves.rows.find(r=>r.productId===product);
      const current=cell.scarf ? scarf?.cells[sheet.scarves.colors.findIndex(c=>colorKey(c)===colorKey(color))] : row?.cells[sheet.sizes.indexOf(size)];
      if (typeof current==="number") {setError("У этого цвета уже есть остаток. Откройте его ячейку в таблице.");return;}
    }
    setBusy(true);setError("");
    try {
      const result=await saveStockCount({id,product,color,codes,size:cell.scarf?"1":size,expected:cell.expected,quantity:Number(quantity),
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
      {renameAllowed && color.trim()!==cell.color && <small>Цвет изменится у всех вещей этой модели с пометкой «{cell.color}». Их QR сохранятся.</small>}
      {!cell.scarf && <label>Размер{cell.add ? <select value={size} onChange={e=>setSize(e.target.value)}>{sheet.sizes.map(s=><option key={s} value={s}>{sizeWithNumber(s)}</option>)}</select> : <input readOnly value={sizeWithNumber(size)}/>}</label>}
      <label>Фактический остаток, шт.<input required type="number" autoFocus={fixed} min="0" max="100000" step="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
      {validCount && <div className={styles.preview} aria-live="polite">
        <strong>{cell.expected===null ? "Первый пересчёт" : "Было "+cell.expected+" шт."} · Будет {counted} шт.</strong>
        {gap>0 && !identify && <p>Для {gap} шт. номера лишних QR пока неизвестны. Можно просто сохранить остаток. Сканировать вещи на полке не нужно.</p>}
        {delta>0 && <p>{delta>previousGap ? `Новых этикеток к печати: ${delta-previousGap}.` : "У найденных вещей остаются прежние QR."}</p>}
      </div>}
      {gap>0 && <><label className={styles.check}><input type="checkbox" checked={identify} onChange={e=>setIdentify(e.target.checked)}/>У меня есть лишние наклейки</label>
        {identify && <><p>Перед сканированием лишних наклеек выберите «QR через сайт» в сканер-агенте, если он открыт.</p>
        <label>QR для погашения<textarea rows={3} value={rawCodes} onChange={e=>setRawCodes(e.target.value)}
          placeholder="Отсканируйте только лишние наклейки, каждый QR с новой строки"/>
          <small>{codeError || `Будет погашено: ${codes.length}. Без номера останется: ${gap-codes.length}. Повторного списания не будет.`}</small></label></>}</>}
      <button className="primary" type="submit" disabled={!validCount || !!codeError}>{busy?"Сохраняем…":"Сохранить"}</button>
    </fieldset>
    <button className="secondary" type="button" disabled={busy} onClick={onClose}>Закрыть</button>
    {error && <p className="error" role="alert">{error}</p>}
  </form></dialog>;
}
