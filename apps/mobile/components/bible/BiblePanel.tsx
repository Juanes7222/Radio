import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Pressable, type ListRenderItem } from 'react-native';
import { ReadingSettingsPanel } from './ReadingSettingsPanel';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, FadeIn } from 'react-native-reanimated';
import type { BibleQueryResponse, BibleVerse } from '@radio/types';
import { useBible } from '@/hooks/useBible';
import {
  bibleHighlightKey, bibleVerseKey, setBibleVerseSaved, toggleBibleHighlight, type SavedBibleVerse,
} from '@/lib/bibleReadingPreferences';
import { BibleChapterNavigator } from './BibleChapterNavigator';
import { BibleSearch } from './BibleSearch';
import { BibleVerseSheet, type BibleVerseSheetView } from './BibleVerseSheet';
import { Colors, Typography, Radii, Spacing } from '@/constants/theme';
import { tick } from '@/lib/haptics';
import { Durations, Easings } from '@/constants/motion';
import { PressScale } from '@/components/ui/PressScale';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { BottomSheetFlatList } from '@gorhom/bottom-sheet';
import { startPerfAttempt } from '@/lib/perf';

const chapterEntrance = FadeIn.duration(Durations.fast).easing(Easing.bezier(...Easings.enter));

function verseKey(verse: BibleVerse) {
  return verse.id;
}

function VerseSeparator() {
  return <View style={styles.verseSeparator} />;
}

function toSavedVerse(chapter: BibleQueryResponse, verse: BibleVerse): SavedBibleVerse {
  return {
    translation: chapter.translation.abbreviation,
    book: chapter.book.name,
    chapter: chapter.chapter,
    verse: verse.number,
    text: verse.text,
  };
}

interface VerseRowProps {
  verse: BibleVerse;
  fontSize: number;
  textColor: string;
  isSaved: boolean;
  isHighlighted: boolean;
  onSelect: (verse: BibleVerse) => void;
  onToggleHighlight: (verseNumber: number) => void;
}

const VerseRow = memo(function VerseRow({
  verse, fontSize, textColor, isSaved, isHighlighted, onSelect, onToggleHighlight,
}: VerseRowProps) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.verseRow,
        isHighlighted && styles.verseRowHighlighted,
        pressed && styles.pressed,
      ]}
      onPress={() => onSelect(verse)}
      onLongPress={() => onToggleHighlight(verse.number)}
      accessibilityRole="button"
      accessibilityLabel={`Versículo ${verse.number}${isSaved ? ', guardado' : ''}. ${verse.text}`}
      accessibilityHint="Abre las opciones del versículo"
      accessibilityState={{ selected: isHighlighted }}
    >
      <View style={styles.verseNumberColumn}>
        <Text style={styles.verseNumber}>{verse.number}</Text>
        {isSaved && (
          <Ionicons name="bookmark" size={14} color={Colors.signalLight} accessible={false} />
        )}
      </View>
      <Text
        style={[
          styles.verseText,
          { fontSize, color: textColor },
          isHighlighted && styles.verseTextHighlighted,
        ]}
      >
        {verse.text}
      </Text>
    </Pressable>
  );
});

interface BiblePanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BiblePanel = memo(function BiblePanel({ isOpen, onClose }: BiblePanelProps) {
  const {
    chapterData, isLoading, error, currentBook, currentChapter, currentTranslation,
    actions, books, preferences, updateReadingPreferences,
  } = useBible(isOpen);
  const openingTiming = useRef<ReturnType<typeof startPerfAttempt> | null>(null);
  useEffect(() => {
    if (!isOpen) return;
    const finish = startPerfAttempt('bible_open');
    openingTiming.current = finish;
    return () => {
      finish('cancelled');
      openingTiming.current = null;
    };
  }, [isOpen]);

  const hasVerses = Boolean(chapterData?.verses.length);
  useEffect(() => {
    if (!isOpen || isLoading) return;
    openingTiming.current?.(hasVerses ? 'ready' : 'failed');
  }, [hasVerses, isLoading, isOpen]);
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [verseView, setVerseView] = useState<BibleVerseSheetView | null>(null);
  const { fontSize, theme: readingTheme, savedVerses } = preferences;
  const savedVerseKeys = useMemo(() => new Set(savedVerses.map(bibleVerseKey)), [savedVerses]);
  const selectedVerse = verseView?.kind === 'verse' ? verseView.verse : null;
  const selectedIsSaved = selectedVerse !== null && savedVerseKeys.has(bibleVerseKey(selectedVerse));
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

  const toggleHighlight = useCallback((verseNumber: number) => {
    if (!chapterKey) return;
    tick();
    updateReadingPreferences((saved) => toggleBibleHighlight(saved, chapterKey, verseNumber));
  }, [chapterKey, updateReadingPreferences]);

  const handlePrevChapter = () => {
    tick();
    actions.prevChapter();
  };

  const closeReader = useCallback(() => {
    setVerseView(null);
    onClose();
  }, [onClose]);

  const toggleSavedVerse = () => {
    if (!selectedVerse) return;
    updateReadingPreferences((saved) => setBibleVerseSaved(saved, selectedVerse, !selectedIsSaved));
    if (verseView?.kind === 'verse' && verseView.fromSaved && selectedIsSaved) {
      setVerseView({ kind: 'saved' });
    }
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

  const selectVerse = useCallback((verse: BibleVerse) => {
    if (!chapterData) return;
    setVerseView({ kind: 'verse', verse: toSavedVerse(chapterData, verse), fromSaved: false });
  }, [chapterData]);

  const renderVerse = useCallback<ListRenderItem<BibleVerse>>(({ item: verse }) => {
    if (!chapterData) return null;

    return (
      <VerseRow
        verse={verse}
        fontSize={fontSize}
        textColor={themeText}
        isSaved={savedVerseKeys.has(bibleVerseKey(toSavedVerse(chapterData, verse)))}
        isHighlighted={highlightedVerses?.includes(verse.number) ?? false}
        onSelect={selectVerse}
        onToggleHighlight={toggleHighlight}
      />
    );
  }, [chapterData, fontSize, highlightedVerses, savedVerseKeys, selectVerse, themeText, toggleHighlight]);

  return (
    <>
      <AppBottomSheet visible={isOpen} onClose={closeReader} snapPoints={['92%', '96%']}>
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
            <TouchableOpacity onPress={closeReader} style={styles.iconBtn}>
              <Ionicons name="close" size={20} color={Colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.chapterHeader}>
          <Animated.View
            key={`chapter-${currentBook}-${currentChapter}`}
            style={styles.chapterHeading}
            entering={chapterEntrance}
          >
            <Text style={styles.chapterTitle} accessibilityRole="header">{currentBook}</Text>
            <Text style={styles.chapterSubtitle}>Capítulo {currentChapter}</Text>
          </Animated.View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Versículos guardados"
            onPress={() => setVerseView({ kind: 'saved' })}
            style={({ pressed }) => [styles.savedButton, pressed && styles.savedButtonPressed]}
          >
            <Ionicons name="bookmark-outline" size={18} color={Colors.signalLight} accessible={false} />
            <Text style={styles.savedButtonText}>Guardados</Text>
          </Pressable>
        </View>

        {/* Área de Lectura */}
        <View style={styles.content}>
          {isLoading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={Colors.signal} />
              <Text style={styles.centerText}>Cargando capítulo...</Text>
            </View>
          ) : chapterData?.verses ? (
            <BottomSheetFlatList
              key={chapterKey}
              data={chapterData.verses}
              renderItem={renderVerse}
              keyExtractor={verseKey}
              ItemSeparatorComponent={VerseSeparator}
              style={styles.content}
              contentContainerStyle={styles.versesContainer}
              windowSize={7}
              showsVerticalScrollIndicator={false}
            />
          ) : (
            <View style={styles.centerBox}>
              <Text style={styles.centerText}>{error ?? 'No se encontró el capítulo.'}</Text>
            </View>
          )}
        </View>

        {/* Chapter navigation */}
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
    <BibleVerseSheet
      view={isOpen ? verseView : null}
      savedVerses={savedVerses}
      isSaved={selectedIsSaved}
      isHighlighted={selectedVerse !== null && (highlightedVerses?.includes(selectedVerse.verse) ?? false)}
      onClose={() => setVerseView(null)}
      onBack={() => setVerseView({ kind: 'saved' })}
      onSelectSaved={(verse) => setVerseView({ kind: 'verse', verse, fromSaved: true })}
      onToggleSaved={toggleSavedVerse}
      onToggleHighlight={() => {
        if (selectedVerse) toggleHighlight(selectedVerse.verse);
      }}
    />
    </>
  );
});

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
  },
  versesContainer: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.lg,
  },
  chapterHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  chapterHeading: { flexShrink: 1 },
  chapterTitle: {
    ...Typography.screenTitle,
    fontSize: 26,
    color: Colors.text,
    fontFamily: Typography.display.fontFamily,
  },
  chapterSubtitle: {
    ...Typography.body,
    fontSize: 13,
    color: Colors.signal,
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '700' as const,
  },
  verseSeparator: {
    height: Spacing.md,
  },
  verseRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    minHeight: 48,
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
  verseTextHighlighted: {
    color: Colors.signalLight,
  },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.borderGlass,
    backgroundColor: Colors.inkElevated,
    paddingBottom: Spacing.md,
  },
  bottomNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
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
    alignItems: 'center',
    flexShrink: 1,
  },
  savedButton: {
    minHeight: 48,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radii.sm,
    flexShrink: 1,
  },
  savedButtonText: {
    ...Typography.bodyStrong,
    color: Colors.signalLight,
    flexShrink: 1,
    textAlign: 'center',
  },
  savedButtonPressed: { backgroundColor: Colors.signalMuted },
  pressed: {
    opacity: 0.72,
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
