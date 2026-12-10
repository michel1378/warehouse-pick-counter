"use client";
import "@/app/warehouse-type.css";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BalanceEditor, type EditCell } from "./BalanceEditor";
import type { MoveResult } from "@/lib/inventory";
import { labelProductName, labelSizeNumber } from "@/lib/stock-label";
import { colorKey, type BalanceCell, type BalanceRow, type BalanceSheet } from "@/lib/stock-balance";
import styles from "./StockBalanceBoard.module.css";

const intervalMs = 5000;
function cellText(cell:BalanceCell) {
  if (typeof cell === "number") return cell;
  if (cell === "yes") return "Есть";
  if (cell === "no") return "Нет";
  return cell === "unknown" ? "–" : "·";
}

const swatches: Record<string,string> = {
  "белый":"#fff", "черный":"#25282b", "серый":"#95999d", "темно-серый":"#54575b",
  "бежевый":"#d6bd98", "коричневый":"#845c43", "зеленый":"#647e60"
};
function ColorName({name}:{name:string}) {
  const shade=swatches[colorKey(name)];
  return <span className={styles.colorName}>{shade && <i aria-hidden="true" style={{background:shade}}/>}{name}</span>;
}
function cellHint(cell:BalanceCell) {
  if(typeof cell==="number") return `${cell} шт.`;
  if(cell==="yes") return "Есть по карточке, количество не пересчитано";
  if(cell==="no") return "Нет по карточке, количество не пересчитано";
  return cell===null ? "Вне размерного ряда" : "Ещё не считали";
}
export function StockBalanceBoard({initial,editable=false}:{initial:BalanceSheet|null;editable?:boolean}) {
  const router=useRouter();
  const [editing,setEditing]=useState<EditCell|null>(null);
  const [saved,setSaved]=useState<MoveResult|null>(null);
  const [sheet,setSheet] = useState(initial);
  const [error,setError] = useState(initial ? "" : "Не удалось загрузить таблицу.");
  const [search,setSearch] = useState("");
  const [group,setGroup]=useState<"all"|"clothing"|"accessories">("all");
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
  const models=new Map<string,BalanceRow[]>();
  for (const row of visible) {
    const rows=models.get(row.productId);
    if(rows) rows.push(row); else models.set(row.productId,[row]);
  }
  // Keep models with named colors ahead of catalog entries still waiting for a palette.
  const clothingGroups=Array.from(models).sort(([,a],[,b])=>Number(!!b[0].variantColor)-Number(!!a[0].variantColor));
  const accessories=sheet?.scarves.rows.flatMap(row=>{
    const colors=sheet.scarves.colors.flatMap((name,i)=>{
      const cell=row.cells[i];
      if(cell===null || (positiveOnly && !(typeof cell==="number" && cell>0))) return [];
      return words.every(w=>colorKey(row.model+" "+name).includes(w)) ? [{name,cell}] : [];
    });
    if(colors.length || (!positiveOnly && row.cells.every(c=>c===null) && words.every(w=>colorKey(row.model).includes(w)))) return [{row,colors}];
    return [];
  }).sort((a,b)=>Number(b.colors.length>0)-Number(a.colors.length>0)) ?? [];
  function open(cell:EditCell) {setSaved(null);setEditing(cell);}
  function renderCell(c:BalanceCell,target:EditCell,model:string) {
    const classes=typeof c==="number" ? c>0 ? styles.positive : styles.zero : c==="yes" ? styles.yes : styles.muted;
    return <td key={target.scarf ? target.color : target.size} className={classes} title={cellHint(c)}>{editable ?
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
      <label className={styles.search}><span className="visually-hidden">Поиск по модели или цвету</span>
      <input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Найти модель или цвет"/></label></div>
    <div className={styles.filters}><div role="group" aria-label="Категории товаров" className={styles.switcher}>
      {([["all","Всё"],["clothing","Одежда"],["accessories","Шарфы и шапки"]] as const).map(([key,title])=>
        <button type="button" key={key} aria-pressed={group===key} onClick={()=>setGroup(key)}>{title}</button>)}</div>
      <label className={styles.stockFilter}><input type="checkbox" checked={positiveOnly} onChange={e=>setPositiveOnly(e.target.checked)}/>Только с остатком больше 0</label></div>
    {error && <div role="alert" className={styles.warning}>{error} <button type="button" className="secondary" onClick={()=>refresh.current()}>Обновить</button></div>}
    {sheet && <>
      <p className={styles.legend}><b>–</b> ещё не считали <span>·</span> <b>0</b> пересчитано, на полке пусто <span>·</span> «Есть» и «Нет» по карточке товара.{editable && " Нажмите на ячейку, чтобы ввести количество."}</p>
      {saved && <p role="status" className={styles.saved}>Сохранено · {saved.details} · {saved.before ?? "н/д"} → {saved.after} шт. {Boolean(saved.voided) && `Погашено QR: ${saved.voided}. `}{Boolean(saved.unidentified) && `Без номера: ${saved.unidentified}. `}{saved.labels>0 && <Link href={"/inventory/labels/"+saved.id}>Напечатать новые QR ({saved.labels})</Link>}</p>}
      {group!=="accessories" && <section aria-label="Одежда по размерам" className={styles.section}>
        <div className={styles.categoryHeading}><div><h2>Одежда по размерам</h2>
          <p>Под размером указан номер на этикетке.</p></div>{editable &&
          <button type="button" className="secondary" disabled={!sheet.rows.length} onClick={()=>added(false)}>Добавить цвет одежды</button>}</div>
        <div className={styles.models}>{clothingGroups.map(([id,rows])=>{
          const name=labelProductName(rows[0].model);
          const columns=sheet.sizes.map((size,i)=>({size,i})).filter(({i})=>rows.some(r=>r.cells[i]!==null));
          return <article key={id} className={styles.model}><h3>{name}</h3>
            <div className={styles.scroller} tabIndex={0} role="region" aria-label={name}><table>
              <caption className="visually-hidden">{name}, остатки по цветам и размерам</caption>
              <thead><tr><th scope="col">Цвет</th>{columns.map(({size})=>{
                const number=labelSizeNumber(size);
                return <th scope="col" key={size}>{size}{number!==null && <small className={styles.labelNumber}>№ {number}</small>}</th>;
              })}<th scope="col" title="Сумма пересчитанных размеров">Учтено</th></tr></thead>
              <tbody>{rows.map(row=><tr key={row.key}><th scope="row"><ColorName name={row.color}/></th>
                {columns.map(({i,size})=>renderCell(row.cells[i],{scarf:false,productId:id,color:row.variantColor,size,expected:typeof row.cells[i]==="number" ? row.cells[i] : null},row.model))}
                <td className={styles.total}>{row.counted ?? "–"}</td></tr>)}</tbody>
            </table></div></article>;
        })}</div>
        {!models.size && <p className={styles.empty}>{search || positiveOnly ? "По этим условиям одежды нет." : "В каталоге пока нет одежды."}</p>}
      </section>}
      {group!=="clothing" && <section aria-label="Шарфы и шапки по цветам" className={styles.section}>
        <div className={styles.categoryHeading}><h2>Шарфы и шапки по цветам</h2>{editable &&
          <button type="button" className="secondary" disabled={!sheet.scarves.rows.length} onClick={()=>added(true)}>Добавить цвет аксессуара</button>}</div>
        <div className={styles.models}>{accessories.map(({row,colors})=><article className={styles.model} key={row.productId}>
          <h3>{row.model}</h3><div className={styles.colors}>{colors.map(({name,cell})=>{
            const content=<><ColorName name={name}/><b>{cellText(cell)}</b></>;
            return editable ? <button className={styles.chip} type="button" title={cellHint(cell)} key={name}
              aria-label={`Изменить остаток: ${row.model}, ${name}`}
              onClick={()=>open({scarf:true,productId:row.productId,color:name,size:"1",expected:typeof cell==="number" ? cell : null})}>{content}</button> :
              <span className={styles.chip} key={name} title={cellHint(cell)}>{content}</span>;
          })}{!colors.length && <span className={styles.muted}>Цвета пока не указаны</span>}</div>
          {row.counted!==null && <div className={styles.accessoryTotal}>Учтено по модели <b>{row.counted} шт.</b></div>}
        </article>)}</div>
        {!accessories.length && <p className={styles.empty}>{search || positiveOnly ? "По этим условиям шарфов и шапок нет." : "В каталоге пока нет шарфов и шапок."}</p>}
      </section>}
      {editable && editing && <BalanceEditor cell={editing} sheet={sheet} onClose={()=>setEditing(null)} onSaved={confirmed} onConflict={()=>refresh.current()}/>}
    </>}
  </section>;
}
