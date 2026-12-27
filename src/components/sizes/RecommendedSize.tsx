import { labelSizeNumber } from "@/lib/stock-label";

export function RecommendedSize({ size }: { size: string }) {
  const number = labelSizeNumber(size);
  if (number === null) return <strong>{size}</strong>;

  return <strong className="size-with-label">
    <span className="size-label-number"><span className="visually-hidden">Номер на этикетке </span>{number}</span>
    <span className="size-label-letters"><span className="visually-hidden">, размер </span>{size}</span>
  </strong>;
}
