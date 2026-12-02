import { Ionicons } from '@expo/vector-icons';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, Radii, Spacing, StationBrandColors, Typography } from '@/constants/theme';
import { StationAction } from './StationAction';

export const FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=100074024491964';
export const INSTAGRAM_URL = 'https://www.instagram.com/iglesiacartagommm/';
export const MEDIA_LINKS = [
  {
    id: 'youtube',
    label: 'YouTube',
    description: 'Videos de la emisora',
    url: 'https://www.youtube.com/@emisoralavozdelaverdad9188',
  },
  {
    id: 'spotify',
    label: 'Spotify',
    description: 'Escucha el pódcast',
    url: 'https://open.spotify.com/show/7hSkCQDHvdjr4aYE5X6Gv4?si=a4cfd87d109543a2',
  },
] as const;

interface StationChannelsProps {
  liveUrl: string | null;
  twoColumns: boolean;
  onOpenLink: (url: string) => void;
}

export function StationChannels({ liveUrl, twoColumns, onOpenLink }: StationChannelsProps) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>Canales digitales</Text>
      <StationAction
        style={[styles.facebook, liveUrl && styles.facebookLive]}
        onPress={() => onOpenLink(liveUrl ?? FACEBOOK_URL)}
        accessibilityRole="link"
        accessibilityLabel={liveUrl ? 'Facebook, ver transmisión en vivo' : 'Facebook, página de la emisora'}
        accessibilityHint="Se abre fuera de la app"
      >
        <Ionicons name="logo-facebook" size={30} color={StationBrandColors.facebook} aria-hidden />
        <View style={styles.rowText}>
          <Text style={styles.linkTitle}>Facebook</Text>
          {liveUrl ? (
            <View style={styles.liveLabel}>
              <View style={styles.liveDot} aria-hidden />
              <Text style={styles.liveText}>Ver en vivo</Text>
            </View>
          ) : (
            <Text style={styles.linkDescription}>Página de la emisora</Text>
          )}
        </View>
        <Ionicons name="open-outline" size={16} color={Colors.textSoft} aria-hidden />
      </StationAction>

      <View style={[styles.mediaLinks, twoColumns && styles.mediaGrid]}>
        {MEDIA_LINKS.map((link) => (
          <StationAction
            key={link.id}
            style={[styles.mediaLink, twoColumns && styles.mediaTile]}
            onPress={() => onOpenLink(link.url)}
            accessibilityRole="link"
            accessibilityLabel={`${link.label}, ${link.description}`}
            accessibilityHint="Se abre fuera de la app"
          >
            <View style={[styles.mediaIcon, twoColumns && styles.mediaTileIcon]} aria-hidden>
              {link.id === 'youtube' ? (
                <Ionicons name="logo-youtube" size={26} color={StationBrandColors.youtube} />
              ) : (
                <FontAwesome name="spotify" size={25} color={StationBrandColors.spotify} />
              )}
              {twoColumns && <Ionicons name="open-outline" size={15} color={Colors.textMuted} />}
            </View>
            <View style={styles.rowText}>
              <Text style={styles.linkTitle}>{link.label}</Text>
              <Text style={styles.linkDescription}>{link.description}</Text>
            </View>
            {!twoColumns && <Ionicons name="open-outline" size={15} color={Colors.textMuted} aria-hidden />}
          </StationAction>
        ))}
      </View>

      <StationAction
        style={styles.instagram}
        onPress={() => onOpenLink(INSTAGRAM_URL)}
        accessibilityRole="link"
        accessibilityLabel="Instagram, iglesia de Cartago"
        accessibilityHint="Se abre fuera de la app"
      >
        <Ionicons name="logo-instagram" size={24} color={StationBrandColors.instagram} aria-hidden />
        <View style={styles.rowText}>
          <Text style={styles.linkTitle}>Instagram</Text>
          <Text style={styles.linkDescription}>Iglesia de Cartago</Text>
        </View>
        <Ionicons name="open-outline" size={15} color={Colors.textMuted} aria-hidden />
      </StationAction>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.sm },
  heading: { ...Typography.screenTitle, color: Colors.text, marginBottom: Spacing.xs },
  facebook: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 72,
    padding: Spacing.md,
    borderRadius: Radii.lg,
    backgroundColor: Colors.artworkHighlight,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  facebookLive: { borderColor: Colors.tally },
  liveLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  liveDot: { width: 7, height: 7, borderRadius: Radii.full, backgroundColor: Colors.tally },
  liveText: { ...Typography.captionStrong, color: Colors.dangerText, flexShrink: 1 },
  rowText: { flex: 1 },
  linkTitle: { ...Typography.bodyStrong, color: Colors.text },
  linkDescription: { ...Typography.caption, color: Colors.textMuted },
  mediaLinks: { gap: Spacing.sm },
  mediaGrid: { flexDirection: 'row' },
  mediaLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 64,
    padding: Spacing.md,
    backgroundColor: Colors.inkElevated,
    borderRadius: Radii.md,
  },
  mediaTile: { flex: 1, flexDirection: 'column', alignItems: 'stretch' },
  mediaIcon: { width: 30, alignItems: 'center' },
  mediaTileIcon: { width: '100%', flexDirection: 'row', justifyContent: 'space-between' },
  instagram: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 60,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
});
