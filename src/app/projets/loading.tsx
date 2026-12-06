import { Skeleton } from "@/components/ui/skeleton";

export default function ProjetsLoading() {
  return (
    <div className="mx-auto flex max-w-[92rem] flex-col gap-4" aria-busy="true" aria-label="Chargement projets">
      <div className="space-y-2">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-40 rounded-card" />
        ))}
      </div>
    </div>
  );
}
