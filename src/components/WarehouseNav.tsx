"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { logout } from "@/app/actions";
import { currentSection, inventoryHref, sectionsFor, type Access, type InventoryView } from "@/lib/sections";
import styles from "./WarehouseNav.module.css";

const paths = {
  stock: "M3 4h18v16H3z M3 9h18 M3 14.5h18 M9 9v11 M15 9v11",
  catalog: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  ruler: "M2 16 16 2l6 6L8 22z M6 12l2 2 M9 9l2 2 M12 6l2 2",
  overview: "M3 21V8l9-5 9 5v13z M7 21V11h10v10 M7 14h10 M7 17h10",
  receive: "M12 2v12 M7 9l5 5 5-5 M4 13l-2 4v4h20v-4l-2-4 M3 17h5l1 2h6l1-2h5",
  pick: "M4 3h5v5H4z M15 3h5v5h-5z M4 14h5v5H4z M14 13h3v3h3v4 M13 19h2 M20 11v1 M4 11h3 M12 4v7",
  return: "M4 9h11a6 6 0 0 1 0 12h-2 M9 4 4 9l5 5 M4 17h4v4H4z",
  return_list: "M10 5h11 M10 12h11 M10 19h11 M3 4l1.5 2L7 3 M3 11l1.5 2L7 10 M3 18l1.5 2L7 17",
  batches: "M6 9V3h12v6 M6 17H3V9h18v8h-3 M6 14h12v7H6z M17 11.5h1",
  label: "M3 3h9l9 9-9 9-9-9z M7 7h1v1H7z M10 14l2 2 4-4",
  history: "M3 5v5h5 M3 10a9 9 0 1 1 2 8 M12 7v5l3 2",
  barcode: "M3 5v14 M6 5v14 M10 5v14 M14 5v14 M16 5v14 M21 5v14",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  chart: "M3 3v18h18 M7 16v-5 M13 16V5 M19 16V8",
  report: "M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 14l3 3 5-6",
  staff: "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M2 21v-1a7 5 0 0 1 14 0v1 M16 4a4 4 0 0 1 0 8 M18 15q4 1 4 6",
};

function Icon({ icon }: { icon: keyof typeof paths }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[icon]}/></svg>;
}

type Props = {
  name: string;
  access: Access;
  inventory?: InventoryView;
  lock?: string;
};

export function WarehouseNav({ name, access, inventory, lock }: Props) {
  const path = usePathname();
  const query = useSearchParams();
  const active = inventory ? inventoryHref(inventory) : currentSection(path, query);
  const home = access === "admin" ? "/admin" : access === "picking" ? "/scan" : "/sizes";
  return <header className={styles.header}>
    <div className={styles.bar}>
      <Link href={home} prefetch={false} className={styles.brand}><Icon icon="overview"/>Склад</Link>
      <span className={styles.name}>{name}</span>
      <form action={logout}><button type="submit">Выйти</button></form>
    </div>
    <nav className={styles.links} data-access={access} aria-label="Разделы склада">
      {sectionsFor(access).map(({ icon, href, title }) => {
        const current = active === href;
        const label = <><Icon icon={icon}/><span>{title}</span></>;
        if (lock && !current && href.startsWith("/inventory?mode=") && href !== inventoryHref("history"))
          return <span className={styles.item} key={href} aria-disabled="true" title={lock}>{label}</span>;
        return <Link key={href} className={styles.item} href={href} prefetch={false}
          aria-current={current ? "page" : undefined}>{label}</Link>;
      })}
    </nav>
  </header>;
}
