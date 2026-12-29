import { WarehouseNav } from "@/components/WarehouseNav";
import { canUseInventory } from "@/lib/inventory";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { AvailabilityOverview } from "@/components/inventory/AvailabilityOverview";
export default async function AvailabilityPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/?next=availability");
  const cards = (await searchParams).view === "cards";
  if (session.role === "admin") redirect(cards ? "/admin/availability?view=cards" : "/admin/availability");
  return <>
    <WarehouseNav name={session.name} access={canUseInventory(session) ? "picking" : "catalog"} />
    <main className="sizes-page">
      <h1>{cards ? "Карточки товаров" : "Наличие"}</h1>
      <AvailabilityOverview cardsOnly={cards} />
    </main>
  </>;
}
