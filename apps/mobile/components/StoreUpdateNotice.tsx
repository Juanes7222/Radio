import { useState } from 'react';
import { Linking, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { StationAction } from '@/components/station/StationAction';
import { Entrances } from '@/constants/motion';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useServiceAnnouncement } from '@/hooks/useServiceAnnouncement';
import { CONTENT_MAX_WIDTH } from '@/lib/responsive';
import type { StoreUpdate } from '@/lib/storeUpdate';

interface Props {
  update: StoreUpdate;
  prayer?: boolean;
  feedback?: boolean;
  onDismiss?: (today: boolean) => void;
  onHeightChange?: (height: number) => void;
}

function UpdateIcon({ size }: { size: number }) {
  return (
    <Svg
      width={size} height={size} viewBox="0 0 100 100"
      pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={50} cy={50} r={46} fill="none" stroke={Colors.signalLight} strokeOpacity={0.1} />
      <Circle cx={50} cy={50} r={40} fill="none" stroke={Colors.signalLight} strokeOpacity={0.18} />
      <Circle cx={50} cy={50} r={34} fill="none" stroke={Colors.signalLight} strokeOpacity={0.26} />
      <Circle cx={50} cy={50} r={28} fill="none" stroke={Colors.signalLight} strokeOpacity={0.36} />
      <Circle cx={50} cy={50} r={22} fill={Colors.signalMuted} />
      <Path
        d="M50 37V55 M42 47L50 55L58 47 M39 56V59Q39 62 42 62H58Q61 62 61 59V56"
        fill="none" stroke={Colors.text} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round"
      />
    </Svg>
  );
}

export function StoreUpdateNotice({ update, prayer, feedback, onDismiss, onHeightChange }: Props) {
  const reducedMotion = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const [status, setStatus] = useState<'idle' | 'opening' | 'error'>('idle');
  const opening = status === 'opening';
  const features = [prayer && 'peticiones de oración', feedback && 'opiniones'].filter(Boolean).join(' y ');
  const title = onDismiss ? 'Nueva versión disponible'
    : prayer ? 'Actualiza para enviar tu petición' : 'Actualiza para enviar tu opinión';
  const detail = onDismiss
    ? features && `Actualiza para enviar ${features}. La radio sigue disponible.`
    : 'Puedes seguir escuchando la radio aunque decidas actualizar más tarde.';
  const error = status === 'error' ? `No pudimos abrir ${update.store}. Busca «La Voz de la Verdad» en la tienda.` : '';
  const bannerWidth = Math.min(width - 2 * Spacing.md, CONTENT_MAX_WIDTH);
  const showIcon = bannerWidth >= 100 + 220 * fontScale;
  const action = opening ? 'Abriendo…' : status === 'error' ? 'Reintentar' : 'Actualizar';
  useServiceAnnouncement(error || [title, detail].filter(Boolean).join('. '));

  async function openStore() {
    if (opening) return;
    setStatus('opening');
    try {
      await Linking.openURL(update.url);
      setStatus('idle');
      onDismiss?.(false);
    } catch {
      setStatus('error');
    }
  }

  const updateButton = (
    <StationAction
      accessibilityRole="button"
      accessibilityLabel={`${action} en ${update.store}`}
      accessibilityState={{ busy: opening, disabled: opening }}
      disabled={opening}
      onPress={openStore}
      style={styles.target}
    >
      <View style={[styles.button, !onDismiss && styles.fullButton]}>
        <Text style={[styles.buttonLabel, !onDismiss && styles.fullLabel]}>
          {!onDismiss && status === 'idle' ? `Actualizar en ${update.store}` : action}
        </Text>
        {!opening && <Ionicons name="arrow-up-outline" size={16} style={styles.arrow} color={Colors.textOnSignal} aria-hidden />}
      </View>
    </StationAction>
  );

  return (
    <Animated.View
      entering={reducedMotion ? undefined : Entrances.enterSheet()}
      onLayout={event => onHeightChange?.(event.nativeEvent.layout.height)}
      style={styles.wrapper}
    >
      {onDismiss ? (
        <LinearGradient
          colors={[Colors.inkSoft, Colors.inkElevated]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.8 }}
          style={[styles.banner, showIcon && styles.withIcon]}
        >
          {showIcon && (
            <View style={styles.bannerIcon} pointerEvents="none">
              <UpdateIcon size={72} />
            </View>
          )}
          <View accessibilityLiveRegion="polite" style={styles.heading}>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            {detail ? <Text style={styles.detail}>{detail}</Text> : null}
          </View>
          <StationAction
            style={styles.close} accessibilityRole="button" accessibilityLabel="Cerrar aviso por esta sesión"
            onPress={() => onDismiss(false)}
          >
            <Ionicons name="close" size={20} color={Colors.textMuted} aria-hidden />
          </StationAction>
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
          <View style={styles.actions}>
            {updateButton}
            <StationAction
              style={styles.snooze} accessibilityRole="button" accessibilityLabel="Ocultar por hoy"
              accessibilityHint="No volver a mostrar esta versión en el reproductor hasta mañana"
              onPress={() => onDismiss(true)}
            >
              <Text style={styles.snoozeLabel}>Ocultar por hoy</Text>
            </StationAction>
          </View>
        </LinearGradient>
      ) : (
        <View style={styles.feature}>
          <UpdateIcon size={124} />
          <Text style={styles.featureTitle} textBreakStrategy="balanced" accessibilityRole="header">{title}</Text>
          <Text style={styles.description}>{detail}</Text>
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
          {updateButton}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingVertical: Spacing.sm },
  banner: {
    borderRadius: Radii.lg, overflow: 'hidden', paddingTop: 14, paddingBottom: Spacing.sm,
    paddingLeft: Spacing.md, paddingRight: Spacing.sm, gap: Spacing.xs,
    borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderStrong,
  },
  withIcon: { paddingLeft: 74 },
  bannerIcon: { position: 'absolute', left: -2, top: 12 },
  close: {
    position: 'absolute', right: 0, top: 0, minWidth: 48, minHeight: 48,
    alignItems: 'center', justifyContent: 'center', borderRadius: Radii.lg,
  },
  heading: { gap: Spacing.xs },
  title: { ...Typography.bodyStrong, fontFamily: Fonts.bodyBold, color: Colors.text, letterSpacing: -0.2, paddingRight: 40 },
  detail: { ...Typography.artistName, color: Colors.textSoft, paddingRight: Spacing.sm },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: Spacing.sm },
  target: { minHeight: 48, minWidth: 48, maxWidth: '100%', justifyContent: 'center', borderRadius: Radii.lg },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs,
    paddingHorizontal: 14, paddingVertical: Spacing.sm, borderRadius: Radii.xl, backgroundColor: Colors.signalLight,
  },
  buttonLabel: { ...Typography.sectionTitle, color: Colors.textOnSignal, textAlign: 'center', flexShrink: 1 },
  arrow: { transform: [{ rotate: '45deg' }] },
  snooze: { minHeight: 48, minWidth: 48, maxWidth: '100%', paddingHorizontal: Spacing.sm, justifyContent: 'center' },
  snoozeLabel: { ...Typography.sectionTitle, color: Colors.textSoft },
  error: { ...Typography.artistName, color: Colors.dangerText, paddingVertical: Spacing.xs },
  feature: { alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: 340, gap: Spacing.sm },
  featureTitle: { fontFamily: Fonts.displaySemi, fontSize: 28, lineHeight: 34, letterSpacing: -0.6, textAlign: 'center', color: Colors.text },
  description: { ...Typography.body, color: Colors.textSoft, textAlign: 'center', marginBottom: Spacing.md },
  fullButton: { minHeight: 48, paddingHorizontal: Spacing.lg, borderRadius: Radii.full },
  fullLabel: { ...Typography.bodyStrong },
});
