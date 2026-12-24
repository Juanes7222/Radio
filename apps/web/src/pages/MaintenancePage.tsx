import { useEffect, useRef } from 'react';
import { ArrowUpRight, RotateCw } from 'lucide-react';
import { SERVICE_MESSAGES, type MaintenanceStatus, type SignalState } from '@radio/types';
import { StationLogo } from '@/components/ui-custom/OptimizedLogo';
import { SignalArtwork } from '@/components/layout/SignalArtwork';
import { SOCIAL_LINKS } from '@/utils/socialLinks';
import './service-status.css';

interface MaintenancePageProps {
  status: MaintenanceStatus;
  offline: boolean;
  unverified: boolean;
  checking: boolean;
  announcement: string;
  onCheck: () => void;
}

export default function MaintenancePage({
  status, offline, unverified, checking, announcement, onCheck,
}: MaintenancePageProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const state: SignalState = offline ? 'offline' : checking ? 'checking' : unverified ? 'unavailable' : 'maintenance';
  const title = offline ? SERVICE_MESSAGES.offline
    : unverified ? 'No pudimos verificar el mantenimiento' : status.title.trim() || 'Mantenimiento';
  const description = offline ? 'Vuelve a conectar tu dispositivo para consultar el estado de la emisora.'
    : unverified ? 'El último estado confirmado era mantenimiento. Volveremos a comprobarlo.' : status.message;
  const note = !offline && !unverified ? status.footerNote.trim() : '';

  return (
    <main className="service-page bg-background text-foreground" data-signal={state}>
      <header className="service-brand">
        <StationLogo className="h-auto w-40 md:w-44" priority />
      </header>
      <div className="service-composition">
        <SignalArtwork state={state} className="service-artwork" />
        <div className="service-copy min-w-0">
          {state === 'maintenance' && title.toLocaleLowerCase('es') !== 'mantenimiento' && (
            <p className="mb-3 font-mono text-sm tracking-wide text-primary">
              <span className="mr-2 inline-block h-px w-5 align-middle bg-primary" aria-hidden />
              Mantenimiento
            </p>
          )}
          <h1 ref={heading} tabIndex={-1} className="service-title font-display tracking-tight outline-none">
            {title}
          </h1>
          {description.trim() && <p className="mt-5 max-w-prose whitespace-pre-wrap text-base leading-relaxed text-foreground/85 sm:text-lg">{description}</p>}
          {note && <p className="mt-4 max-w-prose whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{note}</p>}
          {!offline && (
            <button type="button" aria-disabled={checking} onClick={() => { if (!checking) onCheck(); }}
              className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <RotateCw className="size-4 shrink-0" aria-hidden />
              {checking ? SERVICE_MESSAGES.checking : 'Comprobar estado'}
            </button>
          )}
          <p role="status" className="mt-2 min-h-5 text-sm text-muted-foreground">
            {checking ? 'Consultando el estado de la emisora.' : announcement}
          </p>
        </div>
      </div>
      <footer className="service-footer">
        <p className="font-mono text-sm text-muted-foreground">Canales oficiales</p>
        <nav aria-label="Canales oficiales" className="flex flex-wrap gap-x-4">
          {SOCIAL_LINKS.filter(({ label }) => label !== 'Google Play').map(({ label, href }) => (
            <a key={label} href={href} target="_blank" rel="noopener noreferrer"
              aria-label={`${label} (se abre en otra pestaña)`}
              className="inline-flex min-h-11 items-center gap-1 rounded-sm text-sm font-medium decoration-primary/60 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
            >
              {label}<ArrowUpRight className="size-3 text-primary" aria-hidden />
            </a>
          ))}
        </nav>
      </footer>
    </main>
  );
}
