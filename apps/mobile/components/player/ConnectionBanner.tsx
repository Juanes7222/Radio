import { SERVICE_MESSAGES } from '@radio/types';
import { ServiceNotice } from '@/components/ServiceNotice';

interface ConnectionBannerProps {
  reconnectAttempt: number;
  error: string | null;
  restored: boolean;
  metadataUnavailable: boolean;
  checkingMetadata: boolean;
  onCheckMetadata: () => void;
  onRetry: () => void;
  onCancel: () => void;
}

export function ConnectionBanner({
  reconnectAttempt, error, restored, metadataUnavailable, checkingMetadata, onCheckMetadata, onRetry, onCancel,
}: ConnectionBannerProps) {
  if (reconnectAttempt > 0) {
    return <ServiceNotice state="checking" message="Reconectando con la señal de audio…"
      action={{ label: 'Cancelar', run: onCancel }} />;
  }
  if (error) {
    return <ServiceNotice state="audio" message={SERVICE_MESSAGES.audio}
      action={{ label: 'Volver a escuchar', run: onRetry }} />;
  }
  if (restored) return <ServiceNotice state="restored" message={SERVICE_MESSAGES.restored} />;
  if (checkingMetadata) return <ServiceNotice state="checking" message="Consultando la información de la emisora…" />;
  if (metadataUnavailable) {
    return <ServiceNotice state="unavailable" message="No pudimos actualizar la información de la emisora."
      action={{ label: 'Volver a intentar', run: onCheckMetadata }} />;
  }
  return null;
}
