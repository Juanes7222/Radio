import { NavLink } from 'react-router';
import { MmmLogo } from './OptimizedLogo';
import { LEGAL_LINKS } from '@/lib/navigation';

interface AppFooterProps {
  stationName?: string;
}

export function AppFooter({ stationName }: AppFooterProps) {
  return (
    <footer className="border-t border-border/70 bg-card/20">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-10 gap-y-5 px-5 py-7 sm:px-8">
        <div className="flex min-w-0 items-center gap-4">
          <NavLink to="/info/who-we-are" className="shrink-0 rounded-sm" aria-label="Conoce la emisora">
            <MmmLogo className="h-11 w-auto object-contain opacity-80" />
          </NavLink>
          <div className="text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
            <p className="font-semibold text-foreground">Movimiento Misionero Mundial</p>
            <p>Cartago · {stationName || 'La Voz de la Verdad'} · {new Date().getFullYear()}</p>
          </div>
        </div>
        <nav className="grid w-full gap-x-4 text-sm min-[360px]:grid-cols-2 sm:flex sm:w-auto sm:flex-wrap sm:gap-x-6" aria-label="Legal">
          {LEGAL_LINKS.map(({ to, label }) => (
            <NavLink key={to} to={to}
              className="inline-flex min-h-11 items-center text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline aria-[current=page]:font-semibold aria-[current=page]:text-primary aria-[current=page]:underline">
              {label}
            </NavLink>
          ))}
        </nav>
      </div>
    </footer>
  );
}
