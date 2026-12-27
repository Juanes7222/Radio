import { describe, expect, it } from 'vitest';
import { appStoreUpdate, playUpdate, reminderKey, requiresUpdate } from '../../lib/storeUpdate';

const policy = {
  androidReleased: 12, androidPrayer: 11, androidFeedback: 0,
  iosPrayer: '', iosFeedback: '1.10.0',
};
const bundleId = 'com.lavozverdad.radio';
const listing = { bundleId, version: '1.10', trackId: 123, minimumOsVersion: '16.2' };
const ios = (app: unknown) => appStoreUpdate({ results: [app] }, bundleId, '1.9.1', '16.2.0');

describe('store releases', () => {
  it('compares native build codes and only opens the published Play listing', () => {
    expect(playUpdate('9', 10)).toEqual({
      store: 'Google Play', installed: 9, available: 10,
      url: 'https://play.google.com/store/apps/details?id=com.lavozverdad.radio',
    });
    expect(playUpdate('10', 10)).toBeNull();
    expect(playUpdate('12', 10)).toBeNull();
    expect(playUpdate(null, 10)).toBeNull();
    expect(playUpdate('10', null)).toBeNull();
    expect(playUpdate('10', 10.5)).toBeNull();
    expect(playUpdate('10', 2_100_000_001)).toBeNull();
  });

  it('uses numeric version components and constructs the Apple link from a verified listing', () => {
    expect(ios({ ...listing, trackViewUrl: 'https://example.org' })?.url).toBe('https://apps.apple.com/app/id123');
    expect(appStoreUpdate({ results: [listing] }, bundleId, '1.10.0', '17')).toBeNull();
    expect(ios({ ...listing, minimumOsVersion: '16.3' })).toBeNull();
    expect(ios({ ...listing, bundleId: 'other' })).toBeNull();
    expect(ios({ ...listing, trackId: 'abc' })).toBeNull();
    expect(ios({ ...listing, version: '2-beta' })).toBeNull();
    expect(ios(null)).toBeNull();
    expect(appStoreUpdate(null, bundleId, '1.0', '16')).toBeNull();
  });

  it('limits only affected submissions with a reachable compatible release', () => {
    const update = playUpdate('10', 12)!;
    expect(requiresUpdate(update, policy, 'prayer')).toBe(true);
    expect(requiresUpdate(update, policy, 'feedback')).toBe(false);
    expect(requiresUpdate(update, undefined, 'prayer')).toBe(false);
    expect(requiresUpdate(update, { ...policy, androidPrayer: 13 }, 'prayer')).toBe(false);
    expect(requiresUpdate(playUpdate('11', 12)!, policy, 'prayer')).toBe(false);
    const apple = ios(listing)!;
    expect(requiresUpdate(apple, policy, 'feedback')).toBe(true);
    expect(requiresUpdate(apple, policy, 'prayer')).toBe(false);
    expect(requiresUpdate(apple, { ...policy, iosFeedback: '1.11' }, 'feedback')).toBe(false);
  });

  it('snoozes only the given release until the next local midnight', () => {
    const update = playUpdate('11', 12)!;
    const late = new Date(2026, 11, 31, 23, 59);
    const key = reminderKey(update, late);
    expect(reminderKey(update, new Date(2026, 11, 31, 0, 1))).toBe(key);
    expect(reminderKey(update, new Date(2027, 0, 1, 0, 0))).not.toBe(key);
    expect(reminderKey(playUpdate('11', 13)!, late)).not.toBe(key);
  });
});
