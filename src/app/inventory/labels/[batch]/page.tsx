import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { canUseInventory, unitCode } from "@/lib/inventory";
import { createAdminClient } from "@/lib/supabase";
import { Labels } from "@/components/inventory/Labels";
import "../../stock.css";

export const dynamic = "force-dynamic";
export default async function LabelPage({params}:{params:Promise<{batch:string}>}) {
  const session = await getSession();
  if (!canUseInventory(session)) redirect("/");
  const {batch} = await params;
  let rows:{code:string;product:string;size:string;color:string}[];
  if (batch === "sample") {
    rows = [{code:unitCode(0), product:"ПРОБА · Альпака", size:"XL", color:"серый"}];
  } else {
    if (!z.string().uuid().safeParse(batch).success) notFound();
    const {data,error} = await createAdminClient().from("stock_units").select("id,size,color,product:availability_products!inner(name)")
      .eq("batch_id",batch).order("id").range(0,999);
    if (error) throw new Error("Не удалось загрузить этикетки.");
    if (!data?.length) notFound();
    rows = data.map(row=>({code:unitCode(row.id),size:row.size,color:row.color,
      product:((row.product as unknown) as {name:string}).name}));
  }
  const labels = await Promise.all(rows.map(async row=>{
    const svg = await QRCode.toString(row.code,{type:"svg",margin:4,errorCorrectionLevel:"M"});
    return {...row,image:"data:image/svg+xml;base64,"+Buffer.from(svg).toString("base64")};
  }));
  return <Labels labels={labels} sample={batch === "sample"}/>;
}
