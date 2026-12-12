import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Keyboard, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BottomSheetScrollView, BottomSheetTextInput, type BottomSheetScrollViewMethods } from '@gorhom/bottom-sheet';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import type { AlarmInput, RadioAlarm } from '@/hooks/useAlarmClock';
import { error, success, tick } from '@/lib/haptics';
import {
  describeReminderRepeat,
  formatReminderDay,
  formatReminderTime,
  matchesReminderRepeat,
  nextReminderDate,
  reminderAfter,
  reminderTime,
  REMINDER_REPEATS,
  REMINDER_WEEKDAYS,
  type ReminderTime,
} from '@/lib/reminderSchedule';
import { TimeWheelPicker } from './TimeWheelPicker';

interface ReminderEditorProps {
  alarm?: RadioAlarm;
  onCancel: () => void;
  onDone: () => void;
  onSave: (input: AlarmInput) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

const QUICK_TIMES = [
  { minutes: 15, label: 'En 15 min' },
  { minutes: 30, label: 'En 30 min' },
  { minutes: 60, label: 'En 1 hora' },
];

function initialDraft(alarm?: RadioAlarm): AlarmInput {
  const now = new Date();
  if (!alarm) {
    const date = reminderAfter(now, 30, 5);
    return { ...reminderTime(date), date: date.getTime(), days: [] };
  }
  const { hour, minute, days, label, date } = alarm;
  if (days.length === 0 && date !== undefined && date > now.getTime()) {
    return { ...reminderTime(new Date(date)), days, label, date };
  }
  return { hour, minute, days, label };
}

export function ReminderEditor({ alarm, onCancel, onDone, onSave, onRemove }: ReminderEditorProps) {
  const [draft, setDraft] = useState(() => initialDraft(alarm));
  const [showDays, setShowDays] = useState(() => !REMINDER_REPEATS.some(
    (option) => matchesReminderRepeat(draft.days, option.days),
  ));
  const [pending, setPending] = useState<'save' | 'remove' | null>(null);
  const [message, setMessage] = useState<string>();
  const [nameFocused, setNameFocused] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const formScroll = useRef<BottomSheetScrollViewMethods>(null);
  const processing = useRef(false);
  const next = nextReminderDate(draft, draft.days, now, draft.date);
  const selectedRepeat = REMINDER_REPEATS.find((option) => matchesReminderRepeat(draft.days, option.days));

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(new Date());
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!nameFocused) return;
    const subscription = Keyboard.addListener('keyboardDidShow', revealName);
    return () => subscription.remove();
  }, [nameFocused]);

  function revealName() {
    formScroll.current?.scrollToEnd({ animated: false });
  }

  function changeTime(time: Partial<ReminderTime>) {
    setDraft((current) => {
      if ((time.hour ?? current.hour) === current.hour && (time.minute ?? current.minute) === current.minute) {
        return current;
      }
      return { ...current, ...time, date: undefined };
    });
  }

  function selectQuickTime(minutes: number) {
    const date = reminderAfter(new Date(), minutes);
    tick();
    setDraft((current) => ({ ...current, ...reminderTime(date), date: date.getTime() }));
  }

  function toggleDay(day: number) {
    tick();
    setDraft((current) => ({
      ...current,
      days: current.days.includes(day)
        ? current.days.filter((value) => value !== day)
        : [...current.days, day],
      date: undefined,
    }));
  }

  async function submit(kind: 'save' | 'remove', action: () => Promise<void>, failureMessage: string) {
    if (processing.current) return;
    processing.current = true;
    Keyboard.dismiss();
    setPending(kind);
    setMessage(undefined);
    try {
      await action();
      success();
      onDone();
    } catch {
      error();
      setMessage(failureMessage);
    } finally {
      processing.current = false;
      setPending(null);
    }
  }

  function save() {
    void submit('save', () => onSave({ ...draft, label: draft.label?.trim() || undefined }),
      'No pudimos guardar el recordatorio. Inténtalo de nuevo.');
  }

  function confirmRemoval(id: string) {
    Alert.alert('¿Eliminar recordatorio?', 'Se quitará de tu lista de recordatorios.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => void submit('remove', () => onRemove(id),
          'No pudimos eliminar el recordatorio. Inténtalo de nuevo.'),
      },
    ]);
  }

  return (
    <View style={styles.editor}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Volver a recordatorios"
          disabled={pending !== null}
          onPress={() => { Keyboard.dismiss(); onCancel(); }}
        >
          <Ionicons name="arrow-back" color={Colors.text} size={22} />
        </TouchableOpacity>
        <Text accessibilityRole="header" style={styles.title}>
          {alarm ? 'Editar recordatorio' : 'Nuevo recordatorio'}
        </Text>
      </View>

      <BottomSheetScrollView
        ref={formScroll}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        onLayout={nameFocused ? revealName : undefined}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        <View style={styles.schedule}>
          <TimeWheelPicker
            hour={draft.hour}
            minute={draft.minute}
            onHourChange={(hour) => changeTime({ hour })}
            onMinuteChange={(minute) => changeTime({ minute })}
          />
          <View style={styles.preview}>
            <Ionicons name="notifications-outline" color={Colors.signalLight} size={18} accessible={false} importantForAccessibility="no" />
            <Text accessibilityLiveRegion="polite" style={styles.previewText}>
              {alarm?.enabled === false ? 'Si lo activas' : 'Próximo aviso'} · {formatReminderDay(next, now)}, {formatReminderTime(reminderTime(next))}
            </Text>
          </View>
          {draft.days.length === 0 && (
            <View style={styles.choiceRow}>
              {QUICK_TIMES.map(({ minutes, label }) => (
                <TouchableOpacity
                  key={minutes}
                  style={[styles.choice, styles.timeChoice]}
                  accessibilityRole="button"
                  onPress={() => selectQuickTime(minutes)}
                >
                  <Text style={styles.choiceText}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.repeatHeading}>
              <Text accessibilityRole="header" style={styles.sectionLabel}>Repetir</Text>
              {!showDays && !selectedRepeat && (
                <Text style={styles.repeatSummary}>{describeReminderRepeat(draft.days)}</Text>
              )}
            </View>
            <TouchableOpacity
              style={styles.disclosure}
              accessibilityRole="button"
              accessibilityLabel="Elegir días"
              accessibilityState={{ expanded: showDays }}
              onPress={() => { tick(); setShowDays((value) => !value); }}
            >
              <Text style={styles.disclosureText}>Elegir días</Text>
              <Ionicons name={showDays ? 'chevron-up' : 'chevron-down'} color={Colors.signalLight} size={16} />
            </TouchableOpacity>
          </View>
          <View style={styles.choiceRow}>
            {REMINDER_REPEATS.map(({ label, days }) => {
              const checked = selectedRepeat?.days === days;
              return (
                <TouchableOpacity
                  key={label}
                  style={[styles.choice, styles.repeatChoice, checked && styles.selected]}
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ checked }}
                  onPress={() => {
                    if (checked) return;
                    tick();
                    setDraft((current) => ({ ...current, days, date: undefined }));
                  }}
                >
                  {checked && <Ionicons name="checkmark" color={Colors.signalLight} size={16} />}
                  <Text style={[styles.choiceText, checked && styles.selectedText]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {showDays && (
            <View style={[styles.choiceRow, styles.dayRow]}>
              {REMINDER_WEEKDAYS.map(({ value, label, short }) => {
                const checked = draft.days.includes(value);
                return (
                  <TouchableOpacity
                    key={value}
                    style={[styles.choice, styles.dayChoice, checked && styles.selected]}
                    accessibilityRole="checkbox"
                    accessibilityLabel={label}
                    accessibilityState={{ checked }}
                    onPress={() => toggleDay(value)}
                  >
                    <Text style={[styles.choiceText, checked && styles.selectedText]}>{short}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.labelSection}>
          <Text style={styles.sectionLabel}>Nombre (opcional)</Text>
          <BottomSheetTextInput
            style={[styles.labelInput, nameFocused && styles.labelInputFocused]}
            value={draft.label ?? ''}
            onChangeText={(label) => setDraft((current) => ({ ...current, label }))}
            placeholder="P. ej., Escuchar la radio"
            placeholderTextColor={Colors.textMuted}
            selectionColor={Colors.signalLight}
            maxLength={40}
            returnKeyType="done"
            accessibilityLabel="Nombre (opcional)"
            onFocus={() => setNameFocused(true)}
            onBlur={() => setNameFocused(false)}
          />
        </View>

        {alarm && (
          <TouchableOpacity
            style={styles.deleteButton}
            accessibilityRole="button"
            accessibilityLabel="Eliminar recordatorio"
            disabled={pending !== null}
            onPress={() => confirmRemoval(alarm.id)}
          >
            <Ionicons name="trash-outline" size={18} color={Colors.dangerText} />
            <Text style={styles.deleteText}>Eliminar recordatorio</Text>
          </TouchableOpacity>
        )}
      </BottomSheetScrollView>

      <View style={styles.footer}>
        {message && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>}
        <TouchableOpacity
          style={[styles.saveButton, pending && styles.pending]}
          onPress={save}
          disabled={pending !== null}
          accessibilityRole="button"
          accessibilityState={{ busy: pending !== null, disabled: pending !== null }}
        >
          <Text style={styles.saveText}>
            {pending === 'save' ? 'Guardando…' : pending === 'remove' ? 'Eliminando…' : 'Guardar recordatorio'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  editor: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingBottom: Spacing.md },
  iconButton: {
    minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: Radii.full, backgroundColor: Colors.surfaceGlass,
  },
  title: { ...Typography.screenTitle, color: Colors.text, flex: 1 },
  scroll: { flex: 1 },
  content: { gap: Spacing.lg, paddingBottom: Spacing.lg },
  schedule: { gap: Spacing.sm },
  preview: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.sm, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs,
  },
  previewText: { ...Typography.captionStrong, color: Colors.textSoft, flexShrink: 1 },
  section: { gap: Spacing.sm },
  sectionHeader: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
    justifyContent: 'space-between', columnGap: Spacing.md,
  },
  sectionLabel: { ...Typography.bodyStrong, color: Colors.text },
  repeatHeading: { flexShrink: 1, gap: Spacing.xs },
  repeatSummary: { ...Typography.caption, color: Colors.textMuted },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, minHeight: 48 },
  disclosureText: { ...Typography.captionStrong, color: Colors.signalLight, flexShrink: 1 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  choice: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs,
    minHeight: 48, minWidth: 48, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs,
    borderRadius: Radii.md, borderWidth: 1, borderColor: Colors.borderStrong, backgroundColor: Colors.surfaceDim,
  },
  timeChoice: { flexGrow: 1 },
  repeatChoice: { flexBasis: '45%', flexGrow: 1 },
  dayRow: { justifyContent: 'center' },
  dayChoice: { flexBasis: '22%' },
  choiceText: { ...Typography.captionStrong, color: Colors.textSoft, textAlign: 'center', flexShrink: 1 },
  selected: { backgroundColor: Colors.signalMuted, borderColor: Colors.signal },
  selectedText: { color: Colors.signalLight, fontWeight: '700' },
  labelSection: { gap: Spacing.sm },
  labelInput: {
    ...Typography.body, color: Colors.text, minHeight: 48, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    borderWidth: 1, borderColor: Colors.borderStrong, borderRadius: Radii.md, backgroundColor: Colors.surfaceDim,
  },
  labelInputFocused: { borderColor: Colors.signalLight },
  deleteButton: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'center', justifyContent: 'center',
    gap: Spacing.sm, minHeight: 48, paddingHorizontal: Spacing.sm,
  },
  deleteText: { ...Typography.bodyStrong, color: Colors.dangerText, flexShrink: 1 },
  footer: { paddingTop: Spacing.md, gap: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderGlass },
  error: { ...Typography.caption, color: Colors.dangerText },
  saveButton: {
    alignItems: 'center', justifyContent: 'center', minHeight: 52, padding: Spacing.sm,
    borderRadius: Radii.lg, backgroundColor: Colors.signalFill,
  },
  pending: { opacity: 0.7 },
  saveText: { ...Typography.bodyStrong, color: Colors.textOnSignal, textAlign: 'center' },
});
