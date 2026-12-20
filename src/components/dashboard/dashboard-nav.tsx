"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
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
  const ref = useRef<HTMLElement>(null);
  // En pantallas angostas el menu se desliza: centra la seccion actual para que siempre se vea
  useEffect(() => {
    const nav = ref.current;
    const cur = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !cur || nav.scrollWidth <= nav.clientWidth) return;
    const offset = cur.getBoundingClientRect().left - nav.getBoundingClientRect().left;
    nav.scrollTo({ left: nav.scrollLeft + offset - (nav.clientWidth - cur.offsetWidth) / 2 });
  }, [path]);
  return (
    <nav ref={ref} aria-label="Menú principal" className="menu">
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
