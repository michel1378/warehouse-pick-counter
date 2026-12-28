import Link from "next/link";
import { logout } from "@/app/actions";

export function AdminNav({ name }: { name: string }) {
  return <header className="admin-header"><Link href="/admin" className="brand">Рабочая панель</Link><nav><Link href="/admin">Сборка заказов</Link><Link href="/admin/statistics">Статистика товаров</Link><Link href="/admin/order-search">Поиск заказа</Link><Link href="/inventory">Складской учёт</Link><Link href="/admin/availability">Наличие</Link><Link href="/admin/sizes">Подбор размера</Link><Link href="/admin/employees">Сотрудники</Link></nav><span className="admin-name">{name}</span><form action={logout}><button className="secondary">Выйти</button></form></header>;
}
