import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { AvailabilityOverview } from "@/components/inventory/AvailabilityOverview";
export default async function AdminAvailabilityPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const session = await getSession();
  if (session?.role !== "admin") redirect("/admin/login?next=availability");
  const cards = (await searchParams).view === "cards";
  return <>
    <h1>{cards ? "Карточки товаров" : "Наличие"}</h1>
    <AvailabilityOverview admin cardsOnly={cards} />
  </>;
}
