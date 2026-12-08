import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase";
import { readStock } from "@/lib/read-stock";
import { canUseInventory } from "@/lib/inventory";
import { formatWarehouseDateTime, warehouseToday, utcRange } from "@/lib/dates";
import { InventoryDesk } from "@/components/inventory/InventoryDesk";
import "./stock.css";

export const dynamic = "force-dynamic";
export default async function InventoryPage() {
  const session = await getSession();
  if (!session || !canUseInventory(session)) redirect("/");
  const db = createAdminClient();
  const range = utcRange(warehouseToday(),warehouseToday());
  const back = session.role === "admin" ? "/admin" : "/scan";
  const recent = db.from("unit_operations").select("id,kind,actor_name,created_at,result")
    .order("created_at",{ascending:false}).limit(25);
  let pickedToday = db.from("unit_operations").select("id",{count:"exact",head:true})
    .eq("kind","pick").gte("created_at",range.fromUtc).lt("created_at",range.toUtc);
  if (session.role !== "admin") pickedToday = pickedToday.eq("actor",session.sub);
  const [{products,totals},history,picks,batches] = await Promise.all([
    readStock(db),
    recent, pickedToday, db.from("unit_operations").select("id,kind,actor_name,created_at,result").gt("result->labels",0).order("created_at",{ascending:false}).limit(25)
  ]);
  return <main className="stock-page"><header><div><Link href={back} className="stock-back">← Рабочая панель</Link>
    <h1>Складской учёт</h1></div><nav className="employee-links"><Link href="/availability">Таблица наличия</Link><span className="stock-user">{session.name}</span></nav></header>
    {!products || !totals || history.error || picks.error || batches.error ? <p role="alert">Не удалось загрузить остатки. Обновите страницу.</p> :
    <InventoryDesk products={products} totals={totals} today={picks.count ?? 0} admin={session.role === "admin"} actor={session.sub}
      batches={(batches.data ?? []).map(row=>({...row, time:formatWarehouseDateTime(row.created_at)}))}
      history={(history.data ?? []).map(row=>({...row, time:formatWarehouseDateTime(row.created_at)}))}/>}
  </main>;
}
