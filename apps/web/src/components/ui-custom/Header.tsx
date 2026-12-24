import { useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useLocation } from 'react-router';
import { PUBLIC_DESTINATIONS } from '@/lib/navigation';
import { ShareModal } from './SharedModla';
import { StationLogo } from './OptimizedLogo';
import { MobileNavDrawer } from './MobileNavDrawer';

interface HeaderProps {
  stationName?: string;
  /**
   * Required on purpose. It used to be optional and the action was rendered
   * conditionally on it, so any page that mounted the header without the
   * callback silently lost the prayer action. PublicLayout is the only owner
   * of this chrome and always provides it.
   */
  onOpenPrayer: () => void;
}

export function Header({ stationName = 'La Voz de la Verdad', onOpenPrayer }: HeaderProps) {
  const location = useLocation();
  const isHome = location.pathname === '/';

  const [shareOpen, setShareOpen] = useState(false);

  return (
    <>
      <ShareModal
        open={shareOpen}
        onOpenChange={setShareOpen}
        stationName={stationName}
      />

      <motion.header
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        className="sticky top-0 z-50 w-full border-b backdrop-blur-xl bg-background/70 border-border/50 supports-[backdrop-filter]:bg-background/60 will-change-transform"
      >
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label={`${stationName}, inicio`} className="flex min-h-11 min-w-0 items-center gap-2 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
            {!isHome && (
              <span className="hidden h-10 w-[72px] shrink-0 items-center justify-center sm:flex lg:hidden xl:flex">
                <StationLogo className="w-full h-full object-contain" />
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate font-display text-xl leading-tight sm:text-2xl">{stationName}</span>
              <span className="block font-mono text-[11px] uppercase tracking-widest text-muted-foreground">24/7 · Cartago</span>
            </span>
          </Link>

          {/* Destinations read from the same source as the drawer and the
              footer, so a route added there lands here too. The hairline
              separates them from the station's own actions. */}
          <div className="hidden lg:flex self-stretch">
            <nav className="header-nav" aria-label="Secciones de la emisora">
              {PUBLIC_DESTINATIONS.map(({ to, label }) => (
                <Link
                  key={to}
                  to={to}
                  className="header-nav__link"
                  aria-current={location.pathname === to ? 'page' : undefined}
                >
                  {label}
                </Link>
              ))}
            </nav>

            <div className="header-actions">
              <button type="button" className="header-actions__item" onClick={() => setShareOpen(true)}>
                Compartir
              </button>
              <button type="button" className="header-actions__item" onClick={onOpenPrayer}>
                Pedir oración
              </button>
            </div>
          </div>

          <div className="lg:hidden flex items-center gap-2">
            <MobileNavDrawer
              stationName={stationName}
              onOpenShare={() => setShareOpen(true)}
              onOpenPrayer={onOpenPrayer}
            />
          </div>
        </div>
      </motion.header>
    </>
  );
}
