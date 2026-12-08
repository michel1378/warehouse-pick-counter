"use server";

import { getSession } from "@/lib/session";
import { createAdminClient, logSupabaseError } from "@/lib/supabase";
import { canUseInventory, movement, type MoveResult } from "@/lib/inventory";

export async function moveUnits(input: unknown): Promise<{result:MoveResult} | {error:string; retry?:boolean}> {
  const session = await getSession();
  if (!session || !canUseInventory(session)) return {error:"Для складского учёта войдите под PIN сборщика или администратора."};
  const parsed = movement.safeParse(input);
  if (!parsed.success) return {error:parsed.error.issues[0]?.message ?? "Проверьте данные."};
  const {id, kind, data} = parsed.data;
  const {data:result, error} = await createAdminClient().rpc("move_stock_units", {
    p_id:id, p_kind:kind, p_actor:session.sub, p_name:session.name, p_data:data
  });
  if (error) {
    if (error.code === "P0001") return {error:error.message};
    logSupabaseError("QR warehouse movement",error);
    return {error:"Нет подтверждения от склада. Повторите тот же запрос.", retry:true};
  }
  return {result:result as MoveResult};
}
