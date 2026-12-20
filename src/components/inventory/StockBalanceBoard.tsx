"use client";
import "@/app/warehouse-type.css";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AvailabilityCatalog } from "@/components/AvailabilityCatalog";
import { BalanceEditor, type EditCell } from "./BalanceEditor";
import type { MoveResult } from "@/lib/inventory";
import { normalizeSize } from "@/lib/sizes";
import { labelProductName, labelSizeNumber } from "@/lib/stock-label";
import { colorKey, type BalanceCell, type BalanceRow, type BalanceSheet } from "@/lib/stock-balance";
import styles from "./StockBalanceBoard.module.css";

const intervalMs = 5000;
type StockFilter = "all"|"positive"|"empty"|"uncounted";
function matches(cell:BalanceCell, filter:StockFilter) {
  if(cell===null) return false;
  if(filter==="positive") return typeof cell==="number" && cell>0;
  if(filter==="empty") return cell===0;
  if(filter==="uncounted") return typeof cell!=="number";
  return true;
}
function cellText(cell:BalanceCell) {
  if(typeof cell==="number") return cell;
  if(cell==="yes" || cell==="no") return <>{cell==="yes" ? "Есть" : "Нет"}<small className={styles.source}>по карточке</small></>;
  return "–";
}
function amount(cells:BalanceCell[]) {
  const values=cells.filter((c):c is number=>typeof c==="number");
  return values.length ? values.reduce((a,b)=>a+b,0) : null;
}

const swatches: Record<string,string> = {
  "белый":"#fff", "черный":"#25282b", "серый":"#95999d", "темно-серый":"#54575b",
  "бежевый":"#d6bd98", "коричневый":"#845c43", "зеленый":"#647e60",
  "абрикосовый":"#f2d3ac", "светло-серый":"#cdd0d3", "светлый":"#ede6dc"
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
export function StockBalanceBoard({initial,editable=false,showCatalog=false}:{initial:BalanceSheet|null;editable?:boolean;showCatalog?:boolean}) {
  const router=useRouter();
  const [editing,setEditing]=useState<EditCell|null>(null);
  const [saved,setSaved]=useState<MoveResult|null>(null);
  const [sheet,setSheet] = useState(initial);
  const [error,setError] = useState(initial ? "" : "Не удалось загрузить таблицу.");
  const [search,setSearch] = useState("");
  const [group,setGroup]=useState<"all"|"clothing"|"accessories">("all");
  const [filter,setFilter]=useState<StockFilter>("all");
  const [size,setSize]=useState("");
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
  const tokens=colorKey(search).split(/\s+/).filter(Boolean);
  const searchSizes=new Set(group==="accessories" ? [] : tokens.map(normalizeSize).filter(s=>sheet?.sizes.includes(s)));
  const words=tokens.filter(w=>!searchSizes.has(normalizeSize(w)));
  const selectedSize=group==="accessories" ? "" : size;
  const columns=(sheet?.sizes ?? []).map((name,i)=>({name,i})).filter(c=>(!selectedSize || c.name===selectedSize) && (!searchSizes.size || searchSizes.has(c.name)));
  const models=new Map<string,BalanceRow[]>();
  for (const row of sheet?.rows ?? []) {
    if(!words.every(w=>colorKey(row.model+" "+row.color).includes(w)) || !columns.some(c=>matches(row.cells[c.i],filter))) continue;
    const rows=models.get(row.productId) ?? [];
    rows.push(row);models.set(row.productId,rows);
  }
  const clothingGroups=Array.from(models).sort(([,a],[,b])=>Number(!!b[0].variantColor)-Number(!!a[0].variantColor));
  const accessories=sheet?.scarves.rows.flatMap(row=>{
    const colors=sheet.scarves.colors.flatMap((name,i)=>{
      const cell=row.cells[i];
      return matches(cell,filter) && words.every(w=>colorKey(row.model+" "+name).includes(w)) ? [{name,cell}] : [];
    });
    if(colors.length || (filter==="all" && row.cells.every(c=>c===null) && words.every(w=>colorKey(row.model).includes(w)))) return [{row,colors}];
    return [];
  }) ?? [];
  const showClothes=group!=="accessories",showAccessories=group!=="clothing" && !selectedSize && !searchSizes.size;
  const filteredCells:BalanceCell[]=[];
  if(showClothes) for(const rows of models.values()) for(const row of rows) for(const c of columns) {
    if(matches(row.cells[c.i],filter)) filteredCells.push(row.cells[c.i]);
  }
  if(showAccessories) for(const a of accessories) for(const c of a.colors) filteredCells.push(c.cell);
  const counted=amount(filteredCells);
  const unknown=filteredCells.filter(c=>typeof c!=="number").length;
  function reset() {setFilter("all");setSearch("");setSize("");setGroup("all");}
  function modelName(id:string,name:string) {
    const hash="#product-"+id;
    return <a className={styles.itemName} href={(showCatalog ? "" : editable ? "/admin/availability" : "/availability")+hash}
      onClick={e=>{if(showCatalog && window.location.hash===hash && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault(); window.dispatchEvent(new Event("warehouse:open-product"));
      }}} title="Открыть карточку товара">{sheet?.photoRoutes?.[id] &&
      <img src={sheet.photoRoutes[id]} alt="" loading="lazy" width={44} height={50}/>}<b>{labelProductName(name)}</b></a>;
  }
  function open(cell:EditCell) {setSaved(null);setEditing(cell);}
  function renderCell(c:BalanceCell,target:EditCell,model:string) {
    if(!matches(c,filter)) return <td key={target.size} className={styles.outside} title={c===null ? "Такого размера у модели нет" : "Вне выбранного фильтра"}/>;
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
  function clothingTable(groups:typeof clothingGroups, shared:boolean) {
    const cols=columns.filter(c=>groups.some(([,rows])=>rows.some(r=>matches(r.cells[c.i],filter))));
    return <div className={styles.scroller} tabIndex={0} role="region" aria-label={shared ? "Сравнение моделей" : groups[0][1][0].model}><table>
      <thead><tr>{shared && <th scope="col">Модель</th>}<th scope="col">Цвет</th>{cols.map(c=><th key={c.name} scope="col">{c.name}
        {labelSizeNumber(c.name)!==null && <small className={styles.labelNumber}>№ {labelSizeNumber(c.name)}</small>}</th>)}<th scope="col">Учтено</th></tr></thead>
      {groups.map(([id,rows])=><tbody key={id}>{rows.map((row,index)=>{
        const total=amount(cols.map(c=>row.cells[c.i]).filter(v=>matches(v,filter)));
        return <tr key={row.key}>{shared && index===0 && <th className={styles.modelColumn} scope="rowgroup" rowSpan={rows.length}>{modelName(id,row.model)}</th>}
          <th scope="row" className={styles.shade}><ColorName name={row.color}/></th>
          {cols.map(({i,name})=>renderCell(row.cells[i],{scarf:false,productId:id,color:row.variantColor,size:name,expected:typeof row.cells[i]==="number" ? row.cells[i] : null},row.model))}
          <td className={styles.total}>{total ?? "–"}</td></tr>;
      })}</tbody>)}</table></div>;
  }
  return <><section className={styles.board} aria-label="Таблица наличия" id="stock-table">
    <div className={styles.toolbar}><div><h2>Остатки на складе</h2><p>{editable ? "Нажмите на количество или прочерк, чтобы внести результат пересчёта." : "Найдите модель и цвет, затем посмотрите количество в столбце нужного размера."}</p></div>
      {sheet && <div className={styles.summary}><small>Учтено в выборке</small><strong>{counted===null ? "Нет пересчёта" : counted.toLocaleString("ru")+" шт."}</strong>
      {unknown>0 && <small>Вариантов без пересчёта: {unknown}</small>}</div>}</div>
    <div className={styles.filters}><div role="group" aria-label="Категории товаров" className={styles.switcher}>
      {([["all","Всё"],["clothing","Одежда"],["accessories","Шарфы и шапки"]] as const).map(([key,title])=>
        <button type="button" key={key} aria-pressed={group===key} onClick={()=>{setGroup(key);if(key!=="clothing") setSize("");}}>{title}</button>)}</div></div>
    <div className={styles.tools}><label className={styles.search}>Поиск по товару<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Например, альпака XL"/></label>
      {group!=="accessories" && <label>Размер<select aria-label="Размер" value={size} onChange={e=>{setSize(e.target.value);if(e.target.value) setGroup("clothing");}}><option value="">Все размеры</option>{sheet?.sizes.map(s=><option key={s}>{s}</option>)}</select></label>}
      <label>Остаток<select aria-label="Остаток" value={filter} onChange={e=>setFilter(e.target.value as StockFilter)}><option value="all">Любой остаток</option><option value="positive">Есть на полке</option><option value="empty">На полке пусто</option><option value="uncounted">Ещё не считали</option></select></label>
      {(search || size || filter!=="all" || group!=="all") && <button type="button" onClick={reset}>Сбросить</button>}</div>
    {error && <div role="alert" className={styles.warning}>{error} <button type="button" className="secondary" onClick={()=>refresh.current()}>Обновить</button></div>}
    {sheet && <>
      <div className={styles.key}><span>Количество указано в штуках</span><span><b>0</b> на полке пусто</span><span><b>–</b> ещё не считали</span></div>
      {saved && <p role="status" className={styles.saved}>Сохранено · {saved.details} · {saved.before ?? "н/д"} → {saved.after} шт. {Boolean(saved.voided) && `Погашено QR: ${saved.voided}. `}{Boolean(saved.unidentified) && `Без номера: ${saved.unidentified}. `}{saved.labels>0 && <Link href={"/inventory/labels/"+saved.id}>Напечатать новые QR ({saved.labels})</Link>}</p>}
      {showClothes && <section aria-label="Одежда по размерам" className={styles.section}>
        <div className={styles.categoryHeading}><div><h2>Одежда по размерам</h2><p>Под размером указан номер на этикетке.</p></div>{editable &&
          <button type="button" className="secondary" disabled={!sheet.rows.length} onClick={()=>added(false)}>Добавить цвет одежды</button>}</div>
        {clothingGroups.length>0 ? <><div className={styles.wide}>{clothingTable(clothingGroups,true)}</div>
          <div className={styles.compact}>{clothingGroups.map(entry=><article key={entry[0]} className={styles.model}><h3>{modelName(entry[0],entry[1][0].model)}</h3>
            {clothingTable([entry],false)}</article>)}</div></> : <p className={styles.empty}>По выбранным условиям одежды нет.</p>}
      </section>}
      {showAccessories && <section aria-label="Шарфы и шапки по цветам" className={styles.section}>
        <div className={styles.categoryHeading}><h2>Шарфы и шапки по цветам</h2>{editable &&
          <button type="button" className="secondary" disabled={!sheet.scarves.rows.length} onClick={()=>added(true)}>Добавить цвет аксессуара</button>}</div>
        <div className={styles.accessories}>{accessories.map(({row,colors})=><article className={styles.accRow} key={row.productId}>
          <h3>{modelName(row.productId,row.model)}</h3><div className={styles.colors}>{colors.map(({name,cell})=>{
            const content=<><ColorName name={name}/><b>{cellText(cell)}</b></>;
            return editable ? <button className={styles.chip} type="button" title={cellHint(cell)} key={name}
              aria-label={`Изменить остаток: ${row.model}, ${name}`}
              onClick={()=>open({scarf:true,productId:row.productId,color:name,size:"1",expected:typeof cell==="number" ? cell : null})}>{content}</button> :
              <span className={styles.chip} key={name} title={cellHint(cell)}>{content}</span>;
          })}{!colors.length && <span className={styles.muted}>Цвета пока не указаны</span>}</div>
          <span className={styles.accessoryTotal}>Учтено <b>{amount(colors.map(c=>c.cell)) ?? "–"}</b></span>
        </article>)}</div>
        {!accessories.length && <p className={styles.empty}>По выбранным условиям шарфов и шапок нет.</p>}
      </section>}
      {editable && editing && <BalanceEditor cell={editing} sheet={sheet} onClose={()=>setEditing(null)} onSaved={confirmed} onConflict={()=>refresh.current()}/>}
    </>}
  </section>
  {showCatalog && <details className="availability-catalog-drawer"><summary>Карточки товаров{editable ? " и редактирование" : " и фотографии"}</summary>
    <AvailabilityCatalog admin={editable} sheet={sheet} stale={Boolean(error)}/>
  </details>}</>;
}
