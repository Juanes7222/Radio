import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  alert: vi.fn<(title: string, message: string, buttons?: { text: string; onPress?: () => void }[]) => void>(),
  request: vi.fn(),
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: mocks.getItem, setItem: mocks.setItem, removeItem: mocks.removeItem },
}));
vi.mock('expo-constants', () => ({
  default: { expoConfig: { version: '1.0.0' }, platform: { android: { versionCode: 42 } } },
}));
vi.mock('expo-updates', () => ({ updateId: null }));
vi.mock('react-native', () => ({ Alert: { alert: mocks.alert }, Platform: { OS: 'android' } }));
vi.mock('../../lib/privacyRequest', () => ({ privacyRequest: mocks.request }));

import { confirmFailureReport, createFailureReport, installErrorReporting, offerPendingFailureReport } from '../../lib/failureReport';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.setItem.mockResolvedValue(undefined);
  mocks.removeItem.mockResolvedValue(undefined);
  mocks.request.mockResolvedValue({ ok: true });
});

describe('individual failure reporting', () => {
  it('sends minimized data only after the user confirms the preview', async () => {
    const error = new TypeError('private text');
    error.stack = 'TypeError: private text\n    at privateFunction (address at index.android.bundle:1:123)';
    const report = createFailureReport(error);
    if (!report) throw new Error('Expected an Android report');

    const sent = vi.fn();
    confirmFailureReport(report, { sent });
    const [, preview, actions] = mocks.alert.mock.calls[0] ?? [];
    expect(preview).toContain('1:123');
    expect(preview).not.toContain('private');
    expect(mocks.request).not.toHaveBeenCalled();

    const send = actions?.find((action) => action.text === 'Enviar informe')?.onPress;
    expect(send).toBeTypeOf('function');
    send?.();
    await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce());
    expect(mocks.request).toHaveBeenCalledWith('/telemetry/report', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ report, consent: true, adult: true }),
    }));
  });

  it('records a local draft and still delegates the crash to React Native', async () => {
    const previousHandler = vi.fn();
    const setGlobalHandler = vi.fn<(handler: (error: unknown, fatal?: boolean) => void) => void>();
    vi.stubGlobal('ErrorUtils', { getGlobalHandler: () => previousHandler, setGlobalHandler });
    vi.stubGlobal('__failureReportHandlerInstalled', undefined);

    try {
      installErrorReporting();
      installErrorReporting();
      expect(setGlobalHandler).toHaveBeenCalledOnce();
      const error = new RangeError('private data');
      setGlobalHandler.mock.calls[0]?.[0](error, true);
      expect(previousHandler).toHaveBeenCalledWith(error, true);
      expect(mocks.request).not.toHaveBeenCalled();

      const saved = mocks.setItem.mock.calls[0]?.[1];
      expect(saved).not.toContain('private data');
      mocks.getItem.mockResolvedValue(saved);
      await offerPendingFailureReport(() => true);
      const discard = mocks.alert.mock.calls[0]?.[2]?.find((action) => action.text === 'Descartar')?.onPress;
      expect(discard).toBeTypeOf('function');
      discard?.();
      await vi.waitFor(() => expect(mocks.removeItem).toHaveBeenCalledOnce());
      expect(mocks.request).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
