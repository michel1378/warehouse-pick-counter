import Link from "next/link";
import type { LabelBatch, BatchLine } from "@/lib/label-batches";
import { sizeWithNumber } from "@/lib/stock-label";

const kinds = {receive:"Приёмка",adjust:"Пересчёт",return_list:"Возврат без этикеток"};
export const variantName=(line:BatchLine)=>[line.model,line.color,line.size && sizeWithNumber(line.size)].filter(Boolean).join(" · ");
export function BatchList({batches}:{batches:LabelBatch[]}) {
  return <ul className="batch-list">{batches.map(b=>{
    const [first,...rest]=b.batch_manifest;
    const available=b.issued-b.voided;
    return <li key={b.id}><div>
      <small>Партия П-{b.batch_number} · {kinds[b.kind]}</small>
      <h3>{b.note || (rest.length ? "Смешанная партия" : first ? variantName(first) : "Партия")}</h3>
      {rest.length>0 ? <details><summary>Состав партии · {b.batch_manifest.length} вариантов</summary>
        <ul>{b.batch_manifest.map((line,i)=><li key={i}>{variantName(line)} · {line.quantity} шт.</li>)}</ul>
      </details> : b.note && first ? <span>{variantName(first)} · {first.quantity} шт.</span> : null}
      <p>{b.issued} этикеток при выпуске{b.voided>0 && ` · погашено ${b.voided}`} · {b.time} · {b.actor_name}</p>
    </div>{available>0 ? <Link className="batch-print" href={"/inventory/labels/"+b.id}>К печати ({available})</Link> : <span>Все QR погашены</span>}</li>;
  })}</ul>;
}
