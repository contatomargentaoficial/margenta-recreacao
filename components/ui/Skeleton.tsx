import { cn } from '@/lib/utils';

/** Bloco cinza pulsando no lugar do conteúdo enquanto os dados chegam. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-gray-200', className)} aria-hidden="true" />;
}

/** Cartões de carregamento (lista de eventos ou convites). */
export function SkeletonCartoes({ quantidade = 3 }: { quantidade?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label="Carregando">
      {Array.from({ length: quantidade }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-gray-100 bg-white p-5 space-y-3">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-4" /><Skeleton className="h-4" />
            <Skeleton className="h-4" /><Skeleton className="h-4" />
          </div>
          <Skeleton className="h-9 w-1/2" />
        </div>
      ))}
    </div>
  );
}
