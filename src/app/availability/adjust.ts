"use server";

import { z } from "zod";
import { getSession } from "@/lib/session";
import { createAdminClient, logSupabaseError } from "@/lib/supabase";
import { stockCode, uniqueUnitCodes, type MoveResult } from "@/lib/inventory";

const change = z.object({
  codes:z.array(stockCode).max(1000).refine(uniqueUnitCodes,"Один QR указан дважды.").default([]),
  id:z.string().uuid(),product:z.string().uuid(),color:z.string().trim().min(1).max(80),
  size:z.string().trim().min(1).max(16),expected:z.number().int().nonnegative().nullable(),
  quantity:z.number().int().min(0).max(100000),originalColor:z.string().trim().min(1).max(80).nullable()
}).strict();
export async function saveStockCount(input:unknown):Promise<{result:MoveResult}|{error:string;conflict?:boolean}> {
  const session=await getSession();
  if (session?.role!=="admin") return {error:"Изменять количество может администратор."};
  const parsed=change.safeParse(input);
  if (!parsed.success) return {error:"Проверьте модель, цвет и количество."};
  const {id,product,color,size,expected,quantity}=parsed.data;
  const {data,error}=await createAdminClient().rpc("recount_stock_units",{
    p_codes:parsed.data.codes,
    p_id:id,p_actor:session.sub,p_name:session.name,p_product:product,p_color:color,p_size:size,p_expected:expected,p_quantity:quantity,p_original_color:parsed.data.originalColor
  });
  if (error?.code==="40001") return {error:"Остаток изменился. Откройте ячейку ещё раз и проверьте количество.",conflict:true};
  if (error?.code==="P0001") return {error:error.message};
  if (error) {logSupabaseError("stock count",error);return {error:"Нет подтверждения от склада. Нажмите «Сохранить» ещё раз."};}
  return {result:data as MoveResult};
}
