import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { Ionicons } from '@expo/vector-icons';
import { ReminderEditor } from '@/components/alarm/ReminderEditor';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import type { AlarmInput, RadioAlarm } from '@/hooks/useAlarmClock';
import { error, tick } from '@/lib/haptics';
import { describeReminderRepeat, formatReminderDay, formatReminderTime, reminderTime } from '@/lib/reminderSchedule';

interface AlarmModalProps {
  visible: boolean;
  alarms: RadioAlarm[];
  onClose: () => void;
  onSave: (input: AlarmInput) => Promise<void>;
  onUpdate: (id: string, input: AlarmInput) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onToggle: (id: string, enabled: boolean) => Promise<void>;
}

type EditorState = { type: 'new' } | { type: 'edit'; alarm: RadioAlarm };

export function AlarmModal({ visible, alarms, onClose, onSave, onUpdate, onRemove, onToggle }: AlarmModalProps) {
  const [editor, setEditor] = useState<EditorState | null>(null);
  const showEditor = editor !== null;

  useEffect(() => {
    if (!visible) setEditor(null);
  }, [visible]);

  function finishEditing() {
    setEditor((current) => current === editor ? null : current);
  }

  function toggleReminder(id: string, enabled: boolean) {
    tick();
    void onToggle(id, enabled).catch(() => {
      error();
      Alert.alert('No pudimos cambiar el recordatorio', 'Inténtalo de nuevo.');
    });
  }

  const now = new Date();

  return (
    <AppBottomSheet
      visible={visible}
      onClose={onClose}
      // The tallest snap point bounds the content, including the fixed footer.
      snapPoints={showEditor ? ['96%'] : ['86%']}
      // The editor scrolls its time wheels separately from the sheet.
      enableContentPanningGesture={!showEditor}
    >
      {editor ? (
        <ReminderEditor
          alarm={editor.type === 'edit' ? editor.alarm : undefined}
          onCancel={finishEditing}
          onDone={finishEditing}
          onSave={(input) => editor.type === 'edit' ? onUpdate(editor.alarm.id, input) : onSave(input)}
          onRemove={onRemove}
        />
      ) : (
        <View style={styles.listView}>
          <View style={styles.listHeader}>
            <Text accessibilityRole="header" style={styles.title}>Recordatorios</Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeButton}
              accessibilityRole="button"
              accessibilityLabel="Cerrar recordatorios"
            >
              <Ionicons name="close" size={24} color={Colors.textSoft} />
            </TouchableOpacity>
          </View>

          <BottomSheetScrollView style={styles.listScroll}>
            {alarms.length === 0 ? (
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="alarm-outline" size={28} color={Colors.signalLight} />
                </View>
                <Text style={styles.emptyTitle}>Aún no tienes recordatorios</Text>
                <Text style={styles.emptyText}>Elige cuándo quieres que te avisemos para escuchar la radio.</Text>
              </View>
            ) : alarms.map((alarm) => {
              const date = alarm.enabled && alarm.days.length === 0 && alarm.date !== undefined && alarm.date > now.getTime()
                ? new Date(alarm.date) : undefined;
              const time = formatReminderTime(date ? reminderTime(date) : alarm);
              const [digits, period] = time.split(' ');
              const repeat = describeReminderRepeat(alarm.days);
              const schedule = date ? `${formatReminderDay(date, now)} · ${repeat}` : repeat;
              const name = alarm.label ? `${alarm.label}, ${time}` : `recordatorio de las ${time}`;

              return (
                <View key={alarm.id} style={styles.alarmRow}>
                  <TouchableOpacity
                    style={styles.alarmMain}
                    accessibilityRole="button"
                    accessibilityLabel={`Editar ${name}. ${schedule}`}
                    onPress={() => { tick(); setEditor({ type: 'edit', alarm }); }}
                  >
                    <View style={styles.timeLine}>
                      <Text style={[styles.alarmTime, !alarm.enabled && styles.inactive]}>{digits}</Text>
                      <Text style={[styles.period, !alarm.enabled && styles.inactive]}>{period}</Text>
                    </View>
                    {alarm.label ? <Text style={styles.alarmName}>{alarm.label}</Text> : null}
                    <Text style={styles.alarmSchedule}>{schedule}</Text>
                  </TouchableOpacity>
                  <Switch
                    style={styles.alarmSwitch}
                    value={alarm.enabled}
                    onValueChange={(enabled) => toggleReminder(alarm.id, enabled)}
                    trackColor={{ false: Colors.border, true: Colors.signal }}
                    thumbColor={Colors.textBright}
                    accessibilityLabel={`${alarm.enabled ? 'Apagar' : 'Encender'} ${name}`}
                  />
                </View>
              );
            })}
          </BottomSheetScrollView>

          <TouchableOpacity
            style={styles.addButton}
            onPress={() => { tick(); setEditor({ type: 'new' }); }}
            accessibilityRole="button"
            accessibilityLabel="Nuevo recordatorio"
          >
            <Ionicons name="add" size={22} color={Colors.textOnSignal} />
            <Text style={styles.addButtonText}>Nuevo recordatorio</Text>
          </TouchableOpacity>
        </View>
      )}
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  listView: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  listHeader: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingBottom: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderGlass,
  },
  title: { ...Typography.screenTitle, color: Colors.text, flex: 1 },
  closeButton: {
    minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: Radii.full, backgroundColor: Colors.surfaceGlass,
  },
  listScroll: {
    flex: 1,
  },
  empty: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.sm, paddingHorizontal: Spacing.md },
  emptyIcon: {
    width: 56, height: 56, borderRadius: Radii.full, alignItems: 'center',
    justifyContent: 'center', backgroundColor: Colors.signalMuted, marginBottom: Spacing.sm,
  },
  emptyTitle: { ...Typography.bodyStrong, color: Colors.text, textAlign: 'center' },
  emptyText: { ...Typography.body, color: Colors.textMuted, textAlign: 'center', maxWidth: 280 },
  alarmRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderGlass,
  },
  alarmMain: { flex: 1, minHeight: 48, paddingVertical: Spacing.md, gap: Spacing.xs },
  timeLine: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: Spacing.sm },
  alarmTime: { ...Typography.monoLarge, color: Colors.textBright, fontSize: 32, lineHeight: 39, letterSpacing: -1 },
  period: { ...Typography.captionStrong, color: Colors.textMuted },
  inactive: { color: Colors.textMuted },
  alarmName: { ...Typography.bodyStrong, color: Colors.text },
  alarmSchedule: { ...Typography.caption, color: Colors.textMuted },
  alarmSwitch: { minWidth: 48, minHeight: 48 },
  addButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm,
    minHeight: 52, padding: Spacing.sm, marginTop: Spacing.md,
    backgroundColor: Colors.signalFill, borderRadius: Radii.lg,
  },
  addButtonText: { ...Typography.bodyStrong, color: Colors.textOnSignal, flexShrink: 1, textAlign: 'center' },
});
