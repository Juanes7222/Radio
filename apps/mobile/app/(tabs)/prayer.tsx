import { useCallback, useState } from 'react';
import { BackHandler, Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import * as Clipboard from 'expo-clipboard';
import Animated, { FadeIn } from 'react-native-reanimated';
import { PrayerLight } from '@/components/prayer/PrayerLight';
import { PrayerAction, prayerLayout } from '@/components/prayer/PrayerScaffold';
import { StationAction } from '@/components/station/StationAction';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { useDailyVerse } from '@/hooks/useDailyVerse';
import { usePrayerAnswers } from '@/hooks/usePrayerAnswers';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { tick } from '@/lib/haptics';
import { unreadAnswerSummary } from '@/lib/prayer';

export default function PrayerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const verse = useDailyVerse();
  const { unreadAnswerCount } = usePrayerAnswers();
  const [showPassage, setShowPassage] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const version = verse?.passage.translation.abbreviation;
  const citation = verse ? `${verse.reference} · ${version}` : '';

  useFocusEffect(useCallback(() => {
    if (!showPassage) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setShowPassage(false);
      return true;
    });
    return () => back.remove();
  }, [showPassage]));

  async function shareVerse() {
    if (!verse) return;
    setShareStatus(null);
    const message = `${verse.text}\n\n${citation}\n\nLa Voz de la Verdad`;
    try {
      if (Platform.OS === 'web') {
        if (!(await Clipboard.setStringAsync(message))) throw new Error();
        setShareStatus('Versículo copiado.');
      } else {
        await Share.share({ message });
      }
    } catch {
      setShareStatus('No pudimos compartir el versículo. Intenta de nuevo.');
    }
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <ScrollView
        contentContainerStyle={[prayerLayout.column, styles.content]}
        accessibilityElementsHidden={showPassage}
        importantForAccessibility={showPassage ? 'no-hide-descendants' : 'auto'}
        aria-hidden={showPassage}
      >
        <View style={styles.intro}>
          <View style={styles.art}>
            <PrayerLight />
          </View>
          <View style={styles.introCopy}>
            <Text style={[prayerLayout.title, styles.title]} accessibilityRole="header">Oremos juntos</Text>
            <Text style={styles.introText}>Comparte tu petición de oración con el equipo de La Voz de la Verdad.</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <PrayerAction primary icon="create-outline" label="Escribir una petición" onPress={() => router.push('/prayer/compose')} />
          <StationAction
            style={styles.history}
            accessibilityRole="button"
            onPress={() => { tick(); router.push('/prayer-history'); }}
          >
            <View style={styles.historyIcon}>
              <Ionicons name="journal-outline" size={22} color={Colors.signalLight} aria-hidden />
            </View>
            <View style={styles.historyText}>
              <Text style={styles.historyTitle}>Mis peticiones</Text>
              <Text style={[styles.historyCaption, unreadAnswerCount > 0 && styles.unread]}>
                {unreadAnswerCount > 0 ? unreadAnswerSummary(unreadAnswerCount) : 'Consulta tus peticiones y las respuestas.'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} aria-hidden />
          </StationAction>
        </View>

        {verse && (
          <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(220)} style={styles.verse}>
            <View style={styles.verseHeading}>
              <Ionicons name="book-outline" size={17} color={Colors.signalLight} aria-hidden />
              <Text style={styles.verseLabel} accessibilityRole="header">Versículo del día</Text>
              <View style={styles.verseRule} />
            </View>
            <Text style={styles.verseText}>{verse.text}</Text>
            <Text style={styles.citation}>{citation}</Text>
            <View style={styles.verseActions}>
              <StationAction
                style={styles.textAction}
                onPress={() => { tick(); setShowPassage(true); }}
                accessibilityRole="button"
              >
                <Text style={styles.textActionLabel}>Leer capítulo</Text>
                <Ionicons name="arrow-forward" size={16} color={Colors.signalLight} aria-hidden />
              </StationAction>
              <StationAction
                style={styles.textAction}
                onPress={() => { tick(); void shareVerse(); }}
                accessibilityRole="button"
                accessibilityLabel="Compartir versículo del día"
              >
                <Ionicons name="share-outline" size={18} color={Colors.signalLight} aria-hidden />
                <Text style={styles.textActionLabel}>Compartir</Text>
              </StationAction>
            </View>
            {shareStatus && <Text style={prayerLayout.body} accessibilityLiveRegion="polite">{shareStatus}</Text>}
          </Animated.View>
        )}
      </ScrollView>

      {verse && (
        <AppBottomSheet visible={showPassage} onClose={() => setShowPassage(false)} snapPoints={['85%']}>
          <View style={styles.chapter} accessibilityViewIsModal>
            <View style={styles.chapterHeader}>
              <View style={styles.historyText}>
                <Text style={prayerLayout.title} accessibilityRole="header">{verse.passage.book.name} {verse.passage.chapter}</Text>
                <Text style={prayerLayout.body}>{verse.passage.translation.name}</Text>
              </View>
              <StationAction
                style={prayerLayout.iconAction}
                onPress={() => setShowPassage(false)}
                accessibilityLabel="Cerrar capítulo"
                accessibilityRole="button"
              >
                <Ionicons name="close" size={24} color={Colors.text} aria-hidden />
              </StationAction>
            </View>
            <BottomSheetScrollView contentContainerStyle={styles.chapterContent}>
              {verse.passage.verses.map(({ id, number, text }) => (
                <Text
                  key={id}
                  style={[styles.chapterVerse, number === verse.number && styles.highlighted]}
                  accessibilityLabel={number === verse.number ? `Versículo del día. ${number}. ${text}` : undefined}
                >
                  <Text style={styles.verseNumber}>{number}  </Text>{text}
                </Text>
              ))}
              <PrayerAction
                label="Abrir la Biblia"
                icon="book-outline"
                onPress={() => {
                  setShowPassage(false);
                  router.navigate({ pathname: '/', params: { bible: '1' } });
                }}
              />
            </BottomSheetScrollView>
          </View>
        </AppBottomSheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.ink },
  content: { paddingTop: Spacing.lg, paddingBottom: Spacing.xl, gap: Spacing.lg },
  intro: {
    backgroundColor: Colors.inkElevated,
    borderRadius: Radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderGlass,
    overflow: 'hidden',
  },
  art: { alignItems: 'flex-end', paddingRight: Spacing.md },
  introCopy: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg, gap: Spacing.sm },
  title: { fontSize: 36, lineHeight: 41, letterSpacing: -1 },
  introText: { ...Typography.body, color: Colors.textSoft, maxWidth: 340 },
  actions: { gap: Spacing.sm },
  history: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radii.xs,
  },
  historyIcon: { borderRadius: Radii.sm, backgroundColor: Colors.signalMuted, padding: Spacing.sm },
  historyText: { flex: 1, gap: Spacing.xs },
  historyTitle: { ...Typography.bodyStrong, color: Colors.text },
  historyCaption: { ...Typography.caption, color: Colors.textMuted },
  unread: { color: Colors.signalLight },
  verse: {
    borderLeftWidth: 2,
    borderLeftColor: Colors.signal,
    paddingTop: Spacing.xs,
    paddingLeft: Spacing.md,
    gap: Spacing.sm,
  },
  verseHeading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  verseLabel: { ...Typography.captionStrong, flexShrink: 1, color: Colors.signalLight },
  verseRule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: Colors.borderGlass },
  verseText: { ...Typography.message, fontSize: 23, lineHeight: 33, color: Colors.text },
  citation: { ...Typography.captionStrong, color: Colors.textMuted },
  verseActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.md },
  textAction: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radii.xs,
  },
  textActionLabel: { ...Typography.captionStrong, color: Colors.signalLight, flexShrink: 1 },
  chapter: { flex: 1 },
  chapterHeader: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start', paddingBottom: Spacing.md },
  chapterContent: { paddingBottom: Spacing.lg, gap: Spacing.sm },
  chapterVerse: { ...Typography.body, color: Colors.textSoft, padding: Spacing.sm },
  highlighted: { backgroundColor: Colors.signalMuted, borderLeftWidth: 2, borderColor: Colors.signal },
  verseNumber: { ...Typography.captionStrong, color: Colors.signalLight },
});
