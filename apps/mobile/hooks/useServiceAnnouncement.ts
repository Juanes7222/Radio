import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export function useServiceAnnouncement(message: string) {
  useEffect(() => {
    if (Platform.OS === 'ios' && message) {
      AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
    }
  }, [message]);
}
