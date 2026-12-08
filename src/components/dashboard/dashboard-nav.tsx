"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/icon";

const ITEMS: { href: string; label: string; icon: IconName; exact?: boolean }[] = [
  { href: "/dashboard", label: "Inicio", icon: "home", exact: true },
  { href: "/dashboard/customers", label: "Clientes", icon: "users" },
  { href: "/dashboard/staff", label: "Empleados", icon: "user" },
  { href: "/dashboard/cards", label: "Tarjetas", icon: "card" },
  { href: "/dashboard/metrics", label: "Métricas", icon: "chart" },
  { href: "/scan", label: "Escáner", icon: "scan" },
  { href: "/dashboard/billing", label: "Facturación", icon: "wallet" },
];

export function DashboardNav() {
  const path = usePathname();
  return (
    <nav aria-label="Menú principal" className="menu">
      {ITEMS.map((i) => {
        const current = i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`);
        return (
          <Link key={i.href} href={i.href} aria-current={current ? "page" : undefined}>
            <Icon name={i.icon} size={18} />
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
