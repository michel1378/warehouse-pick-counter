import { z } from "zod";
import type { AppSession } from "@/types";

export const canUseInventory = (session: AppSession | null) =>
  Boolean(session && (session.role === "admin" || session.permissions?.includes("picking")));

export const unitCode = (id: number) => "00-" + String(id).padStart(12, "0");
export const unitPattern = /^00-[0-9]{12}$/;
const code = z.string().regex(unitPattern, "Сканируйте складской QR с префиксом 00-.");
const line = z.object({
  product: z.string().uuid("Выберите товар."),
  color: z.string().trim().min(1, "Укажите цвет.").max(80),
  size: z.string().trim().min(1, "Укажите размер.").max(16),
  quantity: z.number().int().min(1).max(1000),
  codes: z.array(code).max(1000)
}).strict();
const scan = z.object({code}).strict();
const list = z.object({lines: z.array(line).min(1).max(50)}).strict();
const id = z.string().uuid();
export const movement = z.discriminatedUnion("kind", [
  z.object({id, kind:z.literal("pick"), data:scan.extend({orderId:id.optional()})}),
  z.object({id, kind:z.literal("return"), data:scan}),
  z.object({id, kind:z.literal("receive"), data:list.extend({batchName:z.string().trim().min(1).max(120).optional()})}),
  z.object({id, kind:z.literal("return_list"), data:list})
]);
export type StockLine = z.infer<typeof line>;
export type Movement = z.infer<typeof movement>;
export type MoveResult = {voided?:number; unidentified?:number;before?:number|null;after?:number;id:string; moved:number; labels:number; details:string | null};
export type StockProduct = { stock_model_count?:number; photo_count?:number; stock_by_color:boolean; id:string; name:string; sizes:string[]; stock_details:{colors:{name:string; sizes?:string[] | null}[]} };
export type StockTotal = {product_id:string; name:string; color:string; size:string; available:number; unidentified?:number; picked:number};
