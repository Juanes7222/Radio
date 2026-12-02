import { useState } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SERVICE_MESSAGES, type MaintenanceStatus, type SignalState } from '@radio/types';
import logo from '@assets/img/LOGO_COMPLETO_SINFONDO2-opt.png';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useServiceAnnouncement } from '@/hooks/useServiceAnnouncement';
import { FACEBOOK_URL, INSTAGRAM_URL, MEDIA_LINKS } from './station/StationChannels';
import { StationAction } from './station/StationAction';
import { SignalArtwork } from './SignalArtwork';

const channels = [
  { label: 'Facebook', url: FACEBOOK_URL },
  { label: 'Instagram', url: INSTAGRAM_URL },
  ...MEDIA_LINKS,
];

interface MaintenanceScreenProps {
  status: MaintenanceStatus;
  offline: boolean;
  unverified: boolean;
  checking: boolean;
  announcement: string;
  onCheck: () => void;
}

export function MaintenanceScreen({
  status, offline, unverified, checking, announcement, onCheck,
}: MaintenanceScreenProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [linkError, setLinkError] = useState('');
  const state: SignalState = offline ? 'offline' : checking ? 'checking' : unverified ? 'unavailable' : 'maintenance';
  const title = offline ? SERVICE_MESSAGES.offline
    : unverified ? 'No pudimos verificar el mantenimiento' : status.title.trim() || 'Mantenimiento';
  const description = offline ? 'Vuelve a conectar tu dispositivo para consultar el estado de la emisora.'
    : unverified ? 'El último estado confirmado era mantenimiento. Volveremos a comprobarlo.' : status.message;
  const note = !offline && !unverified ? status.footerNote.trim() : '';
  const feedback = checking ? SERVICE_MESSAGES.checking : announcement;
  useServiceAnnouncement(offline ? title : feedback || title);

  return (
    <View style={styles.root}>
      <LinearGradient colors={[Colors.background, Colors.backgroundAlt, Colors.background]} style={StyleSheet.absoluteFill} aria-hidden />
      <ScrollView
        contentContainerStyle={[styles.scroll, {
          paddingTop: insets.top + Spacing.md,
          paddingBottom: insets.bottom + Spacing.md,
          paddingLeft: insets.left + Spacing.lg,
          paddingRight: insets.right + Spacing.lg,
        }]}
      >
        <View style={styles.content}>
          <Image source={logo} style={styles.logo} resizeMode="contain" accessible accessibilityLabel="La Voz de la Verdad" />
          <View style={styles.main}>
            <Animated.View key={state} entering={reducedMotion ? undefined : FadeIn.duration(state === 'checking' ? 300 : 900)} style={styles.artwork}>
              <SignalArtwork state={state} size={Math.max(72, Math.min(width - insets.left - insets.right - 48, height * .43, 360))} />
            </Animated.View>
            {!offline && !unverified && status.title.trim() ? <Text style={styles.label}>Mantenimiento</Text> : null}
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>{title}</Text>
            {description.trim() ? <Text style={styles.description}>{description}</Text> : null}
            {note ? <Text style={styles.note}>{note}</Text> : null}
            {!offline && (
              <StationAction style={styles.check} accessibilityRole="button"
                accessibilityState={{ busy: checking, disabled: checking }} disabled={checking} onPress={onCheck}
              >
                <Text style={styles.checkText}>Comprobar estado</Text>
              </StationAction>
            )}
            {!offline && feedback ? <Text style={styles.note} accessibilityLiveRegion="polite">{feedback}</Text> : null}
          </View>
          <View style={styles.footer}>
            <Text style={styles.footerTitle}>Canales oficiales</Text>
            <View style={styles.links}>
              {channels.map(({ label, url }) => (
                <StationAction key={label} style={styles.link} accessibilityRole="link"
                  accessibilityHint="Se abre fuera de la app" onPress={() => {
                    setLinkError('');
                    void Linking.openURL(url).catch(() => setLinkError(`No pudimos abrir ${label}.`));
                  }}
                >
                  <Text style={styles.linkText}>{label}</Text>
                </StationAction>
              ))}
            </View>
            {linkError ? <Text accessibilityLiveRegion="polite" style={styles.note}>{linkError}</Text> : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  scroll: { flexGrow: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 570, alignSelf: 'center', gap: Spacing.md },
  logo: { width: 142, height: 57 },
  main: { flexGrow: 1, justifyContent: 'center', gap: Spacing.sm, paddingBottom: Spacing.md },
  artwork: { alignSelf: 'center', marginBottom: Spacing.md },
  label: { ...Typography.label, fontFamily: Fonts.mono, color: Colors.signalLight },
  title: { fontFamily: Fonts.displaySemi, fontSize: 40, lineHeight: 45, letterSpacing: -1.2, color: Colors.text },
  description: { ...Typography.body, color: Colors.textSoft, marginTop: Spacing.xs },
  note: { ...Typography.caption, color: Colors.textMuted },
  check: {
    alignSelf: 'flex-start', justifyContent: 'center', backgroundColor: Colors.signalLight,
    minHeight: 48, minWidth: 48, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    marginTop: Spacing.sm, borderRadius: Radii.full,
  },
  checkText: { ...Typography.bodyStrong, color: Colors.textOnSignal },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, paddingTop: Spacing.md },
  footerTitle: { ...Typography.caption, fontFamily: Fonts.mono, color: Colors.textMuted },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.md },
  link: { minWidth: 48, minHeight: 48, justifyContent: 'center' },
  linkText: { ...Typography.captionStrong, color: Colors.textSoft, textDecorationLine: 'underline' },
});
