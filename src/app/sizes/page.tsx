import { WarehouseNav } from "@/components/WarehouseNav";
import { canUseInventory } from "@/lib/inventory";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { SizeCatalog } from "@/components/sizes/SizeCatalog";

export const metadata = { title: "Подбор размера · Склад" };

export default async function SizesPage() {
  const session = await getSession();
  if (!session) redirect("/");
  if (session.role === "admin") redirect("/admin/sizes");
  return <>
    <WarehouseNav name={session.name} access={canUseInventory(session) ? "picking" : "catalog"} />
    <main className="sizes-page">
      <header className="sizes-header"><div><h1>Подбор размера</h1>
        <p className="size-hint">Выберите вещь, укажите рост, вес и желаемую посадку.</p>
      </div></header>
      <SizeCatalog detailed />
    </main>
  </>;
}
