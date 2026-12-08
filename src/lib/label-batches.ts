import { createAdminClient } from "./supabase";
import { formatWarehouseDateTime } from "./dates";

export type BatchLine = {model:string;color:string;size:string|null;quantity:number};
export type LabelBatch = {id:string;batch_number:number;kind:"receive"|"return_list"|"adjust";time:string;
  actor_name:string;note:string|null;issued:number;voided:number;batch_manifest:BatchLine[]};
const fields="id,batch_number,kind,created_at,actor_name,note,issued,voided,batch_manifest";
type BatchRecord = Omit<LabelBatch,"time"> & {created_at:string};
function display(row:BatchRecord):LabelBatch {
  return {...row,time:formatWarehouseDateTime(row.created_at)};
}
export async function listLabelBatches(search:string,page:number,limit:number) {
  let query=createAdminClient().from("stock_label_batches").select(fields,{count:"exact"});
  for(const word of search.toLocaleLowerCase("ru").replaceAll("ё","е").trim().split(/\s+/).filter(Boolean)) {
    const value=word.replace(/[\\%_]/g,"\\$&");
    query=query.like("search_text","%"+value+"%");
  }
  const {data,error,count}=await query.order("created_at",{ascending:false}).order("id",{ascending:false}).range((page-1)*limit,page*limit-1);
  return {rows:(data ?? []).map(row=>display(row as BatchRecord)),count:count ?? 0,error};
}
export async function getLabelBatch(id:string) {
  const {data,error}=await createAdminClient().from("stock_label_batches").select(fields).eq("id",id).maybeSingle();
  if (error) throw new Error("Не удалось загрузить состав партии.");
  return data ? display(data as BatchRecord) : null;
}
