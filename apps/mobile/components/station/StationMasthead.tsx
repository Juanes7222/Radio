import { Ionicons } from '@expo/vector-icons';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import stationMicrophone from '@assets/img/LOGO_UNICO_SINFONDO.png';
import { WEB_URL } from '@/constants/api';
import { Entrances } from '@/constants/motion';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { StationAction } from './StationAction';

export const STATION_NAME = 'La Voz de la Verdad';
const STATION_DOMAIN = WEB_URL.replace(/^https?:\/\//, '').replace(/\/+$/, '');
const LOGO_ENTRANCE = Entrances.enterSheet();

function StationMicrophone({ compact }: { compact: boolean }) {
  const reduceMotion = useReducedMotion();

  return (
    <Animated.View
      style={[styles.microphone, compact && styles.microphoneCompact]}
      entering={reduceMotion ? undefined : LOGO_ENTRANCE}
      pointerEvents="none"
      aria-hidden
    >
      {!compact && (
        <Svg style={styles.waves} width={116} height={86} viewBox="0 0 116 86">
          <Path
            d="M24 23Q13 37 24 51M92 23Q103 37 92 51"
            fill="none"
            stroke={Colors.signalLight}
            strokeOpacity={0.65}
            strokeLinecap="round"
          />
          <Path
            d="M15 16Q0 37 15 58M101 16Q116 37 101 58"
            fill="none"
            stroke={Colors.signalLight}
            strokeOpacity={0.30}
            strokeLinecap="round"
          />
        </Svg>
      )}
      <Image source={stationMicrophone} style={styles.microphoneImage} resizeMode="contain" />
    </Animated.View>
  );
}

interface StationMastheadProps {
  compact: boolean;
  onOpenWebsite: () => void;
  onShare: () => void;
}

export function StationMasthead({ compact, onOpenWebsite, onShare }: StationMastheadProps) {
  return (
    <View style={styles.masthead}>
      <View style={styles.identity}>
        <View style={[styles.brandRow, compact && styles.brandRowCompact]}>
          <View style={[styles.brandText, !compact && styles.brandTextBesideLogo]}>
            <Text accessibilityRole="header" style={styles.title}>{STATION_NAME}</Text>
            <View style={styles.location}>
              <Ionicons name="location-outline" size={15} color={Colors.signalLight} aria-hidden />
              <Text style={styles.locationText}>Cartago, Colombia</Text>
            </View>
          </View>
          <StationMicrophone compact={compact} />
        </View>
        <Text style={styles.description}>Radio cristiana. Música, prédicas y lectura bíblica.</Text>
      </View>
      <View style={[styles.actions, compact && styles.actionsCompact]}>
        <StationAction
          style={styles.website}
          onPress={onOpenWebsite}
          accessibilityRole="link"
          accessibilityLabel={`Sitio oficial, ${STATION_DOMAIN}`}
          accessibilityHint="Se abre en el navegador"
        >
          {!compact && <Ionicons name="globe-outline" size={20} color={Colors.signalLight} aria-hidden />}
          <View style={styles.websiteText}>
            <Text style={styles.websiteTitle}>Sitio oficial</Text>
            <Text style={styles.websiteDomain}>{STATION_DOMAIN}</Text>
          </View>
          <Ionicons name="open-outline" size={16} color={Colors.signalLight} aria-hidden />
        </StationAction>
        <StationAction
          style={styles.share}
          onPress={onShare}
          accessibilityRole="button"
          accessibilityLabel="Compartir la emisora"
          accessibilityHint="Abre las opciones para compartir el enlace de la emisora"
        >
          <Ionicons name="share-social-outline" size={21} color={Colors.text} aria-hidden />
        </StationAction>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  masthead: {
    overflow: 'hidden',
    borderRadius: Radii.xl,
    backgroundColor: Colors.inkSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  identity: { padding: Spacing.lg, gap: Spacing.sm },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  brandRowCompact: { flexDirection: 'column-reverse', alignItems: 'flex-start' },
  brandText: { gap: Spacing.sm },
  brandTextBesideLogo: { flex: 1 },
  microphone: { width: 80, height: 126 },
  microphoneCompact: { width: 48, height: 76 },
  microphoneImage: { width: '100%', height: '100%' },
  waves: { position: 'absolute', top: Spacing.sm, left: -18 },
  title: {
    fontFamily: Fonts.displayBold,
    fontSize: 38,
    lineHeight: 42,
    letterSpacing: -1.1,
    color: Colors.text,
  },
  location: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  locationText: { ...Typography.captionStrong, color: Colors.signalLight, flexShrink: 1 },
  description: { ...Typography.body, color: Colors.textSoft, marginTop: Spacing.xs, maxWidth: 250 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
    backgroundColor: Colors.inkElevated,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  actionsCompact: { paddingHorizontal: Spacing.sm },
  website: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingStart: Spacing.xs,
  },
  websiteText: { flex: 1 },
  websiteTitle: { ...Typography.bodyStrong, color: Colors.text },
  websiteDomain: { ...Typography.caption, color: Colors.textMuted },
  share: {
    minHeight: 48,
    minWidth: 48,
    borderRadius: Radii.full,
    backgroundColor: Colors.signalMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
