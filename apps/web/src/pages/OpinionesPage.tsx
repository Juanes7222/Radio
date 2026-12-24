import { useId, useRef, useState, type FormEvent } from 'react';
import {
  ChevronDown, CircleHelp, Heart, Lightbulb, Loader2, Send, TriangleAlert, UserRound, type LucideIcon,
} from 'lucide-react';
import { submitFeedback } from '@radio/api';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_LIMITS,
  FEEDBACK_MIN_MENSAJE,
  SUBMISSION_CONSENT,
  type FeedbackCategory,
} from '@radio/types';
import { DataConsent } from '@/components/feedback/DataConsent';
import { SubmissionCode } from '@/components/feedback/SubmissionCode';
import { Button } from '@/components/ui/button';
import { API_BASE_URL } from '@/config';

const CATEGORY_DETAILS: Record<FeedbackCategory, { icon: LucideIcon; prompt: string }> = {
  FELICITACION: { icon: Heart, prompt: '¿Qué te alegró escuchar en la emisora?' },
  SUGERENCIA: { icon: Lightbulb, prompt: '¿Qué te gustaría escuchar o cambiar en la emisora?' },
  CONSULTA: { icon: CircleHelp, prompt: '¿Qué te gustaría preguntarnos?' },
  PROBLEMA: { icon: TriangleAlert, prompt: 'Cuéntanos qué pasó y cuándo lo notaste.' },
};

function ConversationMark({ received = false }: { received?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 104 90" fill="none" className="w-16 shrink-0 text-primary sm:w-24">
      <path d="M50 57C57 66 70 70 83 65L96 71L92 57C105 42 98 19 76 15C68 14 62 15 57 17"
        stroke="currentColor" strokeWidth="2" opacity=".65" strokeLinejoin="round" />
      <path d="M44 8C21 8 5 23 5 42C5 52 9 60 17 67L12 82L32 74C36 75 40 75 44 75C66 75 83 61 83 42S66 8 44 8Z"
        fill="currentColor" />
      <path d={received ? 'M30 43L40 53L59 32' : 'M26 39V45M35 34V50M44 28V56M53 34V50M62 39V45'}
        className="stroke-primary-foreground" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MotiveField({ value, onChange }: { value: FeedbackCategory; onChange: (next: FeedbackCategory) => void }) {
  return (
    <fieldset>
      <legend className="font-medium">Motivo del mensaje</legend>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Object.values(FEEDBACK_CATEGORIES).map(category => {
          const Icon = CATEGORY_DETAILS[category].icon;
          return (
            <label key={category}
              className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border px-2 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:font-semibold has-[:checked]:text-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background">
              <input type="radio" name="categoria" value={category} checked={category === value}
                onChange={() => onChange(category)} className="sr-only" />
              <Icon aria-hidden className="size-[18px] shrink-0" />
              {FEEDBACK_CATEGORY_LABELS[category]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function ContactFields() {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return (
    <div className="border-y border-border/70">
      <button type="button" aria-expanded={expanded} aria-controls={id}
        onClick={() => setExpanded(!expanded)}
        className="flex min-h-14 w-full items-center gap-3 py-2 text-left font-medium hover:text-primary">
        <UserRound className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <span>
          Añadir <span className="max-[350px]:sr-only">datos de </span>contacto{' '}
          <span className="text-sm font-normal text-muted-foreground">(opcional)</span>
        </span>
        <ChevronDown aria-hidden className={`ml-auto size-5 shrink-0 text-muted-foreground transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`} />
      </button>
      <fieldset id={id} hidden={!expanded} disabled={!expanded} className="min-w-0 pb-5">
        <legend className="sr-only">Datos de contacto</legend>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          Deja tu correo o teléfono si quieres que te respondamos. Si cierras esta sección, tus datos de contacto no se enviarán.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="font-medium">Nombre
            <input className="listener-field mt-2 font-normal" name="nombre" autoComplete="name" maxLength={FEEDBACK_LIMITS.nombre} />
          </label>
          <label className="font-medium">Correo o teléfono
            <input className="listener-field mt-2 font-normal" name="contacto" maxLength={FEEDBACK_LIMITS.contacto} />
          </label>
        </div>
      </fieldset>
    </div>
  );
}

export default function OpinionesPage() {
  const messageId = useId();
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<FeedbackCategory>('SUGERENCIA');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState<'editing' | 'sending' | 'sent'>('editing');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [deletionCode, setDeletionCode] = useState('');
  const sending = status === 'sending';
  const tooShort = message.trim().length < FEEDBACK_MIN_MENSAJE;
  const invalidMessage = attempted && tooShort;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setAttempted(true);
    if (tooShort) {
      messageRef.current?.focus();
      return;
    }
    if (!consent) {
      consentRef.current?.focus();
      return;
    }

    const data = new FormData(event.currentTarget);
    setSubmitError(null);
    setStatus('sending');
    const result = await submitFeedback(API_BASE_URL, {
      categoria: category,
      mensaje: message.trim(),
      nombre: data.get('nombre')?.toString().trim() || undefined,
      contacto: data.get('contacto')?.toString().trim() || undefined,
      ...SUBMISSION_CONSENT,
    });
    if (!result.success) {
      setSubmitError(result.errorMessage);
      setStatus('editing');
      return;
    }

    setMessage('');
    setDeletionCode(result.deletionCode);
    setConsent(false);
    setAttempted(false);
    setStatus('sent');
  }

  if (status === 'sent') {
    return (
      <main className="mx-auto flex max-w-lg flex-col items-center px-5 py-16 text-center sm:py-24">
        <ConversationMark received />
        <h1 ref={node => { node?.focus(); }} tabIndex={-1} className="fluid-title mt-5 outline-none">
          Mensaje recibido
        </h1>
        <p className="mt-4 leading-relaxed text-muted-foreground">
          Gracias por escribirnos. Tu mensaje ya está en la bandeja del equipo de la emisora.
        </p>
        <SubmissionCode code={deletionCode} />
        <Button className="mt-7 rounded-xl px-6" onClick={() => setStatus('editing')}>Escribir otro mensaje</Button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-4 sm:px-8 sm:py-7">
      <header className="mb-4 sm:mb-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="fluid-title">Escríbenos</h1>
          <ConversationMark />
        </div>
        <p className="mt-1 leading-relaxed text-muted-foreground sm:mt-2">
          El equipo de la emisora leerá tu mensaje en privado. El nombre y el contacto son opcionales. Envía solo datos propios y evita datos sensibles.
        </p>
      </header>

      <form aria-label="Escribir a la emisora" onSubmit={handleSubmit} noValidate>
        <fieldset disabled={sending} className="grid min-w-0 gap-3 sm:gap-4">
          <legend className="sr-only">Opinión para la emisora</legend>
          <MotiveField value={category} onChange={setCategory} />
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <label htmlFor={messageId} className="font-medium">Tu mensaje</label>
              <span aria-hidden className="text-sm tabular-nums text-muted-foreground">
                {tooShort ? `Mínimo ${FEEDBACK_MIN_MENSAJE} caracteres` : `${message.length} / ${FEEDBACK_LIMITS.mensaje}`}
              </span>
            </div>
            <textarea id={messageId} ref={messageRef} rows={3} required maxLength={FEEDBACK_LIMITS.mensaje}
              className="listener-field mt-2 min-h-24 resize-y sm:min-h-32"
              value={message} onChange={event => setMessage(event.target.value)}
              placeholder={CATEGORY_DETAILS[category].prompt}
              aria-invalid={invalidMessage} aria-describedby={`${messageId}-hint`} />
            <p id={`${messageId}-hint`} aria-live="polite" className={invalidMessage ? 'mt-2 text-sm text-destructive' : 'sr-only'}>
              Escribe entre {FEEDBACK_MIN_MENSAJE} y {FEEDBACK_LIMITS.mensaje} caracteres para enviar el mensaje.
            </p>
          </div>
          <ContactFields />
          <DataConsent inputRef={consentRef} checked={consent} onChange={setConsent}
            disabled={sending} invalid={attempted && !consent}>
            Confirmo que tengo 18 años o más y autorizo al equipo a gestionar mi mensaje y responderme si dejo mi contacto.
          </DataConsent>
          {submitError && <p role="alert" className="text-sm text-destructive">{submitError} Tu mensaje sigue aquí.</p>}
          <Button type="submit" className="min-h-12 w-full rounded-xl text-base font-semibold">
            {sending ? <Loader2 aria-hidden className="size-5 animate-spin" /> : <Send aria-hidden className="size-5" />}
            {sending ? 'Enviando…' : 'Enviar mensaje'}
          </Button>
        </fieldset>
      </form>
    </main>
  );
}
