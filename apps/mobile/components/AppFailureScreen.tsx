import { useState } from 'react';
import type { ErrorBoundaryProps } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StationAction } from '@/components/station/StationAction';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { confirmFailureReport, createFailureReport } from '@/lib/failureReport';
import { CONTENT_MAX_WIDTH } from '@/lib/responsive';

export function AppFailureScreen({ error, retry }: ErrorBoundaryProps) {
  const insets = useSafeAreaInsets();
  const [report] = useState(() => createFailureReport(error));
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.scroll, {
      paddingTop: insets.top + Spacing.lg,
      paddingBottom: insets.bottom + Spacing.lg,
      paddingLeft: insets.left + Spacing.lg,
      paddingRight: insets.right + Spacing.lg,
    }]}>
      <View style={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>La app tuvo un problema</Text>
        <Text style={styles.body}>Vuelve a intentarlo para seguir usando la app.</Text>
        <StationAction style={styles.primary} accessibilityRole="button" darkFocus onPress={() => { void retry(); }}>
          <Text style={styles.primaryText}>Volver a intentar</Text>
        </StationAction>
        {report && !sent && (
          <StationAction style={styles.secondary} accessibilityRole="button" disabled={sending}
            accessibilityState={{ busy: sending, disabled: sending }}
            onPress={() => confirmFailureReport(report, { sent: () => setSent(true), sending: setSending })}>
            <Text style={styles.secondaryText}>{sending ? 'Enviando informe…' : 'Revisar informe del fallo'}</Text>
          </StationAction>
        )}
        {sent && <Text style={styles.body} accessibilityLiveRegion="polite">Informe enviado.</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  scroll: { flexGrow: 1, justifyContent: 'center' },
  content: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', gap: Spacing.md },
  title: { ...Typography.display, color: Colors.text },
  body: { ...Typography.body, color: Colors.textSoft },
  primary: {
    minHeight: 48, minWidth: 48, alignSelf: 'flex-start', justifyContent: 'center',
    paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md,
    borderRadius: Radii.full, backgroundColor: Colors.signalLight,
  },
  primaryText: { ...Typography.bodyStrong, color: Colors.textOnSignal },
  secondary: { minHeight: 48, minWidth: 48, alignSelf: 'flex-start', justifyContent: 'center' },
  secondaryText: { ...Typography.bodyStrong, color: Colors.signalLight },
});
