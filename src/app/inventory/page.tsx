import { WarehouseNav } from "@/components/WarehouseNav";
import { inventoryView } from "@/lib/sections";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase";
import { readStock } from "@/lib/read-stock";
import { canUseInventory } from "@/lib/inventory";
import { formatWarehouseDateTime, warehouseToday, utcRange } from "@/lib/dates";
import { listLabelBatches } from "@/lib/label-batches";
import { InventoryDesk } from "@/components/inventory/InventoryDesk";
import "./stock.css";

export const dynamic = "force-dynamic";
export default async function InventoryPage({searchParams}: {searchParams: Promise<{mode?:string}>}) {
  const session = await getSession();
  if (!session || !canUseInventory(session)) redirect("/");
  const db = createAdminClient();
  const range = utcRange(warehouseToday(),warehouseToday());
  const view = inventoryView((await searchParams).mode);
  const recent = db.from("unit_operations").select("id,kind,actor_name,created_at,result")
    .order("created_at",{ascending:false}).limit(25);
  let pickedToday = db.from("unit_operations").select("id",{count:"exact",head:true})
    .eq("kind","pick").gte("created_at",range.fromUtc).lt("created_at",range.toUtc);
  if (session.role !== "admin") pickedToday = pickedToday.eq("actor",session.sub);
  const [{products,totals},history,picks,batches] = await Promise.all([
    readStock(db),
    recent, pickedToday, listLabelBatches("",1,5)
  ]);
  const admin = session.role === "admin";
  if (!products || !totals || history.error || picks.error) return <>
    <WarehouseNav name={session.name} access={admin ? "admin" : "picking"} />
    <main className="stock-page"><p role="alert">Не удалось загрузить остатки. Обновите страницу.</p></main>
  </>;
  return <InventoryDesk key={view} view={view} name={session.name}
    products={products} totals={totals} today={picks.count ?? 0} admin={admin} actor={session.sub}
    batches={batches.rows} batchError={Boolean(batches.error)}
    history={(history.data ?? []).map(row=>({...row, time:formatWarehouseDateTime(row.created_at)}))}/>;
}
