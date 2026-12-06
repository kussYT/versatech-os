import { Skeleton } from "@/components/ui/skeleton";

export default function CalendrierLoading() {
  return (
    <div className="mx-auto flex max-w-[92rem] flex-col gap-4" aria-busy="true" aria-label="Chargement agenda">
      <div className="space-y-2">
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <Skeleton className="h-28 rounded-card" />
      <Skeleton className="h-64 rounded-card" />
    </div>
  );
}
