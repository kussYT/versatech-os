import type { Metadata, Viewport } from "next";
import { WidgetClient } from "@/components/widget/widget-client";
import { parseWidgetSize } from "@widgets/types";

export const metadata: Metadata = {
  title: "Aujourd'hui",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export const dynamic = "force-dynamic";

/**
 * Coquille de la fenêtre native Windows (W-5). Aucune donnée ni session ici : le jeton est dans le Credential Manager,
 * la fenêtre native lit `/api/v1/cockpit` et transmet la réponse par le pont WebView2 (`shared/host-bridge.ts`).
 */
export default async function WidgetHostPage({ searchParams }: PageProps<"/widget/host">) {
  const params = await searchParams;
  const format = typeof params.format === "string" ? params.format : null;

  return <WidgetClient source="host" initialSize={parseWidgetSize(format)} />;
}
