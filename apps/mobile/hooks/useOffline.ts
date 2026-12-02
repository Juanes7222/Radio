import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { NetworkState } from 'expo-network';

export function useOffline(): boolean {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExpoNetwork')) return;

    let active = true;
    let subscription: { remove(): void } | undefined;
    const update = (state: NetworkState) => {
      if (active) setOffline(state.isConnected === false || state.isInternetReachable === false);
    };

    void import('expo-network').then(async (network) => {
      if (!active) return;
      let receivedEvent = false;
      subscription = network.addNetworkStateListener((state) => {
        receivedEvent = true;
        update(state);
      });
      const state = await network.getNetworkStateAsync();
      if (!receivedEvent) update(state);
    }).catch(() => {});

    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  return offline;
}
