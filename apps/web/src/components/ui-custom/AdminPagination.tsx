import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from '@/components/ui/pagination';
import { Button } from '@/components/ui/button';

interface AdminPaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  /** Texto informativo a la izquierda (ej: "5 dispositivos · Página 1 de 3") */
  label?: string;
}

type PageItem = number | 'ellipsis';

function buildPageItems(current: number, total: number): PageItem[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const wanted = new Set([1, 2, current - 1, current, current + 1, total - 1, total]);
  const sorted = [...wanted].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const items: PageItem[] = [];
  let previous = 0;
  for (const p of sorted) {
    if (p - previous > 1) items.push('ellipsis');
    items.push(p);
    previous = p;
  }
  return items;
}

/**
 * Paginación consistente para las tablas del panel admin: texto informativo,
 * números de página con elipsis y controles Anterior/Siguiente en español.
 */
export function AdminPagination({ page, totalPages, onPageChange, label }: AdminPaginationProps) {
  const safeTotal = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotal);
  const items = buildPageItems(safePage, safeTotal);

  const goTo = (target: number) => {
    if (target >= 1 && target <= safeTotal && target !== safePage) {
      onPageChange(target);
    }
  };

  if (safeTotal === 1) return label ? <p className="mt-3 text-xs text-faint">{label}</p> : null;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
      {label && <p className="text-xs text-faint" role="status">{label}</p>}
      <Pagination aria-label="Paginación" className="mx-0 w-auto max-w-full">
        <PaginationContent className="flex-wrap">
          <PaginationItem>
            <Button type="button" variant="ghost" size="sm" disabled={safePage <= 1}
              onClick={() => goTo(safePage - 1)} aria-label="Página anterior">
              <ChevronLeft /><span className="hidden sm:inline">Anterior</span>
            </Button>
          </PaginationItem>
          {items.map((item, index) =>
            item === 'ellipsis' ? (
              <PaginationItem className="hidden sm:block" key={`ellipsis-${index}`}>
                <PaginationEllipsis />
              </PaginationItem>
            ) : (
              <PaginationItem key={item} className={item === safePage ? '' : 'hidden sm:block'}>
                <Button type="button" variant={item === safePage ? 'outline' : 'ghost'} size="icon"
                  aria-current={item === safePage ? 'page' : undefined} onClick={() => goTo(item)}
                  aria-label={`Ir a la página ${item}`}>
                  {item}
                </Button>
              </PaginationItem>
            )
          )}

          <PaginationItem>
            <Button type="button" variant="ghost" size="sm" disabled={safePage >= safeTotal}
              onClick={() => goTo(safePage + 1)} aria-label="Página siguiente">
              <span className="hidden sm:inline">Siguiente</span><ChevronRight />
            </Button>
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
}
