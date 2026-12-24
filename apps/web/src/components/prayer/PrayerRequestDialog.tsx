import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Loader2, Send, ShieldCheck, X } from 'lucide-react';
import { SUBMISSION_CONSENT, type SubmissionReceipt } from '@radio/types';
import { DataConsent } from '@/components/feedback/DataConsent';
import { SubmissionCode } from '@/components/feedback/SubmissionCode';
import { Button } from '@/components/ui/button';
import { API_BASE_URL } from '@/config';

interface PrayerRequestDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Matches the open book illustration in the mobile prayer flow. */
function PrayerLight() {
  return (
    <svg aria-hidden viewBox="0 0 150 120" className="mx-auto w-20 text-primary sm:w-24" fill="none">
      <path d="M75 109C62 94 42 90 12 90C29 58 49 32 75 19C101 32 121 58 138 90C108 90 88 94 75 109Z"
        fill="currentColor" fillOpacity=".12" />
      <path d="M15 91C41 91 61 96 75 110C89 96 109 91 135 91M23 79C48 81 65 91 75 105C85 91 102 81 127 79M33 66C53 71 67 83 75 101C83 83 97 71 117 66M43 52C59 61 68 75 75 95C82 75 91 61 107 52"
        stroke="currentColor" strokeWidth="1.6" />
      <path d="M75 7V19M54 18L60 26M96 18L90 26" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="75" cy="41" r="6" fill="currentColor" />
    </svg>
  );
}

export function PrayerRequestDialog({ isOpen, onClose }: PrayerRequestDialogProps) {
  const titleId = useId();
  const requestId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const requestRef = useRef<HTMLTextAreaElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [request, setRequest] = useState('');
  const [consent, setConsent] = useState(false);
  const [sensitiveConsent, setSensitiveConsent] = useState(false);
  const [deletionCode, setDeletionCode] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState<'editing' | 'sending' | 'sent' | 'failed'>('editing');
  const sending = status === 'sending';
  const invalidRequest = attempted && !request.trim();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
      requestRef.current?.focus({ preventScroll: true });
      dialog.scrollTop = 0;
    }
  }, [isOpen]);

  function handleClose() {
    setAttempted(false);
    setConsent(false);
    setSensitiveConsent(false);
    setDeletionCode('');
    if (status === 'sent') setStatus('editing');
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setAttempted(true);
    if (!request.trim()) {
      requestRef.current?.focus();
      return;
    }
    if (!consent) {
      consentRef.current?.focus();
      return;
    }

    setStatus('sending');
    try {
      const response = await fetch(`${API_BASE_URL}/api/prayer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || 'Sin nombre', request: request.trim(), ...SUBMISSION_CONSENT, sensitiveConsent }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) {
        setStatus('failed');
        return;
      }
      const receipt = await response.json() as Partial<SubmissionReceipt>;
      setDeletionCode(receipt.deletionCode ?? '');
      setName('');
      setRequest('');
      setConsent(false);
      setSensitiveConsent(false);
      setAttempted(false);
      setStatus('sent');
    } catch {
      setStatus('failed');
    }
  }

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
      onCancel={event => { if (sending) event.preventDefault(); }}
      {...{ closedby: sending ? 'none' : 'any' }}
      className="prayer-dialog m-auto max-h-[94dvh] w-[calc(100%-1.5rem)] max-w-xl overflow-y-auto rounded-2xl border border-border bg-background p-5 text-foreground shadow-xl sm:px-9 sm:py-7"
    >
      <form method="dialog" className="absolute right-2 top-2">
        <button type="submit" aria-label="Cerrar" disabled={sending} className="grid place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="size-5" aria-hidden />
        </button>
      </form>
      <PrayerLight />
      {status === 'sent' ? (
        <div className="py-5 text-center">
          <h1 id={titleId} ref={node => { node?.focus(); }} tabIndex={-1} className="display-serif text-4xl outline-none">
            Petición recibida
          </h1>
          <p className="mt-3 text-muted-foreground">Gracias por confiar en nosotros. Oraremos por ti.</p>
          <SubmissionCode code={deletionCode} />
          <form method="dialog" className="mt-7">
            <Button type="submit" className="px-8">Listo</Button>
          </form>
        </div>
      ) : (
        <>
          <h1 id={titleId} className="display-serif mt-2 text-balance text-center text-4xl sm:text-5xl">
            Oremos contigo
          </h1>
          <form aria-labelledby={titleId} onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor={requestId} className="block font-medium">Tu petición</label>
              <textarea
                id={requestId}
                ref={requestRef}
                required
                rows={3}
                maxLength={500}
                placeholder="¿Por qué podemos orar contigo?"
                className="listener-field mt-2 min-h-28 resize-y"
                value={request}
                onChange={event => setRequest(event.target.value)}
                disabled={sending}
                aria-invalid={invalidRequest}
                aria-describedby={invalidRequest ? `${requestId}-error ${requestId}-hint` : `${requestId}-hint`}
              />
              {invalidRequest && (
                <p role="alert" id={`${requestId}-error`} className="mt-2 text-sm text-destructive">
                  Escribe tu petición antes de enviarla.
                </p>
              )}
              <p id={`${requestId}-hint`} className="mt-2 flex gap-2 text-sm leading-relaxed text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                El equipo autorizado leerá tu mensaje. Puedes pedir oración sin dar datos sensibles. Evita identificar a otras personas.
              </p>
            </div>
            <label className="block font-medium">
              Tu nombre <span className="text-sm font-normal text-muted-foreground">(opcional)</span>
              <input autoComplete="name" maxLength={50} placeholder="Puedes dejarlo en blanco"
                className="listener-field mt-2 font-normal" value={name}
                onChange={event => setName(event.target.value)} disabled={sending} />
            </label>
            <label className="flex min-h-11 items-start gap-3 text-sm leading-relaxed">
              <input type="checkbox" checked={sensitiveConsent} disabled={sending}
                onChange={event => setSensitiveConsent(event.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-primary" />
              <span>Si incluyo datos propios sobre mi salud o mis creencias, autorizo expresamente que el equipo los use para gestionar esta petición. Es opcional.</span>
            </label>
            <DataConsent inputRef={consentRef} checked={consent} disabled={sending}
              onChange={setConsent} invalid={attempted && !consent}>
              Confirmo que tengo 18 años o más y autorizo al equipo a tratar mis datos para gestionar y responder esta petición. Si no marco la casilla opcional, enviaré el texto sin datos sensibles.
            </DataConsent>
            {status === 'failed' && (
              <p role="alert" className="text-sm text-destructive">
                No pudimos confirmar el envío. Tu petición sigue aquí. Inténtalo de nuevo.
              </p>
            )}
            <Button type="submit" disabled={sending} className="min-h-12 w-full rounded-xl text-base font-semibold">
              {sending ? <Loader2 aria-hidden className="size-5 animate-spin" /> : <Send aria-hidden className="size-5" />}
              {sending ? 'Enviando…' : 'Enviar petición'}
            </Button>
          </form>
        </>
      )}
    </dialog>
  );
}
