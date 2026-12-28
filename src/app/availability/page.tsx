import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions";
import { getSession } from "@/lib/session";
import { AvailabilityOverview } from "@/components/inventory/AvailabilityOverview";
export default async function AvailabilityPage() {
  const session = await getSession();
  if (!session) redirect("/?next=availability");
  if (session.role === "admin") redirect("/admin/availability");
  return <main className="sizes-page"><header className="sizes-header"><div><h1>Наличие</h1></div><nav className="employee-links">{session.permissions?.includes("picking") && <Link href="/inventory">Приёмка и сборка</Link>}<Link href="/sizes">Подбор размера</Link>{session.permissions?.includes("picking") && <Link href="/scan">Сборка заказов</Link>}<form action={logout}><button className="secondary">Выйти</button></form></nav></header><AvailabilityOverview /></main>;
}
