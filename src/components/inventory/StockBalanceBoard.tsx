"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BalanceEditor, type EditCell } from "./BalanceEditor";
import type { MoveResult } from "@/lib/inventory";
import { labelSizeNumber } from "@/lib/stock-label";
import { colorKey, type BalanceCell, type BalanceSheet } from "@/lib/stock-balance";
import styles from "./StockBalanceBoard.module.css";

const intervalMs = 5000;
function cellText(cell:BalanceCell) {
  if (typeof cell === "number") return cell;
  if (cell === "yes") return "Есть";
  if (cell === "no") return "Нет";
  return cell === "unknown" ? "н/д" : "·";
}

export function StockBalanceBoard({initial,editable=false}:{initial:BalanceSheet|null;editable?:boolean}) {
  const router=useRouter();
  const [editing,setEditing]=useState<EditCell|null>(null);
  const [saved,setSaved]=useState<MoveResult|null>(null);
  const [sheet,setSheet] = useState(initial);
  const [error,setError] = useState(initial ? "" : "Не удалось загрузить таблицу.");
  const [search,setSearch] = useState("");
  const [positiveOnly,setPositiveOnly] = useState(false);
  const refresh = useRef<()=>void>(()=>{});
  useEffect(()=>{
    let stopped=false, waiting=false, again=false;
    const controller = new AbortController();
    async function update() {
      if (document.hidden || stopped) return;
      if (waiting) {again=true; return;}
      waiting=true;
      try {
        const response = await fetch("/api/availability/balances",{cache:"no-store",signal:controller.signal});
        if (stopped) return;
        if (response.status===401) {
          setSheet(null); setError("Сеанс завершён. Войдите в Warehouse ещё раз."); return;
        }
        if (!response.ok) throw new Error();
        const next:BalanceSheet = await response.json();
        if (!stopped) {setSheet(next); setError("");}
      } catch {
        if (!stopped) setError("Не удалось обновить таблицу. Проверьте соединение.");
      } finally {
        waiting=false;
        if (again && !stopped) {again=false; void update();}
      }
    }
    refresh.current=()=>void update();
    const timer=window.setInterval(refresh.current,intervalMs);
    window.addEventListener("focus",refresh.current);
    window.addEventListener("online",refresh.current);
    document.addEventListener("visibilitychange",refresh.current);
    window.addEventListener("storage",onChange);
    window.addEventListener("warehouse:stock-changed",refresh.current);
    function onChange(e:StorageEvent) {if(e.key==="warehouse:stock-changed") void update();}
    void update();
    const handler=refresh.current;
    return ()=>{
      stopped=true;controller.abort();window.clearInterval(timer);
      document.removeEventListener("visibilitychange",handler);
      window.removeEventListener("focus",handler);window.removeEventListener("online",handler);
      window.removeEventListener("storage",onChange);window.removeEventListener("warehouse:stock-changed",handler);
    };
  },[]);
  const words=colorKey(search).split(/\s+/).filter(Boolean);
  const visible=sheet?.rows.filter(row=>(!positiveOnly || (row.counted ?? 0)>0) &&
    words.every(w=>colorKey(row.model+" "+row.color).includes(w))) ?? [];
  const scarfRows=sheet?.scarves.rows.filter(row=>(!positiveOnly || (row.counted ?? 0)>0) &&
    words.every(w=>colorKey(row.model).includes(w) || sheet.scarves.colors.some((color,i)=>{
      const cell=row.cells[i];
      return (positiveOnly ? typeof cell==="number" && cell>0 : cell!=="unknown") && colorKey(color).includes(w);
    }))) ?? [];
  function open(cell:EditCell) {setSaved(null);setEditing(cell);}
  function renderCell(c:BalanceCell,target:EditCell,model:string) {
    const classes=typeof c==="number" ? c>0 ? styles.positive : styles.zero : c==="yes" ? styles.yes : styles.muted;
    return <td key={target.scarf ? target.color : target.size} className={classes}>{editable ?
      <button type="button" className={styles.cell} onClick={()=>open(target)}
        aria-label={`Изменить остаток: ${model}, ${target.color || "выбрать цвет"}${target.scarf ? "" : ", "+target.size}`}>{cellText(c)}</button> : cellText(c)}</td>;
  }
  function added(scarf:boolean) {
    const first=scarf ? sheet?.scarves.rows[0] : sheet?.rows[0];
    if (first) open({scarf,productId:first.productId,color:"",size:scarf?"1":sheet!.sizes[0],expected:null,add:true});
  }
  function confirmed(r:MoveResult) {
    setEditing(null);setSaved(r);refresh.current();router.refresh();
    try {localStorage.setItem("warehouse:stock-changed",r.id);} catch { /* Other devices poll. */ }
  }
  return <section className={styles.board} aria-label="Таблица наличия">
    <div className={styles.toolbar}><h2>Таблица наличия</h2>
      <label><span className="visually-hidden">Поиск по модели или цвету</span>
      <input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Найти модель или цвет"/></label>
      <label className={styles.stockFilter}><input type="checkbox" checked={positiveOnly} onChange={e=>setPositiveOnly(e.target.checked)}/>Только с остатком больше 0</label></div>
    {error && <div role="alert" className={styles.warning}>{error} <button type="button" className="secondary" onClick={()=>refresh.current()}>Обновить</button></div>}
    {sheet && <>
      <p className={styles.legend}>Числа в ячейках показывают остаток в штуках. «Есть» и «Нет» взяты из карточки товара. «н/д» означает, что данных нет, а точка обозначает размер вне ряда модели.{editable && " Нажмите на ячейку, чтобы ввести количество."}</p>
      {saved && <p role="status" className={styles.saved}>Сохранено · {saved.details} · {saved.before ?? "н/д"} → {saved.after} шт. {Boolean(saved.voided) && `Погашено QR: ${saved.voided}. `}{Boolean(saved.unidentified) && `Без номера: ${saved.unidentified}. `}{saved.labels>0 && <Link href={"/inventory/labels/"+saved.id}>Напечатать новые QR ({saved.labels})</Link>}</p>}
      <div className={styles.categoryHeading}><h2>Одежда по размерам</h2>{editable &&
        <button className="secondary" type="button" disabled={!sheet.rows.length} onClick={()=>added(false)}>Добавить цвет одежды</button>}</div>
      <p className={styles.sizeHint}>Под размером указан номер на наклейке.</p>
      <div className={styles.scroller} tabIndex={0} role="region" aria-label="Одежда по размерам"><table>
        <caption className="visually-hidden">Остатки одежды</caption>
        <thead><tr><th scope="col">Модель</th><th scope="col">Цвет</th>{sheet.sizes.map(s=>{
          const number=labelSizeNumber(s);
          return <th key={s} scope="col">{s}{number!==null && <small className={styles.labelNumber}>№ {number}</small>}</th>;
        })}<th scope="col">Всего, шт.</th></tr></thead>
        <tbody>{visible.map(row=><tr key={row.key}><th scope="row">{row.model}</th><td>{row.color}</td>
          {row.cells.map((c,i)=>renderCell(c,{scarf:false,productId:row.productId,color:row.variantColor,size:sheet.sizes[i],expected:typeof c==="number" ? c : null},row.model))}
          <td className={styles.total}>{row.counted ?? "н/д"}</td></tr>)}</tbody></table></div>
      {!visible.length && <p>{positiveOnly ? "По фильтру нет одежды с положительным остатком." : search ? "Одежда по запросу не найдена." : "В каталоге пока нет одежды."}</p>}
      <div className={styles.categoryHeading}><h2>Шарфы по цветам</h2>{editable &&
        <button type="button" className="secondary" disabled={!sheet.scarves.rows.length} onClick={()=>added(true)}>Добавить цвет шарфа</button>}</div>
      <div className={styles.scroller} tabIndex={0} role="region" aria-label="Шарфы по цветам"><table>
        <caption className="visually-hidden">Остатки шарфов</caption><thead><tr><th scope="col">Модель</th>
          {sheet.scarves.colors.map(c=><th key={c} scope="col">{c}</th>)}<th scope="col">Всего, шт.</th></tr></thead>
        <tbody>{scarfRows.map(row=><tr key={row.productId}><th scope="row">{row.model}</th>
          {row.cells.map((c,i)=>renderCell(c,{scarf:true,productId:row.productId,color:sheet.scarves.colors[i],size:"1",expected:typeof c==="number" ? c : null},row.model))}
          <td className={styles.total}>{row.counted ?? "н/д"}</td></tr>)}</tbody></table></div>
      {!scarfRows.length && <p>{positiveOnly ? "По фильтру нет шарфов с положительным остатком." : search ? "Шарфы по запросу не найдены." : "В каталоге пока нет шарфов."}</p>}
      {editable && editing && <BalanceEditor cell={editing} sheet={sheet} onClose={()=>setEditing(null)} onSaved={confirmed} onConflict={()=>refresh.current()}/>}
    </>}
  </section>;
}
