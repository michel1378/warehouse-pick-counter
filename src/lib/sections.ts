export type Access = "admin" | "picking" | "catalog";

export const operations = {
  receive: "Приёмка",
  pick: "Сборка по QR",
  return: "Возврат по QR",
  return_list: "Возврат списком",
} as const;

export const inventoryViews = { overview: "Складской учёт", ...operations, history: "История операций" };
export type InventoryView = keyof typeof inventoryViews;

export function inventoryView(value: unknown): InventoryView {
  return typeof value === "string" && Object.hasOwn(inventoryViews, value) ? value as InventoryView : "overview";
}

export function inventoryHref(view: InventoryView) {
  return view === "overview" ? "/inventory" : "/inventory?mode=" + view;
}

function inventorySection(view: InventoryView) {
  return { icon: view, title: inventoryViews[view], href: inventoryHref(view) };
}

// These are navigation choices only. Each destination checks the user's session on the server.
export function sectionsFor(access: Access) {
  const availability = access === "admin" ? "/admin/availability" : "/availability";
  const catalog = [
    { icon: "stock", title: "Наличие", href: availability },
    { icon: "catalog", title: "Карточки товаров", href: availability + "?view=cards" },
    { icon: "ruler", title: "Подбор размера", href: access === "admin" ? "/admin/sizes" : "/sizes" },
  ] as const;
  if (access === "catalog") return catalog;
  const warehouse = [
    ...catalog, inventorySection("overview"), inventorySection("receive"),
    inventorySection("pick"), inventorySection("return"), inventorySection("return_list"),
    { icon: "batches", title: "Партии и печать QR", href: "/inventory/batches" },
    { icon: "label", title: "Пробная этикетка", href: "/inventory/labels/sample" },
    inventorySection("history"),
  ] as const;
  if (access === "picking") return [...warehouse, { icon: "barcode", title: "Сборка заказов", href: "/scan" }] as const;
  return [
    ...warehouse,
    { icon: "search", title: "Поиск заказа", href: "/admin/order-search" },
    { icon: "chart", title: "Статистика товаров", href: "/admin/statistics" },
    { icon: "report", title: "Статистика сборки", href: "/admin" },
    { icon: "staff", title: "Сотрудники", href: "/admin/employees" },
  ] as const;
}

export function currentSection(path: string, query: Pick<URLSearchParams, "get">) {
  if (path === "/inventory") return inventoryHref(inventoryView(query.get("mode")));
  if (path.startsWith("/inventory/labels/") && path !== "/inventory/labels/sample") return "/inventory/batches";
  if (path.startsWith("/admin/employees/")) return "/admin/employees";
  if (path === "/admin/sizes-preview") return "/admin/sizes";
  if (path.endsWith("/availability") && query.get("view") === "cards") return path + "?view=cards";
  return path;
}
