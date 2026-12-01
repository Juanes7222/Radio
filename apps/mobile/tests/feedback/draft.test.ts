import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FEEDBACK_CATEGORIES, FEEDBACK_LIMITS } from '@radio/types';
import {
  EMPTY_FEEDBACK_DRAFT,
  loadFeedbackDraft,
  saveFeedbackDraft,
} from '../../lib/feedbackDraft';

const storage = vi.hoisted(() => ({
  getItem: vi.fn<(key: string) => Promise<string | null>>(),
  setItem: vi.fn<(key: string, value: string) => Promise<void>>(),
  removeItem: vi.fn<(key: string) => Promise<void>>(),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));

describe('feedback drafts', () => {
  let stored: string | null;

  beforeEach(() => {
    vi.resetAllMocks();
    stored = null;
    storage.getItem.mockImplementation(async () => stored);
    storage.setItem.mockImplementation(async (_key, value) => { stored = value; });
    storage.removeItem.mockImplementation(async () => { stored = null; });
  });

  it('shows contact details restored from an older draft', async () => {
    stored = JSON.stringify({
      categoria: FEEDBACK_CATEGORIES.CONSULTA,
      mensaje: 'a'.repeat(FEEDBACK_LIMITS.mensaje + 1),
      nombre: 'Ana',
    });

    await expect(loadFeedbackDraft()).resolves.toEqual({
      ...EMPTY_FEEDBACK_DRAFT,
      categoria: FEEDBACK_CATEGORIES.CONSULTA,
      mensaje: 'a'.repeat(FEEDBACK_LIMITS.mensaje),
      nombre: 'Ana',
      includeContact: true,
    });
  });

  it('restores the latest edit and keeps excluded details out of view', async () => {
    saveFeedbackDraft({ ...EMPTY_FEEDBACK_DRAFT, nombre: 'Ana', includeContact: true });
    const latest = { ...EMPTY_FEEDBACK_DRAFT, nombre: 'Ana', mensaje: 'Quiero escribir en anónimo.' };
    saveFeedbackDraft(latest);

    await expect(loadFeedbackDraft()).resolves.toEqual(latest);
  });

  it('clears an accepted draft after any pending write finishes', async () => {
    saveFeedbackDraft({ ...EMPTY_FEEDBACK_DRAFT, mensaje: 'Gracias por el programa.' });
    saveFeedbackDraft(null);

    await expect(loadFeedbackDraft()).resolves.toEqual(EMPTY_FEEDBACK_DRAFT);
    expect(stored).toBeNull();
  });
});
