import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { API_BASE_URL } from '@/config';

export function DeleteSubmissionForm() {
  const section = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    if (hash === '#eliminar-datos') {
      section.current?.focus({ preventScroll: true });
      section.current?.scrollIntoView({ behavior: 'instant' });
    }
  }, [hash]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (status === 'sending') return;
    setStatus('sending');
    try {
      const response = await fetch(`${API_BASE_URL}/api/privacy/delete-submission`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deletionCode: code.trim() }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        setError(response.status === 400 ? 'Revisa el código que guardaste al enviar el formulario.' : 'Inténtalo de nuevo.');
        setStatus('error');
        return;
      }
      setCode('');
      setStatus('success');
    } catch {
      setError('Revisa tu conexión e inténtalo de nuevo.');
      setStatus('error');
    }
  }

  return (
    <section ref={section} id="eliminar-datos" tabIndex={-1} aria-labelledby="titulo-eliminar-datos"
      className="scroll-mt-24 space-y-4 border-t border-border py-7 sm:py-9">
      <h2 id="titulo-eliminar-datos" className="text-xl font-semibold sm:text-2xl">Eliminar un envío</h2>
      <p className="text-foreground/85">Usa el código privado que recibiste para borrar tu petición de oración o tu mensaje de la base activa.</p>
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="font-medium">Código de eliminación</span>
          <input autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={36}
            className="listener-field mt-2" value={code} disabled={status === 'sending'}
            onChange={event => { setCode(event.target.value); setStatus('idle'); }}
            aria-invalid={status === 'error'} aria-describedby="estado-eliminacion" />
        </label>
        <Button type="submit" disabled={status === 'sending'}>
          {status === 'sending' ? 'Eliminando…' : 'Eliminar envío'}
        </Button>
        <p id="estado-eliminacion" role="status" className={status === 'error' ? 'text-destructive' : 'text-foreground/85'}>
          {status === 'error' ? error : status === 'success' ? 'Si había un envío asociado a ese código, se eliminó de la base activa.' : ''}
        </p>
      </form>
    </section>
  );
}
