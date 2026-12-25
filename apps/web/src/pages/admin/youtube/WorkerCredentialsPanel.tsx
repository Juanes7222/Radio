import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import axios from 'axios';
import type {
  IssuedWorkerCredential, WorkerCredentialAuditEvent, WorkerCredentialInfo, WorkerCredentialsOverview,
} from '@radio/types';
import { ResponsiveTable } from '@/components/admin/ResponsiveTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAdminApi } from '@/hooks/useAdminApi';
import { formatDateTime } from '@/lib/format';

const STATUS = {
  waiting: { label: 'Por conectar', style: 'border-warning/20 bg-warning/10 text-warning' },
  active: { label: 'Confirmada', style: 'border-success/20 bg-success/10 text-success' },
  rotating: { label: 'En rotación', style: 'border-warning/20 bg-warning/10 text-warning' },
  revoked: { label: 'Revocada', style: 'border-destructive/40 bg-destructive/10 text-foreground' },
} satisfies Record<WorkerCredentialInfo['state'], { label: string; style: string }>;

const EVENT_LABELS: Record<WorkerCredentialAuditEvent['action'], string> = {
  imported: 'Credencial importada',
  issued: 'Credencial generada',
  rotated: 'Rotación iniciada',
  confirmed: 'Conexión confirmada',
  retired: 'Llave anterior retirada',
  revoked: 'Acceso revocado',
};

type CredentialAction =
  | { kind: 'create' }
  | { kind: 'rotate' | 'retire-previous' | 'revoke'; credential: WorkerCredentialInfo };

function actionTitle(action: CredentialAction): string {
  switch (action.kind) {
    case 'create': return 'Generar credencial';
    case 'rotate': return action.credential.state === 'revoked' ? 'Restablecer acceso' : 'Rotar credencial';
    case 'retire-previous': return 'Retirar llave anterior';
    case 'revoke': return 'Revocar acceso';
  }
}

function actionDescription(action: CredentialAction): string {
  switch (action.kind) {
    case 'create': return 'Usa el mismo ID que configuraste en el instalador del worker.';
    case 'rotate': return action.credential.state === 'revoked'
      ? 'El worker podrá volver a conectarse con la nueva llave.'
      : 'Si la llave anterior sigue habilitada, el worker podrá usarla hasta que confirme la nueva o venza el plazo.';
    case 'retire-previous': return 'Si el worker todavía usa la llave anterior, se desconectará.';
    case 'revoke': return 'El worker se desconectará y sus llaves dejarán de aceptar cargas y conexiones.';
  }
}

function actionError(err: unknown): string {
  if (axios.isAxiosError<{ error?: string }>(err) && typeof err.response?.data?.error === 'string') {
    return err.response.data.error;
  }
  return 'No pudimos completar el cambio. Actualiza la lista antes de repetirlo.';
}

function WorkerCredentialDialog({ action, onClose, onChange }: {
  action: CredentialAction | null;
  onClose: () => void;
  onChange: (message?: string) => void;
}) {
  const { issueWorkerCredential, rotateWorkerCredential, removeWorkerCredentialAccess } = useAdminApi();
  const dialog = useRef<HTMLDialogElement>(null);
  const secretField = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const titleId = useId();
  const helpId = useId();
  const workerIdField = useId();
  const secretId = useId();
  const [issued, setIssued] = useState<IssuedWorkerCredential | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (action && element && !element.open) {
      element.showModal();
      element.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    }
  }, [action]);

  useEffect(() => {
    if (issued) title.current?.focus();
  }, [issued]);

  const copy = useCallback(async () => {
    const field = secretField.current;
    if (!field) return;
    try {
      await navigator.clipboard.writeText(field.value);
      setCopyStatus('Llave copiada.');
    } catch {
      field.focus();
      field.select();
      setCopyStatus('No pudimos copiarla. La llave está seleccionada para que puedas copiarla.');
    }
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const handleCommand = (event: Event) => {
      if (event.target === secretField.current && (event as Event & { command?: string }).command === '--copy') {
        void copy();
      }
    };
    element.addEventListener('command', handleCommand, true);
    return () => element.removeEventListener('command', handleCommand, true);
  }, [copy]);

  function reset() {
    setIssued(null);
    setError(null);
    setCopyStatus('');
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      if (action.kind === 'create') {
        const workerId = new FormData(event.currentTarget).get('workerId');
        if (typeof workerId !== 'string') return;
        setIssued(await issueWorkerCredential(workerId.trim()));
        onChange();
      } else if (action.kind === 'rotate') {
        setIssued(await rotateWorkerCredential(action.credential));
        onChange();
      } else {
        await removeWorkerCredentialAccess(action.credential, action.kind);
        onChange(action.kind === 'revoke' ? 'Acceso revocado.' : 'Llave anterior retirada.');
        dialog.current?.close();
      }
    } catch (err) {
      setError(actionError(err));
      onChange();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const destructive = action?.kind === 'revoke' || action?.kind === 'retire-previous';
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={helpId}
      onClose={reset}
      onCancel={(event) => { if (submitting.current) event.preventDefault(); }}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg overflow-auto overscroll-contain rounded-xl border border-border bg-card p-5 text-foreground backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-background/75 sm:p-6"
    >
      {action && (
        <>
          <h2 ref={title} id={titleId} tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none">
            {issued ? 'Tu llave está lista' : actionTitle(action)}
          </h2>
          <p id={helpId} className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {issued
              ? <>Pega esta llave como <code>WORKER_SECRET</code> para <strong className="break-all font-medium text-foreground">{issued.credential.workerId}</strong>. Solo se muestra una vez.</>
              : actionDescription(action)}
          </p>
          {issued ? (
            <div className="mt-5 space-y-3">
              <label htmlFor={secretId} className="text-sm font-medium">Llave del worker</label>
              <Input id={secretId} ref={secretField} value={issued.secret} readOnly autoComplete="off" spellCheck={false} className="font-mono text-sm" />
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="h-11 sm:h-9" {...{ command: '--copy', commandfor: secretId }} onClick={() => {
                  if (!('commandForElement' in HTMLButtonElement.prototype)) void copy();
                }}>Copiar llave</Button>
                <Button type="button" variant="outline" className="h-11 sm:h-9" onClick={() => dialog.current?.close()}>Listo</Button>
              </div>
              <p role="status" className="min-h-5 text-sm text-muted-foreground">{copyStatus}</p>
            </div>
          ) : (
            <form method="post" aria-labelledby={titleId} onSubmit={(event) => void submit(event)} className="mt-5 space-y-4" aria-busy={busy}>
              {action.kind === 'create' ? (
                <div className="space-y-1.5">
                  <label htmlFor={workerIdField} className="text-sm font-medium">ID del worker</label>
                  <Input id={workerIdField} name="workerId" required maxLength={128}
                    pattern={'[A-Za-z0-9][A-Za-z0-9._:\\-]{0,127}'}
                    autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    aria-describedby={helpId} data-initial-focus disabled={busy} />
                </div>
              ) : (
                <p className="break-all rounded-md border border-border bg-background px-3 py-2 text-sm font-mono">{action.credential.workerId}</p>
              )}
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" className="h-11 sm:h-9" data-initial-focus={action.kind === 'create' ? undefined : ''}
                  onClick={() => dialog.current?.close()} disabled={busy}>Cancelar</Button>
                <Button type="submit" variant={destructive ? 'destructive' : 'default'} className="h-11 sm:h-9" disabled={busy}>
                  {busy ? 'Aplicando…' : actionTitle(action)}
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </dialog>
  );
}

export default function WorkerCredentialsPanel() {
  const { getWorkerCredentials } = useAdminApi();
  const [overview, setOverview] = useState<WorkerCredentialsOverview | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [action, setAction] = useState<CredentialAction | null>(null);
  const request = useRef<AbortController | null>(null);
  const hasPending = overview?.credentials.some((credential) => credential.state === 'rotating' || credential.state === 'waiting');

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await getWorkerCredentials(controller.signal);
      if (!controller.signal.aborted) {
        setOverview(result);
        setLoadError(false);
      }
    } catch {
      if (!controller.signal.aborted) setLoadError(true);
    }
  }, [getWorkerCredentials]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => {
      window.clearTimeout(timer);
      request.current?.abort();
    };
  }, [refresh]);

  useEffect(() => {
    if (!hasPending) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [hasPending, refresh]);

  return (
    <Card className="border-border bg-muted/60">
      <CardHeader className="flex flex-col items-start gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="text-base">Credenciales de workers</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">Genera o renueva el acceso de cada worker desde el panel.</p>
        </div>
        <Button type="button" size="sm" className="h-11 sm:h-8" onClick={() => setAction({ kind: 'create' })}>Generar credencial</Button>
      </CardHeader>
      <CardContent>
        {loadError && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
            <p role="alert" className="text-sm text-muted-foreground">No pudimos actualizar las credenciales.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => void refresh()}>Reintentar</Button>
          </div>
        )}
        {overview === null && !loadError && <p role="status" className="py-3 text-sm text-muted-foreground">Cargando credenciales…</p>}
        {overview?.credentials.length === 0 && (
          <p className="border-t border-border py-4 text-sm text-muted-foreground">Aún no hay credenciales. Genera una para conectar el primer worker.</p>
        )}
        {overview && overview.credentials.length > 0 && (
          <ResponsiveTable label="Credenciales de workers" columns={['ID del worker', 'Estado', 'Acciones']}>
            <TableHeader><TableRow>
              <TableHead>ID del worker</TableHead><TableHead>Estado</TableHead><TableHead>Acciones</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {overview.credentials.map((credential) => (
                <TableRow key={credential.workerId}>
                  <TableCell className="font-mono text-sm"><span className="min-w-0 wrap-anywhere">{credential.workerId}</span></TableCell>
                  <TableCell>
                    <div className="min-w-0">
                      <Badge variant="outline" className={STATUS[credential.state].style}>{STATUS[credential.state].label}</Badge>
                      {credential.previousExpiresAt && (
                        <p className="mt-1 text-xs text-muted-foreground">Llave anterior hasta {formatDateTime(credential.previousExpiresAt)}</p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8"
                        aria-label={`${credential.state === 'revoked' ? 'Restablecer' : 'Rotar'} acceso de ${credential.workerId}`}
                        onClick={() => setAction({ kind: 'rotate', credential })}>
                        {credential.state === 'revoked' ? 'Restablecer' : 'Rotar'}
                      </Button>
                      {credential.previousExpiresAt && (
                        <Button type="button" size="sm" variant="ghost" className="h-11 sm:h-8" aria-label={`Retirar anterior de ${credential.workerId}`}
                          onClick={() => setAction({ kind: 'retire-previous', credential })}>Retirar anterior</Button>
                      )}
                      {credential.state !== 'revoked' && (
                        <Button type="button" size="sm" variant="ghost" className="h-11 text-destructive sm:h-8" aria-label={`Revocar acceso de ${credential.workerId}`}
                          onClick={() => setAction({ kind: 'revoke', credential })}>Revocar</Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ResponsiveTable>
        )}
        <p role="status" className={feedback ? 'mt-3 text-sm text-muted-foreground' : 'sr-only'}>{feedback}</p>
        {overview && overview.events.length > 0 && (
          <details className="mt-3 border-t border-border pt-3 text-sm">
            <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground focus-visible:outline focus-visible:outline-ring">Actividad reciente</summary>
            <ul className="mt-3 divide-y divide-border">
              {overview.events.map((event) => (
                <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 break-all py-2">
                  <span>{EVENT_LABELS[event.action]} <code className="text-xs text-muted-foreground">{event.workerId}</code></span>
                  <span className="text-xs text-muted-foreground">{event.actor ?? 'Automático'} · {formatDateTime(event.createdAt)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
      <WorkerCredentialDialog action={action} onClose={() => setAction(null)} onChange={(message) => {
        setFeedback(message ?? '');
        void refresh();
      }} />
    </Card>
  );
}

