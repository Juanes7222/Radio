import { useRef, useState } from 'react';
import {
  AccessibilityInfo, findNodeHandle, FlatList, Modal, Platform, Pressable,
  ScrollView, Share, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { success, tick } from '@/lib/haptics';
import { bibleVerseKey, bibleVerseReference, type SavedBibleVerse } from '@/lib/bibleReadingPreferences';

export type BibleVerseSheetView =
  | { kind: 'saved' }
  | { kind: 'verse'; verse: SavedBibleVerse; fromSaved: boolean };

interface BibleVerseSheetProps {
  view: BibleVerseSheetView | null;
  savedVerses: SavedBibleVerse[];
  isSaved: boolean;
  isHighlighted: boolean;
  onClose: () => void;
  onBack: () => void;
  onSelectSaved: (verse: SavedBibleVerse) => void;
  onToggleSaved: () => void;
  onToggleHighlight: () => void;
}

export function BibleVerseSheet({
  view, savedVerses, isSaved, isHighlighted,
  onClose, onBack, onSelectSaved, onToggleSaved, onToggleHighlight,
}: BibleVerseSheetProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const heading = useRef<Text>(null);
  const verse = view?.kind === 'verse' ? view.verse : null;
  const fromSaved = view?.kind === 'verse' && view.fromSaved;
  const isLibrary = view?.kind === 'saved';

  return (
    <Modal
      visible={view !== null}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={fromSaved ? onBack : onClose}
      onShow={() => {
        if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
      }}
    >
      <View style={[
        styles.overlay,
        { paddingTop: insets.top + Spacing.sm, paddingLeft: insets.left, paddingRight: insets.right },
      ]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} focusable={false} />
        <View
          style={[styles.sheet, isLibrary && styles.librarySheet, { paddingBottom: insets.bottom + Spacing.sm }]}
          accessibilityViewIsModal
          onAccessibilityEscape={fromSaved ? onBack : onClose}
        >
          <View style={styles.header}>
            {fromSaved && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Volver a versículos guardados"
                onPress={onBack}
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
              >
                <Ionicons name="arrow-back" size={20} color={Colors.text} />
              </Pressable>
            )}
            <View style={styles.headerText}>
              <Text ref={heading} accessible accessibilityRole="header" style={styles.title}>
                {verse ? bibleVerseReference(verse) : 'Versículos guardados'}
              </Text>
              {verse && <Text style={styles.translation}>{verse.translation}</Text>}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={verse ? 'Cerrar opciones del versículo' : 'Cerrar versículos guardados'}
              onPress={onClose}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={22} color={Colors.text} />
            </Pressable>
          </View>

          {verse && (
            <VerseActions
              key={bibleVerseKey(verse)}
              verse={verse}
              isSaved={isSaved}
              isHighlighted={isHighlighted}
              onToggleSaved={onToggleSaved}
              onToggleHighlight={fromSaved ? undefined : onToggleHighlight}
            />
          )}
          {isLibrary && (
            <FlatList
              data={savedVerses}
              keyExtractor={bibleVerseKey}
              contentContainerStyle={styles.collection}
              ListEmptyComponent={
                <View style={styles.empty}>
                  <Ionicons name="bookmark-outline" size={26} color={Colors.signalLight} accessible={false} />
                  <Text style={styles.emptyTitle}>Aún no tienes versículos guardados</Text>
                  <Text style={styles.emptyText}>Toca un versículo en la Biblia y elige Guardar para encontrarlo aquí.</Text>
                </View>
              }
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onSelectSaved(item)}
                  style={({ pressed }) => [styles.savedRow, pressed && styles.pressed]}
                >
                  <View style={styles.savedRowText}>
                    <Text style={styles.savedReference}>{bibleVerseReference(item)} · {item.translation}</Text>
                    <Text style={styles.savedExcerpt} numberOfLines={2}>{item.text}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} accessible={false} />
                </Pressable>
              )}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

interface VerseActionsProps {
  verse: SavedBibleVerse;
  isSaved: boolean;
  isHighlighted: boolean;
  onToggleSaved: () => void;
  onToggleHighlight?: () => void;
}

function VerseActions({ verse, isSaved, isHighlighted, onToggleSaved, onToggleHighlight }: VerseActionsProps) {
  const shareButton = useRef<View>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [status, setStatus] = useState<{ message: string; error: boolean } | null>(null);

  async function sendVerse(action: 'copy' | 'share'): Promise<void> {
    const reference = bibleVerseReference(verse);
    const message = `${verse.text}\n\n${reference} · ${verse.translation}`;
    setIsWorking(true);
    setStatus(null);
    try {
      if (action === 'copy' || Platform.OS === 'web') {
        if (!(await Clipboard.setStringAsync(message))) throw new Error();
        success();
        setStatus({ message: 'Versículo copiado.', error: false });
        if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility('Versículo copiado.');
      } else {
        await Share.share(
          { message },
          { subject: reference, anchor: findNodeHandle(shareButton.current) ?? undefined },
        );
      }
    } catch {
      const message = action === 'copy'
        ? 'No pudimos copiar el versículo. Intenta de nuevo.'
        : 'No pudimos compartir el versículo. Intenta de nuevo.';
      setStatus({ message, error: true });
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <ScrollView style={styles.actionsScroll} contentContainerStyle={styles.actionsContent}>
      <Text style={styles.verseText}>{verse.text}</Text>
      <View style={styles.actions}>
        <VerseAction
          icon={isSaved ? 'bookmark' : 'bookmark-outline'}
          label={isSaved ? 'Quitar de guardados' : 'Guardar'}
          primary
          onPress={() => {
            onToggleSaved();
            success();
            AccessibilityInfo.announceForAccessibility(isSaved ? 'Versículo quitado de guardados.' : 'Versículo guardado.');
          }}
        />
        <VerseAction
          buttonRef={shareButton}
          icon="share-outline"
          label="Compartir"
          disabled={isWorking}
          onPress={() => { void sendVerse('share'); }}
        />
        <VerseAction
          icon="copy-outline"
          label="Copiar"
          disabled={isWorking}
          onPress={() => { void sendVerse('copy'); }}
        />
        {onToggleHighlight && (
          <VerseAction
            icon="color-palette-outline"
            label={isHighlighted ? 'Quitar resaltado' : 'Resaltar'}
            onPress={() => {
              onToggleHighlight();
              tick();
            }}
          />
        )}
      </View>
      {status && (
        <Text accessibilityLiveRegion="polite" style={[styles.status, status.error && styles.error]}>
          {status.message}
        </Text>
      )}
    </ScrollView>
  );
}

interface VerseActionProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  buttonRef?: React.Ref<View>;
}

function VerseAction({ icon, label, onPress, primary, disabled, buttonRef }: VerseActionProps) {
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        primary && styles.primaryAction,
        pressed && (primary ? styles.primaryActionPressed : styles.pressed),
        disabled && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={20} color={primary ? Colors.signalLight : Colors.textSoft} accessible={false} />
      <Text style={[styles.actionLabel, primary && styles.primaryLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: Colors.scrimSoft },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '100%',
    flexShrink: 1,
    backgroundColor: Colors.inkElevated,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
  },
  librarySheet: { height: '74%' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingLeft: Spacing.lg,
    paddingRight: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  headerText: { flex: 1 },
  title: { ...Typography.screenTitle, color: Colors.text },
  translation: { ...Typography.captionStrong, color: Colors.textMuted, marginTop: Spacing.xs },
  iconButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.full,
    backgroundColor: Colors.surfaceSoft,
  },
  pressed: { opacity: 0.72 },
  actionsScroll: { flexGrow: 0, flexShrink: 1 },
  actionsContent: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, gap: Spacing.md },
  verseText: { ...Typography.message, color: Colors.textSoft },
  actions: { gap: Spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderGlass, paddingTop: Spacing.md },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.md,
    minHeight: 48,
  },
  primaryAction: { backgroundColor: Colors.signalMuted },
  primaryActionPressed: { backgroundColor: Colors.signalSoft },
  actionLabel: { ...Typography.bodyStrong, color: Colors.text, flex: 1 },
  primaryLabel: { color: Colors.signalLight },
  status: { ...Typography.caption, color: Colors.success },
  error: { color: Colors.dangerText },
  collection: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 48,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderGlass,
  },
  savedRowText: { flex: 1, gap: Spacing.xs },
  savedReference: { ...Typography.bodyStrong, color: Colors.signalLight },
  savedExcerpt: { ...Typography.body, color: Colors.textSoft },
  empty: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.sm },
  emptyTitle: { ...Typography.bodyStrong, color: Colors.text, textAlign: 'center' },
  emptyText: { ...Typography.body, color: Colors.textMuted, textAlign: 'center', maxWidth: 280 },
});
