"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { logoutAction } from "@/modules/staff/actions";

/** Avatar del dueño con menú desplegable (nombre del negocio y salir). */
export function UserMenu({ initial, name, business }: { initial: string; name: string; business: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="user-menu" ref={ref}>
      <button type="button" className="user-trigger" aria-haspopup="true" aria-expanded={open} aria-label={`Cuenta de ${name}`} onClick={() => setOpen((o) => !o)}>
        <span className="avatar topbar-avatar" aria-hidden="true">
          {initial}
        </span>
        <Icon name="chevron-down" size={16} />
      </button>
      {open && (
        <div className="user-pop">
          <p className="user-pop-name">{name}</p>
          <p className="user-pop-biz">{business}</p>
          <form action={logoutAction}>
            <button type="submit" className="secondary logout">
              <Icon name="logout" size={16} />
              Salir
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
