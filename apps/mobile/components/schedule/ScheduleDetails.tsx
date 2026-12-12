import { useMemo, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScheduleCategorySummary, ScheduleItem } from '@radio/types';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { formatScheduleTitle, normalizeTitle } from '@/lib/formatMedia';
import {
  groupSchedulePatterns, guideDate, guideDayLabel, guideDayNumber,
  guideTime, guideTimeRange, guideWeekday, nextAiring, type GuideProgram,
} from '@/lib/scheduleGuide';
import { getLocalDayStart } from '@/lib/time';
import { GuideButton, GuideEmpty, GuideIcon, guideStyles, ProgramMark } from './GuideUI';

const SHEET_MAX_WIDTH = 680;
const PATTERN_PADDING = Spacing.sm + Spacing.xs;

export function ScheduleSheet({ visible, header, nested, onBack, onClose, children }: {
  visible: boolean;
  header: string;
  nested: boolean;
  onBack: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const heading = useRef<Text>(null);
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={onBack}
      onShow={() => { if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus'); }}
    >
      <View style={[styles.overlay, { paddingTop: insets.top + Spacing.md }]} accessibilityViewIsModal>
        <Pressable
          onPress={onClose}
          accessible={false}
          importantForAccessibility="no"
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
          <View style={styles.sheetBar}>
            {nested && (
              <GuideButton label="Volver al detalle anterior" onPress={onBack} style={styles.iconButton}>
                <GuideIcon name="arrow-back" />
              </GuideButton>
            )}
            <Text ref={heading} accessible style={[guideStyles.caption, guideStyles.grow]}>{header}</Text>
            <GuideButton label="Cerrar ventana" onPress={onClose} style={styles.iconButton}>
              <GuideIcon name="close" size={24} />
            </GuideButton>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

interface ReminderControl {
  active: boolean;
  pending: boolean;
  message?: string;
  onPress: () => void;
  onEnableNotifications?: () => void;
}

function ReminderAction({ active, pending, message, onPress, onEnableNotifications }: ReminderControl) {
  const label = pending ? 'Guardando…' : active ? 'Quitar recordatorio' : 'Recordarme';
  return (
    <View style={styles.reminderSection}>
      <GuideButton
        label={label}
        onPress={onPress}
        disabled={pending}
        state={{ busy: pending, disabled: pending }}
        style={[guideStyles.row, styles.reminderAction]}
      >
        <GuideIcon name={active ? 'notifications' : 'notifications-outline'} color={Colors.signalLight} />
        <Text style={guideStyles.actionText}>{label}</Text>
      </GuideButton>
      <Text style={guideStyles.caption}>
        {onEnableNotifications
          ? 'Preferencia guardada. Las notificaciones están desactivadas en este dispositivo.'
          : 'Aviso previsto unos 10 minutos antes de cada emisión del programa.'}
      </Text>
      {onEnableNotifications && (
        <GuideButton label="Habilitar notificaciones" onPress={onEnableNotifications} style={guideStyles.textAction}>
          <Text style={guideStyles.actionText}>Habilitar notificaciones</Text>
        </GuideButton>
      )}
      {message && <Text accessibilityLiveRegion="polite" style={styles.reminderMessage}>{message}</Text>}
    </View>
  );
}

function DetailIdentity({ program }: { program: GuideProgram }) {
  const category = program.category?.name;
  return (
    <View style={styles.identity}>
      <ProgramMark program={program} large />
      <View style={guideStyles.grow}>
        <Text accessibilityRole="header" textBreakStrategy="balanced" style={styles.detailTitle}>{program.title}</Text>
        {category && normalizeTitle(category) !== normalizeTitle(program.title) && <Text style={guideStyles.caption}>{category}</Text>}
      </View>
    </View>
  );
}

export function AiringDetail({ item, program, reminder, onProgram }: {
  item: ScheduleItem;
  program: GuideProgram;
  reminder?: ReminderControl;
  onProgram: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.detailContent}>
      <DetailIdentity program={program} />
      <View style={styles.timeBlock}>
        <Text style={styles.dateLabel}>{guideDate(item.start_timestamp)}</Text>
        <Text style={styles.detailTime}>{guideTimeRange(item)}</Text>
        <Text style={guideStyles.caption}>Hora de tu dispositivo</Text>
        {item.type === 'streamer' && <Text style={guideStyles.copy}>Directo programado</Text>}
      </View>
      {reminder && <ReminderAction {...reminder} />}
      <GuideButton label="Ver todos los horarios del programa" onPress={onProgram} style={guideStyles.textAction}>
        <Text style={guideStyles.actionText}>Ver todos los horarios</Text>
        <GuideIcon name="chevron-forward" color={Colors.signalLight} size={16} />
      </GuideButton>
    </ScrollView>
  );
}

export function ProgramDetail({ program, now, today, stale, changed, reminder, onAiring }: {
  program: GuideProgram;
  now: number;
  today: number;
  stale: boolean;
  changed?: boolean;
  reminder?: ReminderControl;
  onAiring: (item: ScheduleItem) => void;
}) {
  const patterns = useMemo(() => groupSchedulePatterns(program.airings), [program.airings]);
  const next = stale ? undefined : nextAiring(program.airings, now);
  const { width, fontScale } = useWindowDimensions();
  const patternWidth = Math.min(width, SHEET_MAX_WIDTH)
    - 2 * (Spacing.md + PATTERN_PADDING + StyleSheet.hairlineWidth);
  const minDayWidth = 36 * fontScale;
  const dayCapacity = Math.max(1, Math.floor((patternWidth + Spacing.xs) / (minDayWidth + Spacing.xs)));
  const hasRangeColumns = patternWidth >= 250 * fontScale;
  return (
    <ScrollView contentContainerStyle={styles.detailContent}>
      <DetailIdentity program={program} />
      {changed && <Text style={guideStyles.copy}>La emisión del recordatorio ya no aparece en esta guía.</Text>}
      {next ? (
        <GuideButton label={'Próxima emisión, ' + guideDate(next.start_timestamp) + ', ' + guideTime(next.start_timestamp)} onPress={() => onAiring(next)} style={[guideStyles.row, styles.nextBlock]}>
          <Text style={[guideStyles.time, styles.nextTime]}>{guideTime(next.start_timestamp)}</Text>
          <View style={guideStyles.grow}>
            <Text style={guideStyles.caption}>Próxima emisión</Text>
            <Text style={guideStyles.title}>{guideDayLabel(getLocalDayStart(next.start_timestamp), today)}</Text>
          </View>
          <GuideIcon name="chevron-forward" size={16} />
        </GuideButton>
      ) : (
        <Text style={guideStyles.copy}>
          {stale ? 'Actualiza la guía para consultar la próxima emisión.' : 'No hay próximas emisiones en la guía disponible.'}
        </Text>
      )}
      {reminder && <ReminderAction {...reminder} />}
      <View style={styles.patterns}>
        <View style={styles.patternHeading}>
          <Text accessibilityRole="header" style={guideStyles.heading}>Horarios de la guía</Text>
          <Text style={guideStyles.caption}>Hora de tu dispositivo</Text>
        </View>
        {patterns.map((pattern) => {
          const rowCount = Math.ceil(pattern.dates.length / dayCapacity);
          const columns = Math.ceil(pattern.dates.length / rowCount);
          const gaps = (columns - 1) * Spacing.xs;
          const dayWidth = Math.floor(Math.min(48 * fontScale, (patternWidth - gaps) / columns));

          return (
            <View key={pattern.key} style={styles.pattern}>
              <View
                accessible
                accessibilityRole="text"
                accessibilityLabel={pattern.dates.map((day) => guideDayLabel(day, today)).join(', ')}
                style={[styles.dayTiles, { maxWidth: columns * dayWidth + gaps }]}
              >
                {pattern.dates.map((day) => {
                  const isToday = day === today;
                  return (
                    <View
                      key={day}
                      style={[styles.dayTile, { width: dayWidth }, isToday && styles.todayTile]}
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                    >
                      <Text style={[guideStyles.caption, styles.weekday, isToday && styles.todayText]}>
                        {isToday ? 'Hoy' : guideWeekday(day)}
                      </Text>
                      <Text style={[guideStyles.time, styles.dayNumber, isToday && styles.todayText]}>
                        {guideDayNumber(day)}
                      </Text>
                    </View>
                  );
                })}
              </View>
              <View style={styles.ranges}>
                {pattern.airings.map((item) => (
                  <Text
                    key={item.id + '-' + item.start_timestamp}
                    style={[guideStyles.time, styles.range, hasRangeColumns && styles.rangeColumn]}
                  >
                    {guideTimeRange(item, 'relative')}
                  </Text>
                ))}
              </View>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

export function CategoryPicker({ categories, selected, onSelect }: {
  categories: ScheduleCategorySummary[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.detailContent}>
      <Text accessibilityRole="header" style={guideStyles.heading}>Categorías</Text>
      {[null, ...categories].map((category) => {
        const id = category?.id ?? null;
        const label = category?.name ?? 'Todas las categorías';
        const active = id === selected;
        return (
          <GuideButton key={id ?? 'all'} label={label} state={{ selected: active }} onPress={() => onSelect(id)} style={[guideStyles.row, guideStyles.divider]}>
            <Text style={[guideStyles.title, guideStyles.grow]}>{label}</Text>
            {active && <GuideIcon name="checkmark" color={Colors.signalLight} />}
          </GuideButton>
        );
      })}
    </ScrollView>
  );
}

export function ReminderList({ titles, loading, now, stale, programs, onOpen }: {
  titles: string[];
  loading: boolean;
  now: number;
  stale: boolean;
  programs: GuideProgram[];
  onOpen: (title: string, program?: GuideProgram) => void;
}) {
  if (loading || titles.length === 0) {
    return (
      <View style={styles.detailContent}>
        <GuideEmpty
          title={loading ? 'Cargando recordatorios…' : 'Aún no tienes recordatorios'}
          message={loading ? 'Estamos consultando tus preferencias.' : 'Abre un programa o una de sus emisiones y elige Recordarme.'}
        />
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={styles.detailContent}>
      <Text accessibilityRole="header" style={guideStyles.heading}>Tus recordatorios</Text>
      {titles.map((title) => {
        const matches = programs.filter((program) => normalizeTitle(program.sourceTitle) === normalizeTitle(title));
        const program = matches.length === 1 ? matches[0] : undefined;
        const next = program && !stale ? nextAiring(program.airings, now) : undefined;
        const detail = next ? guideDate(next.start_timestamp) + ' · ' + guideTime(next.start_timestamp) : 'Sin próxima emisión en la guía';
        const display = program?.title ?? formatScheduleTitle(title);
        return (
          <GuideButton key={title} label={display + ', ' + detail} onPress={() => onOpen(title, program)} style={[guideStyles.row, guideStyles.divider, styles.reminderRow]}>
            <View style={guideStyles.grow}>
              <Text style={guideStyles.title}>{display}</Text>
              <Text style={guideStyles.caption}>{detail}</Text>
            </View>
            <GuideIcon name="chevron-forward" size={16} />
          </GuideButton>
        );
      })}
    </ScrollView>
  );
}

export function UnlistedReminder({ title, reminder }: { title: string; reminder?: ReminderControl }) {
  return (
    <ScrollView contentContainerStyle={styles.detailContent}>
      <Text accessibilityRole="header" style={guideStyles.heading}>{formatScheduleTitle(title)}</Text>
      <Text style={guideStyles.copy}>Sin próxima emisión identificada en esta guía.</Text>
      {reminder && <ReminderAction {...reminder} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: Colors.scrimSoft },
  sheet: {
    width: '100%', maxWidth: SHEET_MAX_WIDTH, maxHeight: '88%', borderTopLeftRadius: Radii.xl, borderTopRightRadius: Radii.xl,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border, backgroundColor: Colors.inkElevated,
  },
  sheetBar: { flexDirection: 'row', alignItems: 'center', paddingLeft: Spacing.md, paddingRight: Spacing.sm },
  iconButton: { alignItems: 'center' },
  detailContent: { gap: Spacing.md, paddingHorizontal: Spacing.md, paddingBottom: Spacing.lg },
  identity: { flexDirection: 'row', alignItems: 'center', columnGap: Spacing.md },
  detailTitle: { ...guideStyles.display, fontSize: 25, lineHeight: 30, letterSpacing: -0.45 },
  dateLabel: { ...Typography.captionStrong, color: Colors.textSoft },
  detailTime: { ...Typography.bodyStrong, color: Colors.text, fontVariant: ['tabular-nums'] },
  timeBlock: { paddingVertical: Spacing.md, gap: Spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.borderGlass },
  nextBlock: { backgroundColor: Colors.inkSoft, padding: Spacing.sm + Spacing.xs, columnGap: Spacing.md },
  nextTime: { fontSize: 17, lineHeight: 22, color: Colors.signalLight },
  reminderSection: { gap: Spacing.xs },
  reminderAction: { alignSelf: 'flex-start', paddingHorizontal: Spacing.sm, backgroundColor: Colors.signalMuted, borderRadius: Radii.sm },
  reminderMessage: { ...Typography.captionStrong, color: Colors.warning },
  reminderRow: { paddingVertical: Spacing.sm },
  patterns: { gap: Spacing.sm },
  patternHeading: { gap: Spacing.xs, marginBottom: Spacing.xs },
  pattern: {
    padding: PATTERN_PADDING, gap: Spacing.sm, borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderGlass, backgroundColor: Colors.surfaceDim,
  },
  dayTiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  dayTile: {
    alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.xs,
    borderRadius: Radii.xs, backgroundColor: Colors.surfaceGlass,
  },
  weekday: { textAlign: 'center' },
  dayNumber: { fontSize: 17, lineHeight: 22, color: Colors.text, textAlign: 'center' },
  todayTile: { backgroundColor: Colors.signalMuted },
  todayText: { color: Colors.signalLight },
  ranges: {
    flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.xs, paddingTop: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.borderGlass,
  },
  range: { width: '100%', paddingRight: Spacing.sm, color: Colors.text, fontSize: 16, lineHeight: 22 },
  rangeColumn: { width: '50%' },
});
