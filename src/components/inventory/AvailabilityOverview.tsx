import { StockBalanceBoard } from "./StockBalanceBoard";
import { buildBalanceSheet } from "@/lib/stock-balance";
import { readStock } from "@/lib/read-stock";

export async function AvailabilityOverview({admin=false, cardsOnly=false}:{admin?:boolean; cardsOnly?:boolean}) {
  const {products,totals} = await readStock();
  return <StockBalanceBoard showCatalog cardsOnly={cardsOnly} editable={admin} initial={products && totals ? buildBalanceSheet(products,totals) : null}/>;
}
