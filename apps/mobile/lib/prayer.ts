import type { Ionicons } from '@expo/vector-icons';
import type { PrayerRequest } from '@radio/types';
import { Colors } from '../constants/theme';

export const PRAYER_NAME_FALLBACK = 'Sin nombre';

export type PrayerItem = Pick<PrayerRequest, 'id' | 'name' | 'request' | 'estado' | 'respuesta' | 'createdAt' | 'answeredAt'>
  & Partial<Pick<PrayerRequest, 'answerReadAt'>>;

interface PrayerStatusConfig {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}

export function getPrayerStatusConfig(item: PrayerItem, showUnread = true): PrayerStatusConfig {
  const closed = item.estado === 'CERRADA';
  if (item.respuesta) {
    if (showUnread && hasUnreadAnswer(item)) {
      return { label: closed ? 'Cerrada · Respuesta sin leer' : 'Respuesta sin leer', icon: 'mail-unread-outline', color: Colors.signalLight };
    }
    return { label: closed ? 'Cerrada · Con respuesta' : 'Con respuesta', icon: 'chatbubble-outline', color: Colors.textSoft };
  }
  if (closed) {
    return { label: 'Cerrada', icon: 'lock-closed-outline', color: Colors.textMuted };
  }
  if (item.estado === 'EN_REVISION') {
    return { label: 'En revisión', icon: 'eye-outline', color: Colors.textMuted };
  }
  return { label: 'Recibida', icon: 'checkmark-outline', color: Colors.textMuted };
}

/** Missing read tracking on older servers does not imply an unread answer. */
export function hasUnreadAnswer(item: PrayerItem): boolean {
  return Boolean(item.respuesta) && item.answerReadAt === null;
}

export function unreadAnswerSummary(count: number): string {
  return count === 1 ? 'Tienes 1 respuesta sin leer' : `Tienes ${count} respuestas sin leer`;
}
