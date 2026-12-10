import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import Link from "next/link";
import { AvailabilityOverview } from "@/components/inventory/AvailabilityOverview";
export default async function AdminAvailabilityPage() {
  const session = await getSession();
  if (session?.role !== "admin") redirect("/admin/login?next=availability");
  return <><div className="sizes-header"><h1>Наличие</h1><nav className="employee-links"><Link href="/admin/statistics">Статистика товаров</Link><Link href="/inventory/batches">Партии и этикетки</Link><Link href="/inventory">Приёмка и сборка</Link></nav></div><AvailabilityOverview admin /></>;
}
