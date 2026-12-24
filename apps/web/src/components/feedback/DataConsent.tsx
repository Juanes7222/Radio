import { useId, type ReactNode, type Ref } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router';

interface DataConsentProps {
  inputRef: Ref<HTMLInputElement>;
  checked: boolean;
  disabled: boolean;
  invalid: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}

export function DataConsent({ inputRef, checked, disabled, invalid, onChange, children }: DataConsentProps) {
  const id = useId();
  return (
    <div className="text-sm leading-relaxed">
      <label className="flex min-h-11 cursor-pointer items-start gap-3 sm:items-center">
        <input
          ref={inputRef}
          type="checkbox"
          required
          checked={checked}
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={invalid ? id : undefined}
          onChange={event => onChange(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary aria-invalid:outline aria-invalid:outline-destructive"
        />
        <span>{children}</span>
      </label>
      {invalid && (
        <p role="alert" id={id} className="mt-1 pl-8 text-destructive">
          Autoriza el tratamiento de datos para continuar.
        </p>
      )}
      <Link to="/info/data-treatment" target="_blank" rel="noopener noreferrer"
        className="ml-8 inline-flex min-h-11 items-center gap-1 text-primary hover:underline">
        Política de tratamiento de datos
        <ArrowUpRight className="size-4 shrink-0" aria-hidden />
        <span className="sr-only"> (se abre en otra pestaña)</span>
      </Link>
    </div>
  );
}
