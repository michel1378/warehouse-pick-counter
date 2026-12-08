"use client";
import { useEffect, useRef, useState } from "react";
import type { BalanceCell, BalanceSheet } from "@/lib/stock-balance";
import styles from "./StockBalanceBoard.module.css";

const intervalMs = 5000;
function cellText(cell:BalanceCell) {
  if (typeof cell === "number") return cell;
  if (cell === "yes") return "Есть";
  if (cell === "no") return "Нет";
  return cell === "unknown" ? "н/д" : "·";
}

export function StockBalanceBoard({initial}:{initial:BalanceSheet|null}) {
  const [sheet,setSheet] = useState(initial);
  const [error,setError] = useState(initial ? "" : "Не удалось загрузить таблицу.");
  const [search,setSearch] = useState("");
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
  const words=search.toLocaleLowerCase("ru").trim().split(/\s+/).filter(Boolean);
  const visible=sheet?.rows.filter(row=>words.every(w=>(row.model+" "+row.color).toLocaleLowerCase("ru").includes(w))) ?? [];
  return <section className={styles.board} aria-label="Таблица наличия">
    <div className={styles.toolbar}><h2>Остатки по размерам</h2>
      <label><span className="visually-hidden">Поиск по модели или цвету</span>
      <input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Найти модель или цвет"/></label></div>
    {error && <div role="alert" className={styles.warning}>{error} <button type="button" className="secondary" onClick={()=>refresh.current()}>Обновить</button></div>}
    {sheet && <>
      <p className={styles.legend}>Число в ячейке показывает остаток по QR в штуках. «Есть» и «Нет» взяты из карточки товара. «н/д» означает, что данных пока нет. Точка обозначает размер вне ряда модели.</p>
      <div className={styles.scroller} tabIndex={0} role="region" aria-label="Остатки на складе по моделям и цветам"><table>
        <caption className="visually-hidden">Таблица наличия по моделям, цветам и размерам</caption>
        <thead><tr><th scope="col">Модель</th><th scope="col">Цвет</th>{sheet.sizes.map(s=><th key={s} scope="col">{s}</th>)}<th scope="col">Всего по QR</th></tr></thead>
        <tbody>{visible.map(row=><tr key={row.key}><th scope="row">{row.model}</th><td>{row.color}</td>
          {row.cells.map((c,i)=><td key={sheet.sizes[i]} className={typeof c==="number" ? c>0 ? styles.positive : styles.zero : c==="yes" ? styles.yes : styles.muted}>{cellText(c)}</td>)}
          <td className={styles.total}>{row.counted ?? "н/д"}</td></tr>)}</tbody></table></div>
      {!visible.length && <p>{search ? "По запросу ничего не найдено." : "В каталоге пока нет активных моделей."}</p>}
    </>}
  </section>;
}
