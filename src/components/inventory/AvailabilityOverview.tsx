import { AvailabilityCatalog } from "@/components/AvailabilityCatalog";
import { StockBalanceBoard } from "./StockBalanceBoard";
import { buildBalanceSheet } from "@/lib/stock-balance";
import { readStock } from "@/lib/read-stock";

export async function AvailabilityOverview({admin=false}:{admin?:boolean}) {
  const {products,totals} = await readStock();
  return <>
    <StockBalanceBoard editable={admin} initial={products && totals ? buildBalanceSheet(products,totals) : null}/>
    <details className="availability-catalog-drawer"><summary>Карточки товаров{admin ? " и редактирование" : " и фотографии"}</summary>
      <AvailabilityCatalog admin={admin}/></details>
  </>;
}
