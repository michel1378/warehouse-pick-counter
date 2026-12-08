import Link from "next/link";
import { PeriodFilter } from "@/components/PeriodFilter";
import { EmployeeOrders } from "@/components/EmployeeOrders";
import { EmployeeDailyStats } from "@/components/EmployeeDailyStats";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { formatWarehouseDateTime, presetRange, utcRange } from "@/lib/dates";
import { createAdminClient, logSupabaseError } from "@/lib/supabase";
import { getSession } from "@/lib/session";
import { env } from "@/lib/env";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string; page?: string; preset?: string; barcode?: string; ordersPage?: string }> };
const dailyStatsSchema = z.array(z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  successful: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  duplicates: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
}));
const duration = (seconds: number | string | null) => { const n = Number(seconds ?? 0); return `${String(Math.floor(n / 3600)).padStart(2,"0")}:${String(Math.floor(n % 3600 / 60)).padStart(2,"0")}:${String(n % 60).padStart(2,"0")}`; };
const workDuration = (seconds: number | string | null) => { if (seconds == null) return "—"; const n = Math.max(0, Math.round(Number(seconds))); return n >= 3600 ? `${Math.floor(n / 3600)}:${String(Math.floor(n % 3600 / 60)).padStart(2,"0")}:${String(n % 60).padStart(2,"0")}` : `${String(Math.floor(n / 60)).padStart(2,"0")}:${String(n % 60).padStart(2,"0")}`; };
export default async function EmployeePage({ params, searchParams }: Props) {
  const session = await getSession(); if (!session || session.role !== "admin") redirect("/admin/login");
  const { id } = await params, query = await searchParams, preset = query.preset ?? (query.from || query.to ? "custom" : "today"), fallback = presetRange(preset); const from = preset === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(query.from ?? "") ? query.from! : fallback.from, requestedTo = preset === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(query.to ?? "") ? query.to! : fallback.to; const to = requestedTo < from ? from : requestedTo; const page = Math.max(1, Number.parseInt(query.page ?? "1") || 1), pageSize = 100, range = utcRange(from, to), db = createAdminClient();
  const timeZone = env().WAREHOUSE_TIMEZONE;
  const [{ data: employee }, { data: scans, count }, { data: shifts }, { data: successfulScans }, dailyResult] = await Promise.all([
    db.from("employees").select("name").eq("id", id).maybeSingle(),
    db.from("scan_attempts").select("id,barcode,attempted_at,duration_ms,input_type,success,duplicate_of,reason", { count: "exact" }).eq("employee_id", id).gte("attempted_at", range.fromUtc).lt("attempted_at", range.toUtc).order("attempted_at", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1),
    db.from("work_shifts").select("id,started_at,ended_at,active_seconds,pause_seconds,pause_count,orders_count,earnings,median_interval_seconds,average_interval_seconds,interval_count").eq("employee_id", id).gte("started_at", range.fromUtc).lt("started_at", range.toUtc).order("started_at", { ascending: false }),
    db.from("scans").select("barcode,order_interval_seconds").eq("employee_id", id).gte("scanned_at", range.fromUtc).lt("scanned_at", range.toUtc),
    db.rpc("employee_daily_stats", { p_employee_id: id, p_from: range.fromUtc, p_to: range.toUtc, p_timezone: timeZone }),
  ]); if (!employee) notFound(); const pages = Math.ceil((count ?? 0) / pageSize); const intervals = new Map((successfulScans ?? []).map(s => [s.barcode, s.order_interval_seconds]));
  const dailyStats = dailyStatsSchema.safeParse(dailyResult.data);
  const dailyError = Boolean(dailyResult.error) || !dailyStats.success;
  if (dailyError) logSupabaseError("employee_daily_stats", dailyResult.error ?? { message: "Invalid daily statistics response" });
  return <><Link href={`/admin?from=${from}&to=${to}&preset=custom`} className="back">← К статистике</Link><p className="eyebrow">Сотрудник</p><h1>{employee.name}</h1>
    <PeriodFilter preset={preset} from={from} to={to} basePath={`/admin/employees/${id}`} />
    <EmployeeDailyStats rows={dailyStats.success ? dailyStats.data : []} from={from} to={to} timeZone={timeZone} error={dailyError} />
    <EmployeeOrders employeeId={id} from={from} to={to} barcode={query.barcode} page={query.ordersPage} />
    <h2>История смен</h2><div className="table-wrap"><table><thead><tr><th>Дата</th><th>Начало</th><th>Конец</th><th>Активное время</th><th>Паузы</th><th>Заказов</th><th>Заработано</th><th>Медианное время сборки</th><th>Среднее</th><th>Интервалов</th></tr></thead><tbody>{(shifts ?? []).map(s => <tr key={s.id}><td>{new Date(s.started_at).toLocaleDateString("ru-RU")}</td><td>{formatWarehouseDateTime(s.started_at)}</td><td>{s.ended_at ? formatWarehouseDateTime(s.ended_at) : "Идёт"}</td><td>{duration(s.active_seconds)}</td><td>{s.pause_count} / {duration(s.pause_seconds)}</td><td>{s.orders_count}</td><td>{Number(s.earnings).toLocaleString("ru-RU")} ₽</td><td>{workDuration(s.median_interval_seconds)}</td><td>{workDuration(s.average_interval_seconds)}</td><td>{s.interval_count}</td></tr>)}</tbody></table></div>
    <h2 style={{marginTop:32}}>История сканов</h2><p className="period">{from} — {to} · всего {count ?? 0}</p><div className="table-wrap"><table><thead><tr><th>Дата и время</th><th>Штрихкод</th><th>Интервал от прошлого заказа</th><th>Тип</th><th>Результат</th><th>Reason</th></tr></thead><tbody>{(scans ?? []).map(a => <tr key={a.id}><td>{formatWarehouseDateTime(a.attempted_at)}</td><td className="barcode"><Link href={`/admin/order-search?${new URLSearchParams({ barcode: a.barcode })}`}>{a.barcode}</Link></td><td>{a.success ? workDuration(intervals.get(a.barcode) ?? null) : "—"}</td><td>{a.input_type === "scanner" ? "Сканер" : "Ручной ввод"}</td><td><span className={`result ${a.success ? "accepted" : a.duplicate_of ? "duplicate" : "rejected"}`}>{a.success ? "Засчитан" : a.duplicate_of ? "Дубль" : a.reason === "too_fast" ? "Too fast" : "Не засчитан"}</span></td><td>{a.reason}</td></tr>)}</tbody></table></div>
    {pages > 1 && <nav className="pagination">{page > 1 && <Link href={`?from=${from}&to=${to}&barcode=${encodeURIComponent(query.barcode ?? "")}&page=${page-1}`}>← Назад</Link>}<span>{page} / {pages}</span>{page < pages && <Link href={`?from=${from}&to=${to}&barcode=${encodeURIComponent(query.barcode ?? "")}&page=${page+1}`}>Далее →</Link>}</nav>}</>;
}
