import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions";
import { getSession } from "@/lib/session";
import { SizeCatalog } from "@/components/sizes/SizeCatalog";

export const metadata = { title: "Подбор размера · Склад" };

export default async function SizesPage() {
  const session = await getSession();
  if (!session) redirect("/");
  if (session.role === "admin") redirect("/admin/sizes");
  return <main className="sizes-page"><header className="sizes-header"><div><p className="eyebrow">Сборка заказа</p><h1>Подбор размера</h1><p className="size-hint">Выберите вещь, укажите рост, вес и желаемую посадку.</p></div>
    <nav className="employee-links"><Link href="/availability">Наличие</Link>{session.permissions?.includes("picking") && <Link href="/scan">Сборка заказов</Link>}<form action={logout}><button className="secondary">Выйти</button></form></nav>
  </header><SizeCatalog detailed /></main>;
}
