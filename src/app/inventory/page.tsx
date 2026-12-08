import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase";
import { canUseInventory, type StockProduct, type StockTotal } from "@/lib/inventory";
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
  async function loadAll<T>(page: (offset:number) => PromiseLike<{data:T[]|null;error:unknown}>) {
    const rows:T[] = [];
    for (let offset=0; ; offset+=500) {
      const {data,error} = await page(offset);
      if (error || !data) return null;
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  }
  const [products,totals,history,picks,batches] = await Promise.all([
    loadAll<StockProduct>(offset => db.from("availability_products").select("id,name,sizes,stock_details").eq("active",true)
      .order("name").order("id").range(offset,offset+499)),
    loadAll<StockTotal>(offset => db.from("stock_unit_totals").select("*").order("name").order("product_id").order("color").order("size").range(offset,offset+499)),
    recent, pickedToday, db.from("unit_operations").select("id,kind,actor_name,created_at,result").gt("result->labels",0).order("created_at",{ascending:false}).limit(25)
  ]);
  return <main className="stock-page"><header><div><Link href={back} className="stock-back">← Рабочая панель</Link>
    <h1>Складской учёт</h1></div><span className="stock-user">{session.name}</span></header>
    {!products || !totals || history.error || picks.error || batches.error ? <p role="alert">Не удалось загрузить остатки. Обновите страницу.</p> :
    <InventoryDesk products={products} totals={totals} today={picks.count ?? 0} admin={session.role === "admin"} actor={session.sub}
      batches={(batches.data ?? []).map(row=>({...row, time:formatWarehouseDateTime(row.created_at)}))}
      history={(history.data ?? []).map(row=>({...row, time:formatWarehouseDateTime(row.created_at)}))}/>}
  </main>;
}
