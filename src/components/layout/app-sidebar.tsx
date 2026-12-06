"use client";

import { usePathname } from "next/navigation";
import { SidebarNav } from "@/components/layout/sidebar-nav";

export function AppSidebar() {
  const pathname = usePathname();

  return (
    <aside className="vos-sidebar hidden overflow-hidden rounded-[1.55rem] lg:fixed lg:inset-y-3 lg:left-3 lg:z-20 lg:flex lg:w-64 lg:flex-col">
      <Brand />
      {/* Compte dans le header (UserMenu) — la maquette ne met que Paramètres en bas. */}
      <SidebarNav pathname={pathname} />
    </aside>
  );
}

export function Brand() {
  return (
    <div className="flex items-center gap-3 px-5 pt-5 pb-4">
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-white to-[#b5cced] text-base font-bold text-[#153a75] shadow-[0_2px_8px_rgb(16_37_78/0.35)]"
        aria-hidden="true"
      >
        V
      </span>
      <div className="min-w-0">
        <p className="text-[0.95rem] leading-tight font-semibold tracking-tight text-white">
          VersaTech OS
        </p>
        <p className="text-meta leading-tight text-[#b8cae8]">Cockpit studio</p>
      </div>
    </div>
  );
}
