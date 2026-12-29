"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { WarehouseNav } from "@/components/WarehouseNav";
import { inventoryHref, inventoryViews, operations, type InventoryView } from "@/lib/sections";
import { moveUnits } from "@/app/inventory/actions";
import { normalizeUnitCode, sampleUnitCode, stockCode, uniqueUnitCodes, type Movement, type MoveResult, type StockProduct, type StockTotal } from "@/lib/inventory";
import { blankLine, type DraftLine } from "./dictation";
import { StockBalanceBoard } from "./StockBalanceBoard";
import { buildBalanceSheet } from "@/lib/stock-balance";
import { clothingSizes, sizeWithNumber } from "@/lib/stock-label";
import type { LabelBatch } from "@/lib/label-batches";
import { BatchList } from "./BatchList";
import { VoiceDraft } from "./VoiceDraft";

type Mode = keyof typeof operations;
type History = {id:string; kind:Mode | "adjust"; actor_name:string; time:string; result:MoveResult};
type Pending = Movement;
function SizeField({sizes,value,onChange}:{sizes?:string[];value:string;onChange:(size:string)=>void}) {
  // An empty size run allows free entry. Keep it available alongside the standard choices.
  const flexible = sizes?.length===0;
  const options = flexible ? clothingSizes : sizes ?? [];
  const [manual,setManual] = useState(false);
  const custom = flexible && (manual || (value!=="" && !options.includes(value)));
  return <div>
    <label>Размер<select required disabled={!sizes} value={custom ? "other" : options.includes(value) ? value : ""} onChange={event=>{
      const next = event.target.value;
      const other = flexible && next==="other";
      setManual(other);
      onChange(other ? "" : next);
    }}>
      <option value="">Выберите</option>
      {options.map(s=><option key={s} value={s}>{sizeWithNumber(s)}</option>)}
      {flexible && <option value="other">Другой размер</option>}
    </select></label>
    {custom && <label>Свой размер<input required maxLength={16} value={value}
      onChange={event=>onChange(event.target.value.toUpperCase())}/></label>}
  </div>;
}
function LineFields({line,products,update,returns}:{line:DraftLine;products:StockProduct[];update:(p:Partial<DraftLine>)=>void;returns:boolean}) {
  const product=products.find(p=>p.id===line.product);
  const colors=product?.stock_details.colors ?? [];
  return <div className="stock-row">{line.heard && <small>Распознано «{line.heard}»</small>}
    <div className="stock-fields">
      <label>Модель<select required value={line.product} onChange={e=>{
        const chosen=products.find(p=>p.id===e.target.value);
        const shades=chosen?.stock_details.colors ?? [];
        update({product:e.target.value,color:shades.length===1 ? shades[0].name : shades.length ? "" : line.color,
          size:chosen?.stock_by_color ? "1" : chosen?.sizes.includes(line.size) ? line.size : "",codes:[]});
      }}><option value="">Выберите позицию</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Цвет{colors.length ? <select required value={line.color} onChange={e=>update({color:e.target.value})}><option value="">Выберите цвет</option>
        {colors.map(c=><option key={c.name}>{c.name}</option>)}</select> :
        <input required maxLength={80} value={line.color} placeholder="Например, серый" onChange={e=>update({color:e.target.value})}/>}</label>
      {!product?.stock_by_color && <SizeField key={line.product} sizes={product?.sizes}
        value={line.size} onChange={size=>update({size})}/>}
      <label>Штук<input required type="number" min={1} max={1000} value={line.quantity || ""} onChange={e=>update({quantity:Number(e.target.value)})}/></label>
    </div>
    {returns && <label>Сохранившиеся QR ({line.codes.length} из {line.quantity})<textarea aria-label="Сохранившиеся QR" rows={2}
      placeholder="Сканируйте сюда. Каждый QR с новой строки." key={line.product}
      defaultValue={line.codes.join("\n")} onChange={e=>update({codes:e.target.value.trim().split(/\s+/).filter(Boolean)})}/></label>}
  </div>;
}
export function InventoryDesk({view,name,products,totals,today,admin,actor,history,batches,batchError}:{
  view:InventoryView;name:string;products:StockProduct[];totals:StockTotal[];
  today:number;admin:boolean;actor:string;history:History[];batches:LabelBatch[];batchError:boolean}) {
  const router=useRouter();

  const [batchName,setBatchName]=useState("");
  const [lines,setLines]=useState<DraftLine[]>([blankLine()]);
  const [missingOK,setMissingOK]=useState(false);
  const [busy,setBusy]=useState(false);
  const [retry,setRetry]=useState<Pending|null>(null);
  const [notice,setNotice]=useState("");
  const [isError,setError]=useState(false);
  const [last,setLast]=useState<MoveResult|null>(null);
  const [formKey,setFormKey]=useState(0);
  const [group,setGroup]=useState<{id:string; scans:string[]} | null>(null);
  const [restored,setRestored]=useState(false);
  const scanner=useRef<HTMLInputElement>(null);
  const locked=useRef(false);
  // A deep link must never turn a pending scan into another operation.
  const mode = retry?.kind ?? (group ? "pick" : view);
  const lock = busy ? "Сохраняем операцию" : retry ? "Сначала повторите запрос" : group ? "Сначала завершите заказ" : undefined;
  const storageKey="warehouse-stock-pending:"+actor;
  const groupKey="warehouse-stock-order:"+actor;
  function saveGroup(next:typeof group) {
    if (next) sessionStorage.setItem(groupKey,JSON.stringify(next));
    else sessionStorage.removeItem(groupKey);
    setGroup(next);
  }
  useEffect(()=>{
    // Browsing balances and history must not interrupt or take over a scan.
    if (view === "overview" || view === "history") return;
    try {
      const saved=sessionStorage.getItem(groupKey);
      if (saved) {
        const order=JSON.parse(saved);
        if (typeof order.id==="string" && Array.isArray(order.scans)) setGroup(order);
      }
      const serialized=sessionStorage.getItem(storageKey);
      if (serialized) {
        const pending=JSON.parse(serialized) as Pending;
        if (typeof pending?.kind==="string" && Object.hasOwn(operations, pending.kind)) {
          setRetry(pending);
          setNotice("Остался запрос без подтверждения. Повторите его, чтобы узнать результат.");
        }
      }
    } catch {setNotice("Хранилище вкладки недоступно.");}
    setRestored(true);
  },[storageKey,groupKey,view]);
  useEffect(()=>{
    if (restored && view !== mode) router.replace(inventoryHref(mode));
  },[restored, view, mode, router]);
  useEffect(()=>{
    if (restored && !retry && (mode==="pick" || mode==="return")) scanner.current?.focus({preventScroll:true});
  },[restored, mode, retry]);
  const missing=lines.reduce((n,l)=>n+Math.max(0,l.quantity-l.codes.length),0);
  async function send(request:Pending) {
    if (locked.current) return;
    locked.current=true;setBusy(true);setError(false);setNotice("Сохраняем…");setLast(null);
    const hold=()=>{setRetry(request);setError(true);setNotice("Связь прервалась. Повторите запрос для подтверждения.");};
    try {
      sessionStorage.setItem(storageKey,JSON.stringify(request));
      const answer=await moveUnits(request);
      if ("error" in answer && answer.retry) {hold();return;}
      if (!("error" in answer) && request.kind==="pick" && group && request.data.orderId===group.id && !group.scans.includes(request.id)) {
        saveGroup({...group,scans:[...group.scans,request.id]});
      }
      sessionStorage.removeItem(storageKey);setRetry(null);
      if ("error" in answer) {setNotice(answer.error);setError(true);return;}
      const r=answer.result;
      setLast(r);
      setNotice(request.kind==="pick" ? "Собрано · "+r.details : request.kind==="return" ?
        "На полке · "+r.details : "Принято на склад: "+r.moved+" шт.");
      if (request.kind==="receive" || request.kind==="return_list") {
        setLines([blankLine()]);setBatchName("");setMissingOK(false);setFormKey(k=>k+1);
      }
      window.dispatchEvent(new Event("warehouse:stock-changed"));
      try { localStorage.setItem("warehouse:stock-changed",r.id); } catch { /* Polling also refreshes other tabs. */ }
      router.refresh();
    } catch {hold();}
    finally {locked.current=false;setBusy(false);requestAnimationFrame(()=>scanner.current?.focus());}
  }
  function submitScan(e:React.FormEvent) {
    e.preventDefault();
    const raw=scanner.current?.value.trim() ?? "";
    if (!raw || !restored || retry || (mode!=="pick" && mode!=="return")) return;
    if (locked.current) {setNotice("Предыдущий скан сохраняется. Этот код остался в поле, нажмите Enter ещё раз.");return;}
    if (scanner.current) scanner.current.value="";
    const code=normalizeUnitCode(raw);
    if (code===sampleUnitCode) {setError(false);setNotice("Пробная этикетка считана. Остатки прежние.");setLast(null);return;}
    if (!code) {setError(true);setNotice("Нужен складской QR с KK- и 12 цифрами.");return;}
    const id=crypto.randomUUID();
    void send(mode==="pick" ? {id,kind:mode,data:{code,orderId:group?.id ?? id}} : {id,kind:mode,data:{code}});
  }
  function submitList(e:React.FormEvent) {
    e.preventDefault();
    if (mode!=="receive" && mode!=="return_list") return;
    const entries=lines.map(({product,size,color,quantity,codes})=>({product,size,color:color.trim(),quantity,codes}));
    const codes=entries.flatMap(l=>l.codes);
    if (entries.some(l=>l.codes.length>l.quantity) || codes.some(c=>!stockCode.safeParse(c).success) || !uniqueUnitCodes(codes)) {
      setError(true);setNotice("Проверьте считывания: QR должны быть уникальными и соответствовать количеству.");return;
    }
    if (mode==="receive") {
      const name=batchName.trim();
      void send({id:crypto.randomUUID(),kind:mode,data:{lines:entries,...(name ? {batchName:name} : {})}});
    } else {
      void send({id:crypto.randomUUID(),kind:mode,data:{lines:entries}});
    }
  }
  const remaining=totals.reduce((sum,t)=>sum+Number(t.available),0);
  return <>
    <WarehouseNav name={name} access={admin ? "admin" : "picking"} inventory={mode} lock={lock} />
    <main className="stock-page">
    <h1>{inventoryViews[mode]}</h1>
    <div className="stock-metrics"><div><span>На полке</span><strong>{remaining.toLocaleString("ru-RU")} <small>шт.</small></strong></div>
      <div><span>{admin ? "Собрано сегодня" : "Я собрал сегодня"}</span><strong>{today} <small>шт.</small></strong></div></div>
    {mode!=="overview" && mode!=="history" && <section className="card stock-card">
      {mode==="pick" && <div className="stock-order-mode">
        <div><strong>{group ? "Сборка одного заказа" : "Одна вещь в заказе"}</strong>
          <small>{group ? "В заказе учтено: "+group.scans.length+" шт. Сканируйте следующую вещь или завершите заказ." : "Один QR вещи добавляет один заказ."}</small></div>
        <button type="button" className="secondary" disabled={!restored || busy || !!retry} onClick={()=>{
          try {
            saveGroup(group ? null : {id:crypto.randomUUID(),scans:[]});
            setNotice(group?.scans.length ? "Заказ завершён. Можно сканировать следующую посылку." : "");
            setError(false);scanner.current?.focus();
          } catch {setError(true);setNotice("Не удалось сохранить режим сборки в этой вкладке.");}
        }}>{group ? "Завершить заказ" : "Несколько вещей в заказе"}</button></div>}
      {mode!=="receive" && <p>Для работы в этом окне выберите «QR через сайт» в сканер-агенте. После ручной работы вернитесь к «Сборке».</p>}
      {!restored || mode!==view ? <p role="status">Восстанавливаем операцию…</p> :
      retry ? <button className="primary" disabled={busy} onClick={()=>void send(retry)}>Повторить запрос</button> :
        (mode==="pick" || mode==="return") ? <form onSubmit={submitScan}><div className="stock-fields scan-fields">
          <label>{mode==="pick" ? "QR вещи для сборки" : "QR вещи, готовой вернуться на полку"}
          <input key={mode} ref={scanner} autoComplete="off" placeholder="KK-…" spellCheck={false}/></label>
          <button className="primary" disabled={busy}>{mode==="pick" ? "Собрать" : "Вернуть на полку"}</button></div></form> :
        <form key={formKey} onSubmit={submitList}><fieldset disabled={busy} className="stock-form">
          {mode==="receive" && <label>Название партии (по желанию)<input maxLength={120} value={batchName}
            placeholder="Например, Альпаки · поставка 9 декабря" onChange={e=>setBatchName(e.target.value)}/></label>}
          {mode==="return_list" && <VoiceDraft products={products} onAdd={rows=>{
            setLines(prev=>prev.length===1 && !prev[0].product && !prev[0].heard && !prev[0].color && !prev[0].size && !prev[0].codes.length ? rows : [...prev,...rows]);
            setMissingOK(false);
          }}/>}
          {lines.map((l,i)=><div key={i}><LineFields products={products} returns={mode==="return_list"} line={l}
            update={patch=>{setLines(prev=>prev.map((r,j)=>i===j ? {...r,...patch} : r));setMissingOK(false);}}/>
            {lines.length>1 && <button type="button" className="stock-link" onClick={()=>{setLines(prev=>prev.filter((_,j)=>i!==j));setMissingOK(false);setFormKey(k=>k+1);}}>Убрать строку</button>}</div>)}
          <div className="stock-buttons"><button type="button" className="secondary" disabled={lines.length>=50} onClick={()=>setLines(prev=>[...prev,blankLine()])}>Добавить позицию</button></div>
          {mode==="return_list" && missing>0 && <label className="stock-check"><input type="checkbox" required checked={missingOK} onChange={e=>setMissingOK(e.target.checked)}/>
            Подтверждаю: {missing} шт. без старой этикетки. Выпустить для них новые QR.</label>}
          <div><button className="primary" disabled={busy}>Подтвердить приёмку · {lines.reduce((n,l)=>n+l.quantity,0)} шт.</button></div>
        </fieldset></form>}
      <div aria-live="polite" role="status" className={isError?"stock-error":"stock-notice"}>{notice}
        {last && last.labels>0 && <Link href={"/inventory/labels/"+last.id}>Открыть этикетки ({last.labels})</Link>}</div>
    </section>}
    {mode==="overview" && <>
    <section className="card stock-card"><div className="stock-heading"><h2>Последние партии</h2><Link href="/inventory/batches">Все партии и поиск →</Link></div>
      {batchError ? <p role="alert">Не удалось загрузить список партий. Обновите страницу.</p> :
        batches.length ? <BatchList batches={batches}/> : <p>Пока нет партий с этикетками.</p>}
      <Link href="/inventory/labels/sample">Напечатать пробную этикетку</Link></section>
    <StockBalanceBoard editable={admin} initial={buildBalanceSheet(products,totals)}/>
    </>}
    {mode==="history" && <section className="card stock-card">
      {!history.length && <p>Операций пока нет.</p>}
      {history.map(h=><p key={h.id}>{h.time} · {h.kind==="adjust" ? `Пересчёт · ${h.result.details} · ${h.result.before ?? "н/д"} → ${h.result.after}` : `${operations[h.kind]} · ${h.result.moved}`} шт.{h.result.voided ? ` · погашено QR: ${h.result.voided}` : ""} · {h.actor_name}</p>)}</section>}
    </main>
  </>;
}
