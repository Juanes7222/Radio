import AsyncStorage from '@react-native-async-storage/async-storage';
import { FEEDBACK_CATEGORIES, FEEDBACK_LIMITS, type FeedbackCategory } from '@radio/types';

const DRAFT_KEY = 'feedback_draft_v1';
const CATEGORIES = Object.values(FEEDBACK_CATEGORIES);

export interface FeedbackDraft {
  categoria: FeedbackCategory;
  mensaje: string;
  nombre: string;
  contacto: string;
  includeContact: boolean;
}

export const EMPTY_FEEDBACK_DRAFT: FeedbackDraft = {
  categoria: FEEDBACK_CATEGORIES.SUGERENCIA,
  mensaje: '',
  nombre: '',
  contacto: '',
  includeContact: false,
};

let pendingWrite = Promise.resolve();

export async function loadFeedbackDraft(): Promise<FeedbackDraft> {
  await pendingWrite;
  try {
    const raw = await AsyncStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY_FEEDBACK_DRAFT;

    const stored = JSON.parse(raw) as Partial<Record<keyof FeedbackDraft, unknown>> | null;
    const nombre = typeof stored?.nombre === 'string' ? stored.nombre.slice(0, FEEDBACK_LIMITS.nombre) : '';
    const contacto = typeof stored?.contacto === 'string' ? stored.contacto.slice(0, FEEDBACK_LIMITS.contacto) : '';

    return {
      categoria: CATEGORIES.find((category) => category === stored?.categoria) ?? EMPTY_FEEDBACK_DRAFT.categoria,
      mensaje: typeof stored?.mensaje === 'string' ? stored.mensaje.slice(0, FEEDBACK_LIMITS.mensaje) : '',
      nombre,
      contacto,
      includeContact: typeof stored?.includeContact === 'boolean'
        ? stored.includeContact
        : Boolean(nombre.trim() || contacto.trim()),
    };
  } catch {
    return EMPTY_FEEDBACK_DRAFT;
  }
}

export function saveFeedbackDraft(draft: FeedbackDraft | null): Promise<void> {
  const write = pendingWrite.then(async () => {
    if (draft) {
      await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } else {
      await AsyncStorage.removeItem(DRAFT_KEY);
    }
  });
  pendingWrite = write.catch(() => {});
  return write;
}
