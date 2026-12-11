import { createAdminClient, logSupabaseError } from "./supabase";
import type { StockProduct, StockTotal } from "./inventory";

type Page<T> = PromiseLike<{data:T[]|null;error:{message?:string;code?:string}|null}>;
async function allPages<T>(load:(offset:number)=>Page<T>):Promise<T[]|null> {
  const rows:T[] = [];
  for (let offset=0; ; offset+=500) {
    const {data,error} = await load(offset);
    if (error || !data) {
      if (error) logSupabaseError("stock balance",error);
      return null;
    }
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}
export async function readStock(db = createAdminClient()) {
  const [products,totals] = await Promise.all([
    allPages<StockProduct>(offset=>db.from("availability_products").select("id,name,sizes,stock_details,stock_by_color,stock_model_count,photo_count").eq("active",true)
      .order("name").order("id").range(offset,offset+499)),
    allPages<StockTotal>(offset=>db.from("stock_unit_totals").select("product_id,name,color,size,available,picked,unidentified")
      .order("name").order("product_id").order("color").order("size").range(offset,offset+499))
  ]);
  return {products,totals};
}
