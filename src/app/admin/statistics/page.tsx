import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { warehouseToday, utcRange } from "@/lib/dates";
import { env } from "@/lib/env";
import { getSession } from "@/lib/session";
import { createAdminClient, logSupabaseError } from "@/lib/supabase";
import { SalesReport, type StockReport } from "./report";
import "@/app/warehouse-type.css";
import styles from "./statistics.module.css";

export const dynamic = "force-dynamic";
const presets = {today:"Сегодня",yesterday:"Вчера",week:"Эта неделя",month:"Этот месяц",year:"Этот год"};
type Params = {period?:string; from?:string; to?:string; day?:string};
const validDate = (value:unknown):value is string => z.string().date().safeParse(value).success;

function periodRange(params:Params, today:string) {
  if (params.day !== undefined) return validDate(params.day) ? {key:"day",from:params.day,to:params.day} : null;
  if (params.from !== undefined || params.to !== undefined) {
    return validDate(params.from) && validDate(params.to) && params.from <= params.to
      ? {key:"range",from:params.from,to:params.to} : null;
  }
  const key=params.period ?? "today";
  if (!Object.hasOwn(presets,key)) return null;
  const date=new Date(today+"T12:00:00Z");
  if (key==="yesterday") date.setUTCDate(date.getUTCDate()-1);
  if (key==="week") date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
  const from=key==="year" ? today.slice(0,4)+"-01-01" : key==="month" ? today.slice(0,7)+"-01" : date.toISOString().slice(0,10);
  return {key,from,to:key==="yesterday" ? from : today};
}

export default async function StatisticsPage({searchParams}:{searchParams:Promise<Params>}) {
  const session=await getSession();
  if (session?.role!=="admin") redirect("/admin/login?next=statistics");
  const period=periodRange(await searchParams,warehouseToday());
  const zone=env().WAREHOUSE_TIMEZONE;
  let report:StockReport|null=null;
  if (period) {
    const {fromUtc,toUtc}=utcRange(period.from,period.to);
    const {data,error}=await createAdminClient().rpc("stock_sales_report",{p_from:fromUtc,p_until:toUtc,p_zone:zone});
    if (error) logSupabaseError("stock sales report",error);
    else report=data;
  }
  return <section className={styles.page}>
    <header className={styles.heading}><div><h1>Статистика товаров</h1>
      <p>Собранные заказы, отсканированные вещи и принятые возвраты.</p></div>
      <Link href="/inventory?mode=pick">К сканированию →</Link></header>
    <div className={styles.controls}>
      <nav aria-label="Период отчёта" className={styles.presets}>{Object.entries(presets).map(([key,title])=>
        <Link key={key} aria-current={period?.key===key ? "page" : undefined} href={"/admin/statistics?period="+key}>{title}</Link>)}</nav>
      <div className={styles.dates}>
        <form action="/admin/statistics" key={"d"+period?.from}><label>Одна дата<input type="date" name="day" required defaultValue={period?.from}/></label>
          <button>За день</button></form>
        <form action="/admin/statistics" key={"r"+period?.from+period?.to}><label>С<input type="date" name="from" required defaultValue={period?.from}/></label>
          <label>По<input type="date" name="to" required defaultValue={period?.to}/></label><button>За период</button></form>
      </div>
    </div>
    {!period ? <p role="alert">Проверьте даты. Начало периода должно быть раньше окончания или совпадать с ним.</p>
      : <SalesReport report={report} from={period.from} to={period.to} zone={zone}/>}
  </section>;
}
