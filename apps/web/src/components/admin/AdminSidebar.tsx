import { NavLink } from 'react-router';
import { ChevronDown, ExternalLink, Radio, Star } from 'lucide-react';
import type { AdminUser } from '@radio/types';
import { NAV_SECTIONS, canAccessItem, type NavItem } from './navigation';
import { useInboxes } from './InboxProvider';

const AZURACAST_URL = import.meta.env.VITE_STATION_URL || 'http://localhost';

interface Props {
  user: AdminUser;
  close: () => void;
  favorites: string[];
  collapsed: string[];
  toggleFavorite: (path: string) => void;
  toggleGroup: (title: string) => void;
}

export function AdminSidebar({ user, close, favorites, collapsed, toggleFavorite, toggleGroup }: Props) {
  const inboxes = useInboxes();
  const sections = NAV_SECTIONS.map(section => ({
    ...section, items: section.items.filter(item => canAccessItem(user, item)),
  })).filter(section => section.items.length > 0);
  const pinned = sections.flatMap(section => section.items).filter(item => favorites.includes(item.to));
  if (pinned.length) sections.unshift({ title: 'Favoritos', items: pinned });

  function row({ label, to, icon: Icon }: NavItem) {
    const count = inboxes.find(item => item.path === to)?.count;
    const favorite = favorites.includes(to);
    return (
      <div key={to} className="group flex items-center rounded-md hover:bg-accent has-[[aria-current=page]]:bg-primary/10">
        <NavLink to={to} end={to === '/admin/schedule'} onClick={close}
          className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-primary">
          <Icon className="size-4 shrink-0" />
          <span>{label}</span>
          {!!count && <span className="ml-auto font-mono text-xs text-primary">{count}</span>}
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
        <p className="truncate text-sm font-semibold">{user.stationName || 'Radio'}</p>
      </div>
      <nav className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3" aria-label="Panel de administración">
        {sections.map(({ title, items }) => (
          <div key={title}>
            <button type="button" aria-expanded={!collapsed.includes(title)} onClick={() => toggleGroup(title)}
              className="flex min-h-9 w-full items-center justify-between rounded-md px-2 text-xs font-medium uppercase tracking-wider text-faint hover:text-foreground">
              {title}<ChevronDown className={collapsed.includes(title) ? 'size-4 -rotate-90' : 'size-4'} />
            </button>
            {!collapsed.includes(title) && items.map(row)}
          </div>
        ))}
      </nav>
      <a href={AZURACAST_URL} target="_blank" rel="noopener noreferrer"
        className="flex items-center gap-3 border-t border-border p-4 text-sm text-muted-foreground hover:text-foreground">
        <ExternalLink className="size-4" /> Panel AzuraCast
      </a>
    </div>
  );
}
