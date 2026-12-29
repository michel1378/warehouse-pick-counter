import Link from "next/link";
import { WarehouseNav } from "@/components/WarehouseNav";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { canUseInventory } from "@/lib/inventory";
import { listLabelBatches } from "@/lib/label-batches";
import { BatchList } from "@/components/inventory/BatchList";
import "../stock.css";

export const dynamic="force-dynamic";
export default async function Batches({searchParams}:{searchParams:Promise<{q?:string;page?:string}>}) {
  const session=await getSession();
  if(!session) redirect("/?next=batches");
  if(!canUseInventory(session)) redirect("/");
  const params=await searchParams;
  const q=(typeof params.q==="string"?params.q:"").trim().slice(0,120);
  const number=Number(params.page ?? 1);
  const page=Number.isSafeInteger(number) && number>0 && number<=100000 ? number : 1;
  const limit=20;
  const {rows,count,error}=await listLabelBatches(q,page,limit);
  const pages=Math.max(1,Math.ceil(count/limit));
  const link=(p:number)=>"/inventory/batches?"+new URLSearchParams({q,page:String(p)});
  if(!error && page>pages) redirect(link(pages));
  return <>
    <WarehouseNav name={session.name} access={session.role === "admin" ? "admin" : "picking"} />
    <main className="stock-page"><h1>Партии и печать QR</h1>
    <form className="batch-search"><label>Поиск по партии<input name="q" type="search" defaultValue={q} maxLength={120} placeholder="Номер, название, модель, цвет или размер"/></label>
    <button className="primary">Найти</button>{q && <Link href="/inventory/batches">Сбросить</Link>}</form>
    <section className="card stock-card">{error ? <p role="alert">Не удалось загрузить партии. Обновите страницу.</p> :
    rows.length ? <BatchList batches={rows}/> : <p>{q ? "По запросу ничего не найдено." : "Пока нет партий с этикетками."}</p>}</section>
    {!error && pages>1 && <nav aria-label="Страницы партий" className="stock-buttons">{page>1 && <Link href={link(page-1)}>← Назад</Link>}
    <span>{page} из {pages}</span>{page<pages && <Link href={link(page+1)}>Дальше →</Link>}</nav>}</main>
  </>;
}
