import { NavLink } from 'react-router';
import type { LucideIcon } from 'lucide-react';

export interface AdminPageTab {
  to: string;
  label: string;
  icon: LucideIcon;
}

interface AdminPageTabsProps {
  sections: AdminPageTab[];
  ariaLabel?: string;
}

/**
 * Horizontal sub-navigation for admin pages split into sub-routes.
 * The route itself is the source of truth, so refresh or deep links keep state.
 */
export default function AdminPageTabs({ sections, ariaLabel = 'Secciones de la página' }: AdminPageTabsProps) {
  return (
    <nav
      aria-label={ariaLabel}
      className="flex flex-wrap items-center justify-between gap-x-2 border-b border-border sm:justify-start sm:gap-x-5"
    >
      {sections.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              isActive
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:border-input hover:text-foreground'
            }`
          }
        >
          <Icon aria-hidden="true" className="hidden size-4 shrink-0 sm:block" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
