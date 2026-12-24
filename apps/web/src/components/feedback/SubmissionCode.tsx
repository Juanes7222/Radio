import { Link } from 'react-router';

export function SubmissionCode({ code }: { code: string }) {
  if (!code) return null;

  return (
    <div className="mt-4 space-y-2 rounded-xl border border-border p-4 text-sm">
      <p>Guarda este código privado para eliminar tu envío.</p>
      <code className="block select-all break-all text-foreground">{code}</code>
      <Link to="/info/data-treatment#eliminar-datos" target="_blank" rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">
        Eliminar un envío
      </Link>
    </div>
  );
}
