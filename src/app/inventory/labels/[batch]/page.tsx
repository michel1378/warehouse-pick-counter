import { notFound, redirect } from "next/navigation";
import { WarehouseNav } from "@/components/WarehouseNav";
import QRCode from "qrcode";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { canUseInventory, unitCode } from "@/lib/inventory";
import { createAdminClient } from "@/lib/supabase";
import { getLabelBatch, type LabelBatch } from "@/lib/label-batches";
import { labelProductName } from "@/lib/stock-label";
import { Labels } from "@/components/inventory/Labels";
import "../../stock.css";

export const dynamic = "force-dynamic";
export default async function LabelPage({params,searchParams}:{params:Promise<{batch:string}>;searchParams:Promise<{page?:string}>}) {
  const session = await getSession();
  if (!session || !canUseInventory(session)) redirect("/");
  const {batch} = await params;
  const page=Number((await searchParams).page ?? "1");
  if (!Number.isSafeInteger(page) || page<1 || page>100) notFound();
  let total=1;
  let info:LabelBatch|null=null;
  let rows:{code:string;product:string;size:string|null;color:string}[];
  if (batch === "sample") {
    rows = [{code:unitCode(0), product:"ПРОБА · Альпака", size:"XL", color:"серый"}];
  } else {
    if (!z.string().uuid().safeParse(batch).success) notFound();
    const [manifest,units]=await Promise.all([
      getLabelBatch(batch),
      createAdminClient().from("stock_units").select("id,size,color,product:availability_products!inner(name,stock_by_color)",{count:"exact"})
        .eq("batch_id",batch).is("voided_by",null).order("id").range((page-1)*1000,page*1000-1)
    ]);
    if (!manifest) notFound();
    if (units.error && !(page>1 && units.error.code==="PGRST103")) throw new Error("Не удалось загрузить этикетки.");
    const data=units.data ?? [];
    if (!data.length && page>1) redirect("/inventory/labels/"+batch);
    info=manifest;
    total=units.count ?? data.length;
    rows = data.map(row=>{
      const product=row.product as unknown as {name:string;stock_by_color:boolean};
      return {code:unitCode(row.id),size:product.stock_by_color ? null : row.size,color:row.color,product:labelProductName(product.name)};
    });
  }
  const labels = await Promise.all(rows.map(async row=>{
    const svg = await QRCode.toString(row.code,{type:"svg",margin:4,errorCorrectionLevel:"M"});
    return {...row,image:"data:image/svg+xml;base64,"+Buffer.from(svg).toString("base64")};
  }));
  return <>
    <WarehouseNav name={session.name} access={session.role === "admin" ? "admin" : "picking"} />
    <Labels key={batch+"-"+page+"-"+total} info={info} page={page} batch={batch} total={total} labels={labels} sample={batch === "sample"}/>
  </>;
}
