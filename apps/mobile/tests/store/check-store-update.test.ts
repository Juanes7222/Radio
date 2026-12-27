import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkStoreUpdate } from '../../lib/checkStoreUpdate';

const { play, platform, app } = vi.hoisted(() => ({
  play: vi.fn(),
  platform: { OS: 'android', Version: '18.0' },
  app: { applicationId: 'com.lavozverdad.radio', nativeBuildVersion: '5', nativeApplicationVersion: '1.0' },
}));

vi.mock('expo', () => ({ requireOptionalNativeModule: play }));
vi.mock('react-native', () => ({ Platform: platform }));
vi.mock('expo-application', () => app);

beforeEach(() => {
  vi.stubGlobal('__DEV__', false);
  platform.OS = 'android';
  play.mockReset();
});

afterEach(() => vi.unstubAllGlobals());

describe('store check', () => {
  it('respects Play eligibility even if a higher build was announced to old clients', async () => {
    play.mockReturnValue({ availableVersionCode: async () => null });
    expect(await checkStoreUpdate(10)).toBeNull();
    play.mockReturnValue({ availableVersionCode: async () => 7 });
    expect(await checkStoreUpdate(10)).toMatchObject({ available: 7, installed: 5 });
  });

  it('uses the operator release only for legacy Android builds', async () => {
    play.mockReturnValue(null);
    expect(await checkStoreUpdate(0)).toBeNull();
    expect(await checkStoreUpdate(9)).toMatchObject({ available: 9 });
    play.mockReturnValue({ availableVersionCode: vi.fn().mockRejectedValue(new Error('store offline')) });
    expect(await checkStoreUpdate(9)).toBeNull();
  });

  it('skips development and web', async () => {
    vi.stubGlobal('__DEV__', true);
    expect(await checkStoreUpdate(9)).toBeNull();
    vi.stubGlobal('__DEV__', false);
    platform.OS = 'web';
    expect(await checkStoreUpdate(9)).toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it('does not send an installation credential to Apple or invent a listing on timeout', async () => {
    platform.OS = 'ios';
    vi.useFakeTimers();
    try {
      const fetch = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('timeout')));
      }));
      vi.stubGlobal('fetch', fetch);
      const pending = checkStoreUpdate(0);
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
      const [url, init] = fetch.mock.calls[0];
      expect(new URL(url).searchParams.get('bundleId')).toBe(app.applicationId);
      expect(init.credentials).toBe('omit');
      expect(init.headers).toBeUndefined();
      await vi.advanceTimersByTimeAsync(8000);
      expect(await pending).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
