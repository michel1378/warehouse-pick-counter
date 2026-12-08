import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { canUseInventory, unitCode } from "@/lib/inventory";
import { createAdminClient } from "@/lib/supabase";
import { Labels } from "@/components/inventory/Labels";
import "../../stock.css";

export const dynamic = "force-dynamic";
export default async function LabelPage({params,searchParams}:{params:Promise<{batch:string}>;searchParams:Promise<{page?:string}>}) {
  const session = await getSession();
  if (!canUseInventory(session)) redirect("/");
  const {batch} = await params;
  const page=Number((await searchParams).page ?? "1");
  if (!Number.isSafeInteger(page) || page<1 || page>100) notFound();
  let total=1;
  let rows:{code:string;product:string;size:string;color:string}[];
  if (batch === "sample") {
    rows = [{code:unitCode(0), product:"ПРОБА · Альпака", size:"XL", color:"серый"}];
  } else {
    if (!z.string().uuid().safeParse(batch).success) notFound();
    const {data,error,count} = await createAdminClient().from("stock_units").select("id,size,color,product:availability_products!inner(name,stock_by_color)",{count:"exact"})
      .eq("batch_id",batch).order("id").range((page-1)*1000,page*1000-1);
    if (error) throw new Error("Не удалось загрузить этикетки.");
    if (!data?.length) notFound();
    total=count ?? data.length;
    rows = data.map(row=>{
      const product=row.product as unknown as {name:string;stock_by_color:boolean};
      return {code:unitCode(row.id),size:product.stock_by_color ? "" : row.size,color:row.color,product:product.name};
    });
  }
  const labels = await Promise.all(rows.map(async row=>{
    const svg = await QRCode.toString(row.code,{type:"svg",margin:4,errorCorrectionLevel:"M"});
    return {...row,image:"data:image/svg+xml;base64,"+Buffer.from(svg).toString("base64")};
  }));
  return <Labels key={page} page={page} batch={batch} total={total} labels={labels} sample={batch === "sample"}/>;
}
