import { StyleSheet, Text, View } from 'react-native';
import type { SignalState } from '@radio/types';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { useServiceAnnouncement } from '@/hooks/useServiceAnnouncement';
import { SignalArtwork } from './SignalArtwork';
import { StationAction } from './station/StationAction';

interface ServiceNoticeProps {
  state: SignalState;
  message: string;
  action?: { label: string; run: () => void };
}

export function ServiceNotice({ state, message, action }: ServiceNoticeProps) {
  useServiceAnnouncement(message);

  return (
    <View style={styles.notice}>
      <SignalArtwork state={state} size={40} />
      <View style={styles.content}>
        <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>
        {action && (
          <StationAction accessibilityRole="button" onPress={action.run} style={styles.action}>
            <Text style={styles.actionText}>{action.label}</Text>
          </StationAction>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    width: '100%', flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: Colors.border,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, backgroundColor: Colors.inkElevated,
  },
  content: { flex: 1 },
  message: { ...Typography.captionStrong, color: Colors.textSoft },
  action: { minHeight: 48, minWidth: 48, alignSelf: 'flex-start', justifyContent: 'center' },
  actionText: { ...Typography.captionStrong, color: Colors.signalLight, textDecorationLine: 'underline' },
});
