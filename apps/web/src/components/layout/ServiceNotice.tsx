import type { ReactNode } from 'react';
import type { SignalState } from '@radio/types';
import { SignalArtwork } from './SignalArtwork';

interface ServiceNoticeProps {
  state?: SignalState;
  message: string;
  children?: ReactNode;
  action?: { label: string; run: () => void };
}

export function ServiceNotice({ state, message, children, action }: ServiceNoticeProps) {
  return (
    <div className={state ? 'border-b border-border/70 bg-surface-sunken px-4' : 'sr-only'}>
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center gap-x-3 py-1">
          {state && <SignalArtwork state={state} className="w-10 shrink-0 text-primary" />}
          <p className="min-w-0 flex-1 basis-44 py-2 text-sm font-medium" role="status">{message}</p>
          {state && action && (
            <button type="button" className="min-h-11 rounded-sm px-2 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" onClick={action.run}>
              {action.label}
            </button>
          )}
        </div>
        {state && children && <div className="pb-2 text-muted-foreground">{children}</div>}
      </div>
    </div>
  );
}
