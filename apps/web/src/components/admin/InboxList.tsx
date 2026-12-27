import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';

interface FilterProps<T extends string> {
  value: T | 'all';
  options: { value: T; label: string; count?: number }[];
  onChange: (value: T | 'all') => void;
  children?: ReactNode;
  category?: string;
}

export function InboxFilters<T extends string>({ value, options, onChange, children, category }: FilterProps<T>) {
  const pending = options.find(option => option.value === 'PENDIENTE');
  const secondary = value !== 'all' && value !== pending?.value;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {pending && <Button variant={value === pending.value ? 'secondary' : 'ghost'} size="sm"
        aria-pressed={value === pending.value} onClick={() => onChange(pending.value)}>
        Pendientes {pending.count !== undefined && <span className="text-primary">{pending.count}</span>}
      </Button>}
      <Button variant={value === 'all' ? 'secondary' : 'ghost'} size="sm"
        aria-pressed={value === 'all'} onClick={() => onChange('all')}>Todas</Button>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className={secondary || category ? 'text-primary' : ''}>
            <SlidersHorizontal />Filtros{(secondary || category) && ` · ${Number(secondary) + Number(!!category)}`}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="Filtros" className="max-h-[75dvh] space-y-3 overflow-y-auto">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Estado</legend>
            {[{ value: 'all' as const, label: 'Todas', count: undefined }, ...options].map(option => (
              <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="inbox-status" checked={value === option.value}
                  onChange={() => onChange(option.value)} className="size-4 accent-primary" />
                {option.label}<span className="ml-auto tabular-nums text-faint">{option.count}</span>
              </label>
            ))}
          </fieldset>
          {children}
        </PopoverContent>
      </Popover>
      {secondary && <span className="text-xs text-primary">{options.find(option => option.value === value)?.label}</span>}
      {category && <span className="text-xs text-primary">{category}</span>}
    </div>
  );
}

interface InboxItem {
  id: string;
  name: string;
  text: string;
  unread: boolean;
  selected: boolean;
  time: string;
  date: string;
  status: string;
  dot: string;
  category?: string;
}

interface InboxListProps<T> {
  items: T[];
  describe: (item: T) => InboxItem;
  onToggle: (id: string) => void;
  busy: boolean;
  actions: (item: T) => ReactNode;
  extra?: (item: T) => ReactNode;
}

export function InboxList<T extends { id: string }>({ items, describe, onToggle, busy, actions, extra }: InboxListProps<T>) {
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [wide, setWide] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= 760));
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);

  const active = items.find(item => item.id === current) ?? (wide ? items[0] : undefined);
  const detail = active && describe(active);
  const content = active && detail && (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">{actions(active)}</div>
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere]">{detail.text}</p>
      {extra?.(active)}
    </>
  );
  return (
    <div ref={container} className={wide ? 'grid grid-cols-[minmax(18rem,40%)_minmax(0,1fr)] items-start gap-4' : ''}>
      <div className="divide-y divide-border rounded-xl border border-border bg-card">
        {items.map(item => {
          const row = describe(item);
          const reading = active?.id === row.id;
          return (
            <article key={row.id} className={`flex gap-3 px-3 first:rounded-t-xl last:rounded-b-xl hover:bg-accent ${reading || row.selected ? 'bg-primary/5' : ''}`}>
              <Checkbox className="relative mt-4 after:absolute after:-inset-2" aria-label={`Seleccionar mensaje de ${row.name}`} disabled={busy}
                checked={row.selected} onCheckedChange={() => onToggle(row.id)} />
              <button type="button" aria-haspopup={wide ? undefined : 'dialog'} aria-current={reading || undefined}
                className="min-w-0 flex-1 space-y-1.5 rounded-md py-3 text-left text-sm"
                onClick={event => {
                  trigger.current = event.currentTarget;
                  setCurrent(row.id);
                  if (wide && event.detail === 0) {
                    requestAnimationFrame(() => container.current?.querySelector<HTMLElement>('[data-detail]')?.focus());
                  }
                }}>
                <span className="flex items-center gap-2">
                  {row.unread && <span className="size-2 shrink-0 rounded-full bg-primary"><span className="sr-only">Sin leer</span></span>}
                  <span className={`truncate font-semibold ${reading ? 'text-primary' : ''}`}>{row.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-faint">{row.time}</span>
                </span>
                <span className="line-clamp-2 leading-5 text-muted-foreground [overflow-wrap:anywhere]">{row.text}</span>
                <span className="flex items-center gap-2 text-xs text-faint">
                  <span aria-hidden className={`size-1.5 rounded-full ${row.dot}`} />
                  {row.status}{row.category && ` · ${row.category}`}
                </span>
              </button>
            </article>
          );
        })}
      </div>
      {wide ? detail && (
        <article key={detail.id} data-detail tabIndex={-1} aria-label={detail.name}
          onKeyDown={event => {
            if (event.key === 'Escape' && !event.defaultPrevented && event.target === event.currentTarget) trigger.current?.focus();
          }}
          className="sticky top-20 max-h-[calc(100dvh-6rem)] space-y-4 overflow-y-auto rounded-xl border border-border bg-card p-5 [overflow-wrap:anywhere]">
          <header>
            <h2 className="text-lg font-semibold">{detail.name}</h2>
            <p className="text-sm text-muted-foreground">{detail.date}{detail.category && ` · ${detail.category}`}</p>
          </header>
          {content}
        </article>
      ) : (
        <Sheet open={!!detail} onOpenChange={open => !open && setCurrent(null)}>
          <SheetContent className="w-full gap-4 overflow-y-auto p-5 [overflow-wrap:anywhere]"
            onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus({ preventScroll: true }); }}>
            <SheetTitle className="pr-7">{detail?.name}</SheetTitle>
            <SheetDescription>{detail?.date}{detail?.category && ` · ${detail.category}`}</SheetDescription>
            {content}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
