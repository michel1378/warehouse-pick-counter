import Link from "next/link";
import { redirect } from "next/navigation";
import { loginEmployee } from "@/app/actions";
import { LoginForm } from "@/components/LoginForm";
import { getSession } from "@/lib/session";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?:string }> }) {
  const forAvailability = (await searchParams).next === "availability";
  const session = await getSession();
  if (session && forAvailability) redirect("/availability");
  if (session?.role === "employee") redirect(session.permissions?.includes("picking") ? "/scan" : "/sizes");
  if (session?.role === "admin") redirect("/admin");
  return (
    <main className="center-page">
      <div className="login-wrap">
        <p className="eyebrow">Склад</p><h1>Вход сотрудника</h1>
        <LoginForm forAvailability={forAvailability} action={loginEmployee} label="Войти" />
        <Link href={forAvailability ? "/admin/login?next=availability" : "/admin/login"} className="muted-link">Вход администратора</Link>
      </div>
    </main>
  );
}
