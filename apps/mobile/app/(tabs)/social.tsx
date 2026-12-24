import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Alert, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StationAction } from '@/components/station/StationAction';
import { StationChannels } from '@/components/station/StationChannels';
import { STATION_NAME, StationMasthead } from '@/components/station/StationMasthead';
import { WEB_URL } from '@/constants/api';
import { LEGAL_DOCUMENTS, legalUrl } from '@/constants/legalDocuments';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useFacebookLive } from '@/hooks/useFacebookLive';
import { openExternalUrl } from '@/lib/externalLinks';
import { tick } from '@/lib/haptics';
import { CONTENT_MAX_WIDTH, useResponsive } from '@/lib/responsive';

export default function StationScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { liveUrl } = useFacebookLive();
  const { width, fontScale } = useResponsive();
  const compact = width - insets.left - insets.right < 360 || fontScale > 1.2;

  const openLink = useCallback((url: string) => {
    tick();
    openExternalUrl(url);
  }, []);

  async function shareStation(): Promise<void> {
    tick();
    try {
      await Share.share({ message: `Escucha ${STATION_NAME}:\n${WEB_URL}` });
    } catch {
      Alert.alert('No se pudo compartir el enlace', 'Inténtalo de nuevo.');
    }
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <StationMasthead compact={compact} onOpenWebsite={() => openLink(WEB_URL)} onShare={shareStation} />
        <StationChannels liveUrl={liveUrl} twoColumns={!compact} onOpenLink={openLink} />

        <StationAction
          style={styles.contact}
          darkFocus
          onPress={() => {
            tick();
            router.push('/feedback');
          }}
          accessibilityRole="button"
          accessibilityLabel="Escríbenos"
          accessibilityHint="Abre el formulario para enviar una sugerencia, una consulta o un aviso sobre la emisión"
        >
          <View style={styles.contactText}>
            <Text style={styles.contactTitle}>Escríbenos</Text>
            <Text style={styles.contactBody}>Envíanos tus ideas, preguntas o avisos sobre la emisión.</Text>
          </View>
          <Ionicons name="arrow-forward" size={24} color={Colors.textOnSignal} aria-hidden />
        </StationAction>

        <View style={styles.legal}>
          <Text accessibilityRole="header" style={styles.legalHeading}>Documentos legales</Text>
          <StationAction style={styles.legalRow} accessibilityRole="button" onPress={() => router.push('/privacy')}>
            <View style={styles.legalText}>
              <Text style={styles.legalTitle}>Privacidad y datos</Text>
              <Text style={styles.legalNote}>Controla el envío y la eliminación de datos.</Text>
            </View>
          </StationAction>
          {Object.values(LEGAL_DOCUMENTS).map((document) => (
            <StationAction
              key={document.id}
              style={styles.legalRow}
              onPress={() => openLink(legalUrl(document.id))}
              accessibilityRole="link"
              accessibilityLabel={
                document.requiredInApp
                  ? `${document.label}. Se consulta al autorizar el tratamiento de datos.`
                  : document.label
              }
              accessibilityHint={`${document.note}. Se abre en el navegador`}
            >
              <View style={styles.legalText}>
                <Text style={styles.legalTitle}>{document.label}</Text>
                <Text style={styles.legalNote}>
                  {document.note}{document.requiredInApp ? ' · Consentimiento' : ''}
                </Text>
              </View>
              <Ionicons name="open-outline" size={15} color={Colors.textMuted} aria-hidden />
            </StationAction>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
    gap: Spacing.lg,
  },
  contact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 96,
    padding: Spacing.md,
    borderRadius: Radii.lg,
    backgroundColor: Colors.signalLight,
  },
  contactText: { flex: 1, gap: Spacing.xs },
  contactTitle: { fontFamily: Fonts.displaySemi, fontSize: 28, lineHeight: 32, color: Colors.textOnSignal },
  contactBody: { ...Typography.body, color: Colors.textOnSignal },
  legal: { paddingHorizontal: Spacing.xs },
  legalHeading: { ...Typography.label, color: Colors.textMuted, marginBottom: Spacing.sm },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 52,
    paddingVertical: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  legalText: { flex: 1 },
  legalTitle: { ...Typography.captionStrong, color: Colors.textSoft },
  legalNote: { ...Typography.caption, color: Colors.textMuted },
});
