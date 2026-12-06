import { Skeleton } from "@/components/ui/skeleton";

/** Silhouette proche Aujourd’hui : titre, priorité+agenda, 4 KPI, actions. */
export default function Loading() {
  return (
    <div
      className="mx-auto flex max-w-[92rem] flex-col gap-4 sm:gap-5 lg:gap-6"
      aria-busy="true"
      aria-label="Chargement"
    >
      <div className="space-y-2">
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)] lg:gap-5">
        <Skeleton className="h-44 rounded-card" />
        <Skeleton className="h-44 rounded-card" />
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-24 rounded-card" />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)] lg:gap-5">
        <Skeleton className="h-48 rounded-card" />
        <Skeleton className="h-48 rounded-card" />
      </div>
    </div>
  );
}
