import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { buildBalanceSheet } from "@/lib/stock-balance";
import { readStock } from "@/lib/read-stock";

export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store", Vary:"Cookie"};

export async function GET() {
  if (!await getSession()) return NextResponse.json({error:"Войдите в Warehouse."},{status:401,headers});
  const {products,totals} = await readStock();
  if (!products || !totals) return NextResponse.json({error:"Не удалось обновить остатки."},{status:503,headers});
  return NextResponse.json(buildBalanceSheet(products,totals),{headers});
}
