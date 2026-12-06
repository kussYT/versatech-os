"use client";

import type { ReactNode } from "react";
import { GlobalSearch } from "@/components/layout/global-search";
import { NotificationsMenu } from "@/components/layout/notifications-menu";
import { QuickCreateMenu } from "@/components/layout/quick-create-menu";
import { UserMenu } from "@/components/layout/user-menu";
import type { SessionUser } from "@/lib/auth/types";

type AppTopbarProps = {
  user: SessionUser;
  /** Slot RSC/Suspense fourni par le layout ; fallback cloche vide si absent. */
  notifications?: ReactNode;
};

export function AppTopbar({ user, notifications }: AppTopbarProps) {
  return (
    <div className="sticky top-0 z-30 px-3 pt-[max(0.35rem,env(safe-area-inset-top))] sm:px-5 sm:pt-[max(0.65rem,env(safe-area-inset-top))] lg:px-6 lg:pt-3.5">
      <header className="glass-topbar">
        <div className="flex min-h-10 items-center gap-1 px-1.5 sm:min-h-[3.25rem] sm:gap-2 sm:px-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-0.5 sm:gap-2">
            <GlobalSearch />
            {notifications ?? <NotificationsMenu items={[]} />}
            <UserMenu user={user} />
          </div>
          <QuickCreateMenu />
        </div>
      </header>
    </div>
  );
}
