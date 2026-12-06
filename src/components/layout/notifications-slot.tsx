import { Suspense } from "react";
import { NotificationsMenu } from "@/components/layout/notifications-menu";
import { loadNotificationItems } from "@/lib/queries/dashboard-home";
import type { DashboardNotificationItem } from "@/lib/queries/dashboard-home";

async function loadNotificationsSafe(): Promise<DashboardNotificationItem[]> {
  try {
    return await loadNotificationItems();
  } catch (error) {
    // Les notifications du header ne doivent jamais bloquer l'application.
    console.error("loadNotificationItems failed", error);
    return [];
  }
}

async function NotificationsData() {
  const items = await loadNotificationsSafe();
  return <NotificationsMenu items={items} />;
}

/** Charge les notifications hors du chemin critique du layout (stream + fallback vide). */
export function NotificationsSlot() {
  return (
    <Suspense fallback={<NotificationsMenu items={[]} />}>
      <NotificationsData />
    </Suspense>
  );
}
