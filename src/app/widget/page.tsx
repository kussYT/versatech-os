import type { Metadata, Viewport } from "next";
import { WidgetClient } from "@/components/widget/widget-client";
import { requireAuthenticatedUser } from "@/lib/auth/dal";
import { parseWidgetSize } from "@widgets/types";

export const metadata: Metadata = {
  title: "Aujourd'hui",
  manifest: "/widget/manifest.webmanifest",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#d9e7f6" },
    { media: "(prefers-color-scheme: dark)", color: "#07101c" },
  ],
  width: "device-width",
  initialScale: 1,
};

export const dynamic = "force-dynamic";

export default async function WidgetPage({ searchParams }: PageProps<"/widget">) {
  await requireAuthenticatedUser();
  const params = await searchParams;
  const format = typeof params.format === "string" ? params.format : null;

  return <WidgetClient initialSize={parseWidgetSize(format)} />;
}
