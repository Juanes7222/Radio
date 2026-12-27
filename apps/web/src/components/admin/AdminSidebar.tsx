import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { NavLink, useLocation } from 'react-router';
import { ChevronDown, ExternalLink, Radio, Star } from 'lucide-react';
import type { AdminUser } from '@radio/types';
import { NAV_SECTIONS, canAccessItem, type NavItem } from './navigation';
import { useInboxes } from './InboxProvider';

const AZURACAST_URL = import.meta.env.VITE_STATION_URL || 'http://localhost';

interface Props {
  rail?: boolean;
  user: AdminUser;
  close: () => void;
  favorites: string[];
  collapsed: string[];
  toggleFavorite: (path: string) => void;
  toggleGroup: (title: string) => void;
}

export function AdminSidebar({ rail, user, close, favorites, collapsed, toggleFavorite, toggleGroup }: Props) {
  const inboxes = useInboxes();
  const { pathname } = useLocation();
  const sections = NAV_SECTIONS.map(section => ({
    ...section, items: section.items.filter(item => canAccessItem(user, item)),
  })).filter(section => section.items.length > 0);
  const pinned = sections.flatMap(section => section.items).filter(item => favorites.includes(item.to));
  if (!rail && pinned.length) sections.unshift({ title: 'Favoritos', items: pinned });

  function row({ label, to, icon: Icon }: NavItem) {
    const count = inboxes.find(item => item.path === to)?.count;
    if (rail) {
      return (
        <Tooltip key={to} delayDuration={180}>
          <TooltipTrigger asChild>
            <NavLink to={to} end={to === '/admin/schedule'} aria-label={count ? `${label}, ${count} pendientes` : label}
              className="relative mx-auto grid size-11 max-w-full place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary">
              <Icon aria-hidden="true" className="size-[18px]" />
              {!!count && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-primary" />}
            </NavLink>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>{label}</TooltipContent>
        </Tooltip>
      );
    }
    const favorite = favorites.includes(to);
    return (
      <div key={to} className="group flex items-center rounded-md hover:bg-accent has-[[aria-current=page]]:bg-primary/10">
        <NavLink to={to} end={to === '/admin/schedule'} onClick={close}
          className="flex min-h-9 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-primary">
          <Icon className="size-4 shrink-0" />
          <span>{label}</span>
          {!!count && <span className="ml-auto min-w-5 rounded-md bg-primary/10 px-1 text-center text-xs font-medium tabular-nums text-primary">{count}</span>}
        </NavLink>
        <button type="button" aria-label={`${favorite ? 'Quitar de' : 'Añadir a'} favoritos, ${label}`}
          aria-pressed={favorite} onClick={() => toggleFavorite(to)}
          className="grid size-8 shrink-0 place-items-center rounded-md text-faint hover:bg-muted hover:text-primary aria-pressed:text-primary lg:opacity-0 lg:focus-visible:opacity-100 lg:group-hover:opacity-100 lg:aria-pressed:opacity-100">
          <Star className={favorite ? 'size-3.5 fill-current' : 'size-3.5'} />
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col border-r border-border bg-background">
      <div className="flex min-h-16 items-center gap-3 border-b border-border px-4 max-lg:pr-12">
        <Radio className="size-6 shrink-0 text-primary" />
        <p className={rail ? "sr-only" : "truncate text-sm font-semibold"}>{user.stationName || 'Radio'}</p>
      </div>
      <nav className={`min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain ${rail ? 'px-1' : 'px-3'}`} aria-label="Panel de administración">
        {sections.map(({ title, items }) => (
          <div key={title} className="py-2">
            {!rail && <button type="button" aria-expanded={!collapsed.includes(title)} onClick={() => toggleGroup(title)}
              className="flex min-h-9 w-full items-center justify-between rounded-md px-2 text-xs font-semibold tracking-wide text-faint hover:text-foreground">
              <span>{title}{collapsed.includes(title) && items.some(item => item.to === pathname) && <span className="text-primary"> · {items.find(item => item.to === pathname)?.label}</span>}</span><ChevronDown className={collapsed.includes(title) ? 'size-4 -rotate-90' : 'size-4'} />
            </button>}
            {(rail || !collapsed.includes(title)) && items.map(row)}
          </div>
        ))}
      </nav>
      <a title="Panel AzuraCast" href={AZURACAST_URL} target="_blank" rel="noopener noreferrer"
        className="flex items-center gap-3 border-t border-border p-4 text-sm text-muted-foreground hover:text-foreground">
        <ExternalLink className="size-4 shrink-0" /><span className={rail ? "sr-only" : ""}>Panel AzuraCast</span>
      </a>
    </div>
  );
}
