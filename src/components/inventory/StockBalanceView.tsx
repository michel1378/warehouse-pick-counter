import type { ReactNode } from "react";
import { sizeWithNumber } from "@/lib/stock-label";
import { colorKey, type BalanceCell, type BalanceRow, type ScarfRow } from "@/lib/stock-balance";
import type { EditCell } from "./BalanceEditor";
import styles from "./StockBalanceBoard.module.css";

export type StockFilter = "all"|"positive"|"empty"|"uncounted";
export function matches(cell:BalanceCell, filter:StockFilter) {
  if(cell===null) return false;
  if(filter==="positive") return typeof cell==="number" && cell>0;
  if(filter==="empty") return cell===0;
  if(filter==="uncounted") return typeof cell!=="number";
  return true;
}
function cellText(cell:BalanceCell) {
  if(typeof cell==="number") return cell;
  if(cell==="yes" || cell==="no") return <>{cell==="yes" ? "Есть" : "Нет"}<small className={styles.source}>по карточке</small></>;
  return "–";
}
export function amount(cells:BalanceCell[]) {
  const values=cells.filter((c):c is number=>typeof c==="number");
  return values.length ? values.reduce((a,b)=>a+b,0) : null;
}

const swatches: Record<string,string> = {
  "белый":"#fff", "черный":"#25282b", "серый":"#95999d", "темно-серый":"#54575b",
  "бежевый":"#d6bd98", "коричневый":"#845c43", "зеленый":"#647e60",
  "абрикосовый":"#f2d3ac", "светло-серый":"#cdd0d3", "светлый":"#ede6dc"
};
function ColorName({name}:{name:string}) {
  const shade=swatches[colorKey(name)];
  return <span className={styles.colorName}>{shade && <i aria-hidden="true" style={{background:shade}}/>}{name}</span>;
}
function cellHint(cell:BalanceCell) {
  if(typeof cell==="number") return `${cell} шт.`;
  if(cell==="yes") return "Есть по карточке, количество не пересчитано";
  if(cell==="no") return "Нет по карточке, количество не пересчитано";
  return cell===null ? "Вне размерного ряда" : "Ещё не считали";
}

type EditAction = (cell: EditCell) => void;

type ClothingTableProps = {
  groups: [string, BalanceRow[]][];
  columns: { name: string; i: number }[];
  filter?: StockFilter;
  renderModel?: (id: string, name: string) => ReactNode;
  onEdit?: EditAction;
};

export function ClothingTable({ groups, columns, filter = "all", renderModel, onEdit }: ClothingTableProps) {
  function renderCell(c:BalanceCell,target:EditCell,model:string) {
    if(!matches(c,filter)) return <td key={target.size} className={styles.outside} title={c===null ? "Такого размера у модели нет" : "Вне выбранного фильтра"}/>;
    const classes=typeof c==="number" ? c>0 ? styles.positive : styles.zero : c==="yes" ? styles.yes : styles.muted;
    return <td key={target.size} className={classes} title={cellHint(c)}>{onEdit ?
      <button type="button" className={styles.cell} onClick={()=>onEdit(target)}
        aria-label={`Изменить остаток: ${model}, ${target.color || "выбрать цвет"}, ${sizeWithNumber(target.size)}`}>{cellText(c)}</button> : cellText(c)}</td>;
  }
  const cols=columns.filter(c=>groups.some(([,rows])=>rows.some(r=>matches(r.cells[c.i],filter))));
  return <div className={styles.scroller} tabIndex={0} role="region" aria-label={renderModel ? "Сравнение моделей" : groups[0][1][0].model}><table>
    <thead><tr>{renderModel && <th scope="col">Модель</th>}<th scope="col">Цвет</th>{cols.map(c=><th key={c.name} scope="col">{sizeWithNumber(c.name)}</th>)}<th scope="col">Учтено</th></tr></thead>
    {groups.map(([id,rows])=><tbody key={id}>{rows.map((row,index)=>{
      const total=amount(cols.map(c=>row.cells[c.i]).filter(v=>matches(v,filter)));
      return <tr key={row.key}>{renderModel && index===0 && <th className={styles.modelColumn} scope="rowgroup" rowSpan={rows.length}>{renderModel(id,row.model)}</th>}
        <th scope="row" className={styles.shade}><ColorName name={row.color}/></th>
        {cols.map(({i,name})=>renderCell(row.cells[i],{scarf:false,productId:id,color:row.variantColor,size:name,expected:typeof row.cells[i]==="number" ? row.cells[i] : null},row.model))}
        <td className={styles.total}>{total ?? "–"}</td></tr>;
    })}</tbody>)}</table></div>;
}

type AccessoryBalanceProps = {
  row: ScarfRow;
  colors: { name: string; cell: BalanceCell }[];
  onEdit?: EditAction;
};

export function AccessoryBalance({ row, colors, onEdit }: AccessoryBalanceProps) {
  return <>
    <div className={styles.colors}>{colors.map(({name,cell})=>{
      const content=<><ColorName name={name}/><b>{cellText(cell)}</b></>;
      return onEdit ? <button className={styles.chip} type="button" title={cellHint(cell)} key={name}
        aria-label={`Изменить остаток: ${row.model}, ${name}`}
        onClick={()=>onEdit({scarf:true,productId:row.productId,color:name,size:"1",expected:typeof cell==="number" ? cell : null})}>{content}</button> :
        <span className={styles.chip} key={name} title={cellHint(cell)}>{content}</span>;
    })}{!colors.length && <span className={styles.muted}>Цвета пока не указаны</span>}</div>
    <span className={styles.accessoryTotal}>Учтено <b>{amount(colors.map(c=>c.cell)) ?? "–"}</b></span>
  </>;
}
