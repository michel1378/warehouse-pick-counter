import { z } from "zod";
import type { AppSession } from "@/types";

export const canUseInventory = (session: AppSession | null) =>
  Boolean(session && (session.role === "admin" || session.permissions?.includes("picking")));

export const unitCode = (id: number) => "KK-" + String(id).padStart(12, "0");
// A scanner in a Russian keyboard layout sends ЛЛ for KK. Hand entry may use Cyrillic КК.
export const unitPattern = /^(?:KK|ЛЛ|КК|00)-([0-9]{12})$/i;
export function normalizeUnitCode(raw: string): string | null {
  const match = unitPattern.exec(raw.trim());
  // Keep the original database representation for existing labels and retried operations.
  return match ? "00-" + match[1] : null;
}
export const sampleUnitCode = "00-000000000000";
export const stockCode = z.string().transform((raw,ctx)=>{
  const value = normalizeUnitCode(raw);
  if (!value || value===sampleUnitCode) {
    ctx.addIssue({code:"custom",fatal:true,message:value ? "Пробная этикетка не относится к товару." : "Нужен складской QR с KK- и 12 цифрами."});
    return z.NEVER;
  }
  return value;
});

export function uniqueUnitCodes(codes: string[]) {
  return new Set(codes.map(normalizeUnitCode)).size === codes.length;
}
const line = z.object({
  product: z.string().uuid("Выберите товар."),
  color: z.string().trim().min(1, "Укажите цвет.").max(80),
  size: z.string().trim().min(1, "Укажите размер.").max(16),
  quantity: z.number().int().min(1).max(1000),
  codes: z.array(stockCode).max(1000)
}).strict();
const scan = z.object({code:stockCode}).strict();
const list = z.object({lines: z.array(line).min(1).max(50)}).strict();
const id = z.string().uuid();
export const movement = z.discriminatedUnion("kind", [
  z.object({id, kind:z.literal("pick"), data:scan.extend({orderId:id.optional()})}),
  z.object({id, kind:z.literal("return"), data:scan}),
  z.object({id, kind:z.literal("receive"), data:list.extend({batchName:z.string().trim().min(1).max(120).optional()})}),
  z.object({id, kind:z.literal("return_list"), data:list.refine(
    data=>uniqueUnitCodes(data.lines.flatMap(l=>l.codes)), "Один QR указан дважды."
  )})
]);
export type StockLine = z.infer<typeof line>;
export type Movement = z.infer<typeof movement>;
export type MoveResult = {voided?:number; unidentified?:number;before?:number|null;after?:number;id:string; moved:number; labels:number; details:string | null};
export type StockProduct = { stock_model_count?:number; photo_count?:number; stock_by_color:boolean; id:string; name:string; sizes:string[]; stock_details:{colors:{name:string; sizes?:string[] | null}[]} };
export type StockTotal = {product_id:string; name:string; color:string; size:string; available:number; unidentified?:number; picked:number};
