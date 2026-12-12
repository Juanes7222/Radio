import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { ReadingSettingsPanel } from './ReadingSettingsPanel';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  ZoomIn,
} from 'react-native-reanimated';
import { useBible } from '@/hooks/useBible';
import { bibleHighlightKey, toggleBibleHighlight } from '@/lib/bibleReadingPreferences';
import { BibleChapterNavigator } from './BibleChapterNavigator';
import { BibleSearch } from './BibleSearch';
import { Colors, Typography, Radii, Spacing } from '@/constants/theme';
import { tick, success } from '@/lib/haptics';
import { Durations, Easings, Motion } from '@/constants/motion';
import { PressScale } from '@/components/ui/PressScale';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import type { BibleVerse } from '@radio/types';

interface BiblePanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export function BiblePanel({ isOpen, onClose }: BiblePanelProps) {
  const {
    chapterData, isLoading, error, currentBook, currentChapter, currentTranslation,
    actions, books, preferences, updateReadingPreferences,
  } = useBible(isOpen);
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [copiedVerse, setCopiedVerse] = useState<number | null>(null);
  const { fontSize, theme: readingTheme } = preferences;
  const chapterKey = chapterData
    ? bibleHighlightKey(chapterData.translation.abbreviation, chapterData.book.name, chapterData.chapter)
    : null;
  const highlightedVerses = chapterKey ? preferences.highlights[chapterKey] : undefined;

  const isFirstBookAndChapter = currentBook === books[0]?.name && currentChapter === 1;
  const isLastBookAndChapter = currentBook === books[books.length - 1]?.name && currentChapter === (books[books.length - 1]?._count?.chapters || 1);

  const handleNextChapter = () => {
    tick();
    actions.nextChapter();
  };

  const toggleHighlight = (verseNumber: number) => {
    if (!chapterKey) return;
    tick();
    updateReadingPreferences((saved) => toggleBibleHighlight(saved, chapterKey, verseNumber));
  };

  const handlePrevChapter = () => {
    tick();
    actions.prevChapter();
  };

  const handleCopyVerse = (verse: BibleVerse) => {
    Clipboard.setStringAsync(
      `${currentBook} ${currentChapter}:${verse.number} — ${verse.text}`,
    ).catch(() => {});
    success();
    setCopiedVerse(verse.number);
    setTimeout(() => {
      setCopiedVerse(null);
    }, 1500);
  };

  const themeBg =
    readingTheme === 'sepia'
      ? '#2E2418'
      : readingTheme === 'high-contrast'
        ? Colors.ink
        : Colors.inkElevated;
  const themeText =
    readingTheme === 'sepia'
      ? '#E8DCC8'
      : readingTheme === 'high-contrast'
        ? Colors.textBright
        : 'rgba(255, 255, 255, 0.92)';

  return (
    <>
      <AppBottomSheet visible={isOpen} onClose={onClose} snapPoints={['92%', '96%']}>
      <View style={[styles.container, { backgroundColor: themeBg }]}>
        {/* Header Minimalista */}
        <View style={styles.header}>
          <View style={styles.headerPill}>
            <TouchableOpacity style={styles.selectorBtn} onPress={() => setIsNavOpen(true)}>
              <Text style={styles.selectorBookText}>{currentBook}</Text>
              <Text style={styles.selectorChapterText}>{currentChapter}</Text>
              <Ionicons name="chevron-down" size={16} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>
          
          <View style={styles.headerActions}>
            <PressScale
              style={styles.fontSizeBtn}
              onPress={() => setIsSettingsOpen(true)}
              accessibilityLabel="Ajustes de lectura"
            >
              <Text style={styles.fontSizeBtnText}>Aa</Text>
            </PressScale>
            <TouchableOpacity style={styles.iconBtn} onPress={() => setIsSearchOpen(true)}>
              <Ionicons name="search" size={20} color={Colors.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
              <Ionicons name="close" size={20} color={Colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Área de Lectura */}
        <View style={styles.content}>
          {isLoading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={Colors.signal} />
              <Text style={styles.centerText}>Cargando capítulo...</Text>
            </View>
          ) : chapterData?.verses ? (
            <BottomSheetScrollView
              style={{ flex: 1 }}
              contentContainerStyle={styles.versesContainer}
              showsVerticalScrollIndicator={false}
              scrollEnabled={true}
            >
              {/* A chapter turn is a page turn, not a response to a tap: the
                  slowest, softest entrance in the app. Keyed on the chapter so
                  it replays on every turn, and scoped to the reading area so
                  the header keeps its own state. */}
              <Animated.View
                key={`chapter-${currentBook}-${currentChapter}`}
                entering={FadeInDown.duration(Durations.slow).easing(Easing.bezier(...Easings.enter))}
                exiting={FadeIn.duration(Durations.fast)}
              >
                <Text style={styles.chapterTitle}>{currentBook}</Text>
                <Animated.Text
                  entering={FadeIn.delay(Motion.entryStaggerMs * 2).duration(Durations.slow).easing(Easing.bezier(...Easings.enter))}
                  style={styles.chapterSubtitle}
                >
                  Capítulo {currentChapter}
                </Animated.Text>
              </Animated.View>

              <View style={styles.readingArea}>
                {chapterData.verses.map((verse) => {
                  const isCopied = copiedVerse === verse.number;
                  const isHighlighted = highlightedVerses?.includes(verse.number) ?? false;
                  return (
                    <TouchableOpacity
                      key={verse.id}
                      style={[styles.verseRow, isHighlighted && styles.verseRowHighlighted]}
                      activeOpacity={0.6}
                      onPress={() => handleCopyVerse(verse)}
                      onLongPress={() => toggleHighlight(verse.number)}
                      accessibilityLabel={`Versículo ${verse.number}`}
                      accessibilityState={{ selected: isHighlighted }}
                    >
                      <View style={styles.verseNumberColumn}>
                        <Text style={styles.verseNumber}>{verse.number}</Text>
                        {isCopied && (
                          <Animated.View
                            entering={ZoomIn.duration(Durations.normal).easing(Easing.bezier(...Easings.spring))}
                            exiting={FadeIn.duration(Durations.instant)}
                          >
                            <Ionicons name="checkmark-circle" size={14} color={Colors.success} />
                          </Animated.View>
                        )}
                      </View>
                      <Text
                        style={[
                          styles.verseText,
                          { fontSize, color: themeText },
                          isHighlighted && styles.verseTextHighlighted,
                          isCopied && styles.verseTextCopied,
                        ]}
                      >
                        {verse.text}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </BottomSheetScrollView>
          ) : (
            <View style={styles.centerBox}>
              <Text style={styles.centerText}>{error ?? 'No se encontró el capítulo.'}</Text>
            </View>
          )}
        </View>

        {/* Barra de navegación inferior fija */}
        <View style={styles.bottomBar}>
          <View style={styles.bottomNav}>
            <PressScale
              style={[styles.navBtn, (isLoading || isFirstBookAndChapter) && styles.navBtnDisabled]}
              disabled={isLoading || isFirstBookAndChapter}
              onPress={handlePrevChapter}
              accessibilityLabel="Capítulo anterior"
            >
              <Ionicons name="arrow-back" size={18} color={isLoading || isFirstBookAndChapter ? Colors.textMuted : Colors.text} />
            </PressScale>

            <View style={styles.translationBadge}>
              <Text style={styles.translationText}>
                {chapterData?.translation?.abbreviation ?? currentTranslation}
              </Text>
            </View>

            <PressScale
              style={[styles.navBtn, (isLoading || isLastBookAndChapter) && styles.navBtnDisabled]}
              disabled={isLoading || isLastBookAndChapter}
              onPress={handleNextChapter}
              accessibilityLabel="Capítulo siguiente"
            >
              <Ionicons name="arrow-forward" size={18} color={isLoading || isLastBookAndChapter ? Colors.textMuted : Colors.text} />
            </PressScale>
          </View>
        </View>

        <BibleChapterNavigator isOpen={isNavOpen} onClose={() => setIsNavOpen(false)} books={books} currentBook={currentBook} onSelect={actions.setPosition} />
        <BibleSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} onSearch={actions.searchBible} onSelect={actions.setPosition} />
      </View>
    </AppBottomSheet>

    <ReadingSettingsPanel
      visible={isSettingsOpen}
      onClose={() => setIsSettingsOpen(false)}
      fontSize={fontSize}
      onFontSizeChange={(fontSize) => updateReadingPreferences((saved) => ({ ...saved, fontSize }))}
      theme={readingTheme}
      onThemeChange={(theme) => updateReadingPreferences((saved) => ({ ...saved, theme }))}
    />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.inkElevated,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderGlass,
    marginHorizontal: -4,
  },
  headerPill: {
    backgroundColor: Colors.surfaceGlass,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  selectorBookText: {
    ...Typography.body,
    fontWeight: '600',
    color: Colors.text,
  },
  selectorChapterText: {
    ...Typography.body,
    color: Colors.signal,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    gap: Spacing.xs,
    alignItems: 'center',
  },
  fontSizeBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    backgroundColor: Colors.surfaceGlass,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    // These are the primary legibility control of a reading surface; at 4dp of
    // vertical padding they were ~28dp tall, well under a reliable touch.
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontSizeBtnText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
  },
  fontSizeBtnDisabled: {
    opacity: 0.3,
  },
  iconBtn: {
    padding: Spacing.xs + 2,
    backgroundColor: Colors.surfaceGlass,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    minHeight: 420,
  },
  versesContainer: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.lg,
    paddingBottom: 120, 
  },
  chapterTitle: {
    ...Typography.screenTitle,
    fontSize: 26,
    color: Colors.text,
    textAlign: 'center',
    fontFamily: Typography.display.fontFamily,
  },
  chapterSubtitle: {
    ...Typography.body,
    fontSize: 13,
    color: Colors.signal,
    textAlign: 'center',
    marginBottom: Spacing.xl,
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '700' as const,
  },
  readingArea: {
    gap: Spacing.md,
  },
  verseRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  verseRowHighlighted: {
    backgroundColor: Colors.signalMuted,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xs,
  },
  verseNumberColumn: {
    alignItems: 'center',
    width: 22,
    marginRight: Spacing.md,
    marginTop: 4,
    gap: 2,
  },
  verseNumber: {
    ...Typography.body,
    fontSize: 12,
    fontWeight: '800',
    color: Colors.signal,
    opacity: 0.9,
  },
  verseText: {
    ...Typography.body,
    color: 'rgba(255, 255, 255, 0.92)',
    lineHeight: 26,
    flex: 1,
  },
  verseTextCopied: {
    color: Colors.success,
  },
  verseTextHighlighted: {
    color: Colors.signalLight,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.borderGlass,
    backgroundColor: Colors.inkElevated,
    paddingBottom: 12,
  },
  bottomNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.inkElevated,
  },
  navBtn: {
    padding: Spacing.sm,
    borderRadius: Radii.full,
    backgroundColor: Colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnDisabled: {
    opacity: 0.3,
  },
  translationBadge: {
    paddingHorizontal: Spacing.md,
  },
  translationText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textMuted,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  centerText: {
    ...Typography.body,
    color: Colors.textMuted,
    marginTop: Spacing.md,
  },
});
