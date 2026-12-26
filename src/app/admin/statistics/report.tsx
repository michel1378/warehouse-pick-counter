"use client";
import { sizeWithNumber } from "@/lib/stock-label";
import Link from "next/link";
import { normalizeSize } from "@/lib/sizes";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import styles from "./statistics.module.css";

type Counts = {picked:number; returned:number};
type Day = Counts & {day:string; orders:number; unlinked:number};
type Variant = Counts & {product_id:string; name:string; color_key:string; color:string; size:string};
type CatalogModel = {id:string; name:string; accessory:boolean; sizes:string[]; colors:{name:string;sizes:string[]|null}[]};
export type StockReport = {days:Day[]; variants:Variant[]; catalog:CatalogModel[]};
type ProductColor = Counts & {id:string; name:string; color:string; sizes:Variant[]};
const num=new Intl.NumberFormat("ru");
const sizeNames=["XXS","XS","S","M","L","XL","2XL","3XL","4XL","5XL","6XL","7XL"];
const orderSize=(name:string)=>sizeNames.includes(name) ? sizeNames.indexOf(name) : sizeNames.length;
const collate=new Intl.Collator("ru",{numeric:true});
const displayDay=(date:string)=>date.split("-").reverse().join(".");
const fold=(s:string)=>s.toLocaleLowerCase("ru").replaceAll("ё","е").trim();

function byProductColor(variants:Variant[],catalog:CatalogModel[]) {
  const groups=new Map<string,ProductColor>();
  for (const v of variants) {
    const id=JSON.stringify([v.product_id,v.color_key]);
    const g=groups.get(id) ?? {id,name:v.name,color:v.color,picked:0,returned:0,sizes:[]};
    g.picked+=v.picked;
    g.returned+=v.returned;
    if(v.size) g.sizes.push(v);
    groups.set(id,g);
  }
  const movedProducts=new Set(variants.map(v=>v.product_id));
  for (const p of catalog) {
    const colors=p.colors.length || movedProducts.has(p.id) ? p.colors : [{name:"Цвет не указан",sizes:null}];
    for (const color of colors) {
      const key=fold(color.name);
      const id=JSON.stringify([p.id,key]);
      const g=groups.get(id) ?? {id,name:p.name,color:color.name,picked:0,returned:0,sizes:[]};
      g.color=color.name;
      if (!p.accessory) {
        const known=new Set(g.sizes.map(v=>v.size));
        for (const raw of new Set([...p.sizes,...(color.sizes ?? [])])) {
          const size=normalizeSize(raw);
          if (size && !known.has(size)) {
            g.sizes.push({product_id:p.id,name:p.name,color_key:key,color:color.name,size,picked:0,returned:0});
            known.add(size);
          }
        }
      }
      groups.set(id,g);
    }
  }
  for(const g of groups.values()) g.sizes.sort((a,b)=>orderSize(a.size)-orderSize(b.size)||collate.compare(a.size,b.size));
  return [...groups.values()];
}

export function SalesReport({report,from,to,zone}:{report:StockReport|null;from:string;to:string;zone:string}) {
  const router=useRouter();
  const [pending,startTransition]=useTransition();
  const [search,setSearch]=useState("");
  const [showAll,setShowAll]=useState(false);
  const [metric,setMetric]=useState<keyof Counts>("picked");
  useEffect(()=>{
    function refresh(){if(document.visibilityState==="visible") startTransition(()=>router.refresh());}
    function storage(e:StorageEvent){if(e.key==="warehouse:stock-changed") refresh();}
    const timer=window.setInterval(refresh,15000);
    window.addEventListener("storage",storage);
    window.addEventListener("warehouse:stock-changed",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{clearInterval(timer);window.removeEventListener("storage",storage);
      window.removeEventListener("warehouse:stock-changed",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[router]);

  const products=useMemo(()=>byProductColor(report?.variants ?? [],report?.catalog ?? []),[report]);
  const words=fold(search).split(/\s+/).filter(Boolean);
  const rows=products.filter(row=>(showAll || row.picked>0 || row.returned>0) && words.every(w=>fold(row.name+" "+row.color).includes(w)))
    .sort((a,b)=>b[metric]-a[metric]||collate.compare(a.name,b.name)||collate.compare(a.color,b.color));
  const totals=(report?.days ?? []).reduce((t,d)=>({orders:t.orders+d.orders,picked:t.picked+d.picked,
    returned:t.returned+d.returned,unlinked:t.unlinked+d.unlinked}),{orders:0,picked:0,returned:0,unlinked:0});
  const max=Math.max(1,...(report?.days ?? []).map(d=>Math.max(d.picked,d.returned)));
  return <>
    <div className={styles.range}><strong>{displayDay(from)}{from!==to ? " – "+displayDay(to) : ""}</strong>
      <span>{zone==="Europe/Moscow" ? "Московское время" : zone}</span>
      <button onClick={()=>startTransition(()=>router.refresh())} disabled={pending}>{pending ? "Обновление…" : "Обновить"}</button></div>
    {!report ? <p role="alert">Не удалось загрузить статистику. Попробуйте обновить отчёт.</p> : <>
      <div className={styles.metrics}>
        <div><span>Собрано заказов</span><strong>{num.format(totals.orders)}</strong></div>
        <div><span>Собрано вещей, шт.</span><strong>{num.format(totals.picked)}</strong></div>
        <div><span>Возвраты, шт.</span><strong>{num.format(totals.returned)}</strong></div>
      </div>
      <p className={styles.note}>Заказ учитывается при первом скане вещи в разделе «Складской учёт». Возврат относится к дате приёмки.</p>
      {totals.unlinked>0 && <p className={styles.notice}>В количество собранных вещей входят сканы без номера заказа ({num.format(totals.unlinked)} шт.). Число посылок для них неизвестно.</p>}
      <section className={styles.panel}><div className={styles.panelHead}><div><h2>По товарам и цветам</h2>
        <p>Откройте строку одежды, чтобы посмотреть размеры.</p></div>
        <div className={styles.find}><label className={styles.showAll}><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/>Весь ассортимент</label><input aria-label="Найти модель или цвет" placeholder="Найти модель или цвет" value={search} onChange={e=>setSearch(e.target.value)}/>
          <select aria-label="Сортировка товаров" value={metric} onChange={e=>setMetric(e.target.value as keyof Counts)}>
            <option value="picked">Больше сборок</option><option value="returned">Больше возвратов</option></select></div></div>
        {rows.length ? <><div className={styles.cols} aria-hidden="true"><span>Модель и цвет</span><span>Собрано</span><span>Возвраты</span></div>
          {rows.map(g=>{
            const label=<><span><b>{g.name}</b><small>{g.color}</small></span><strong aria-label={"Собрано "+g.picked}>{num.format(g.picked)}</strong>
              <strong aria-label={"Возвраты "+g.returned}>{num.format(g.returned)}</strong></>;
            return g.sizes.length ? <details className={styles.group} key={g.id}><summary>{label}</summary>
              <table className={styles.sizes}><thead><tr><th>Размер</th><th>Собрано, шт.</th><th>Возвраты, шт.</th></tr></thead><tbody>
              {g.sizes.map(v=><tr key={v.size}><th scope="row">{sizeWithNumber(v.size)}</th><td>{v.picked}</td><td>{v.returned}</td></tr>)}</tbody></table>
            </details> : <div key={g.id} className={styles.plain}>{label}</div>;
          })}</> : <p className={styles.empty}>{words.length ? "По этому запросу ничего не найдено." : "За этот период сборок и возвратов по товарам пока нет."}</p>}
      </section>
      <section className={styles.panel}><div className={styles.panelHead}><div><h2>По дням</h2><p>Дни со складскими операциями. Нажмите на дату для просмотра товаров.</p></div></div>
        {report.days.length ? <div className={styles.scroll}><table className={styles.days}><thead><tr><th>Дата</th><th>Заказы</th><th>Собрано, шт.</th><th>Возвраты, шт.</th></tr></thead>
          <tbody>{report.days.map(d=><tr key={d.day}><th scope="row"><Link href={"/admin/statistics?day="+d.day}>{displayDay(d.day)}</Link></th>
            <td>{num.format(d.orders)}</td>{(["picked","returned"] as const).map(m=><td key={m}>
              <span className={styles.bar} aria-hidden="true"><i style={{width:100*d[m]/max+"%",background:m==="picked"?"#805064":"#ac805b"}}/></span>{num.format(d[m])}</td>)}</tr>)}</tbody></table></div>
          :<p className={styles.empty}>За выбранные даты движений пока нет.</p>}
      </section></>}
  </>;
}
