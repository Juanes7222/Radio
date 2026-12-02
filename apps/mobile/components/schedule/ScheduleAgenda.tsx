import { useMemo, useRef } from 'react';
import { FlatList, StyleSheet, Text, useWindowDimensions, View, type RefreshControlProps } from 'react-native';
import type { ReactElement } from 'react';
import type { ScheduleItem } from '@radio/types';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { formatScheduleTitle, normalizeTitle } from '@/lib/formatMedia';
import {
  agendaHighlights, airingKey, airingPeriod, guideDate, guideDayLabel,
  guideDayNumber, guideTime, guideWeekday,
} from '@/lib/scheduleGuide';
import { isScheduledNow } from '@/lib/time';
import { GuideButton, GuideEmpty, GuideIcon, guideStyles } from './GuideUI';

interface AgendaProps {
  days: { date: number; airings: ScheduleItem[] }[];
  airings: ScheduleItem[];
  day: number;
  today: number;
  now: number;
  stale: boolean;
  showEarlier: boolean;
  activeReminders: ReadonlySet<string>;
  onDay: (day: number) => void;
  onEarlier: () => void;
  onAiring: (item: ScheduleItem) => void;
  refreshControl: ReactElement<RefreshControlProps>;
}

type AgendaRow =
  | { kind: 'period'; label: string; key: string }
  | { kind: 'earlier'; count: number; key: string }
  | { kind: 'airing'; item: ScheduleItem; key: string; showReminder: boolean };

function buildRows(airings: ScheduleItem[], day: number, now: number, activeReminders: ReadonlySet<string>): AgendaRow[] {
  const rows: AgendaRow[] = [];
  const markedReminders = new Set<string>();
  let previousPeriod: string | undefined;
  for (const item of airings) {
    const period = airingPeriod(item, day);
    if (period !== previousPeriod) {
      rows.push({ kind: 'period', label: period, key: period });
      previousPeriod = period;
    }
    const reminderKey = normalizeTitle(item.title);
    const showReminder = item.start_timestamp > now && activeReminders.has(reminderKey) && !markedReminders.has(reminderKey);
    if (showReminder) markedReminders.add(reminderKey);
    rows.push({ kind: 'airing', item, key: airingKey(item), showReminder });
  }
  return rows;
}

function WeekStrip({ days, day, today, onDay, gutter }: Pick<AgendaProps, 'days' | 'day' | 'today' | 'onDay'> & { gutter: number }) {
  const { width, fontScale } = useWindowDimensions();
  const available = Math.min(width, 680) - 2 * gutter;
  const maxColumns = Math.max(1, Math.floor(available / Math.max(48, 32 * fontScale)));
  const columns = Math.ceil(days.length / Math.ceil(days.length / maxColumns));
  const cellWidth = Math.floor(available / columns);
  return (
    <View style={styles.week} accessibilityRole="tablist">
      {days.map(({ date }) => {
        const selected = day === date;
        return (
          <GuideButton
            key={date}
            label={guideDayLabel(date, today)}
            role="tab"
            state={{ selected }}
            style={[styles.day, { width: cellWidth }, selected && styles.daySelected]}
            onPress={() => onDay(date)}
          >
            <Text style={[styles.weekday, selected && styles.selectedText]}>
              {date === today ? 'Hoy' : guideWeekday(date)}
            </Text>
            <Text style={[styles.dayNumber, selected && styles.selectedText]}>{guideDayNumber(date).padStart(2, '0')}</Text>
          </GuideButton>
        );
      })}
    </View>
  );
}

function Highlight({ item, label, current, onPress }: {
  item?: ScheduleItem;
  label: string;
  current?: boolean;
  onPress: (item: ScheduleItem) => void;
}) {
  const title = item ? formatScheduleTitle(item.title) || 'Espacio sin nombre' : 'Sin espacio previsto';
  const time = item ? guideTime(item.start_timestamp) : null;
  const content = (
    <>
      {time && <Text style={[guideStyles.time, styles.highlightTime, current && styles.currentText]}>{time}</Text>}
      <View style={guideStyles.grow}>
        <Text style={[guideStyles.caption, current && styles.currentText]}>{label}</Text>
        <Text textBreakStrategy="balanced" style={styles.highlightTitle}>{title}</Text>
      </View>
      {item && <GuideIcon name="chevron-forward" size={16} />}
    </>
  );
  return item
    ? <GuideButton label={[label, title, time].filter(Boolean).join(', ')} onPress={() => onPress(item)} style={styles.highlightRow}>{content}</GuideButton>
    : <View style={styles.highlightRow}>{content}</View>;
}

export function ScheduleAgenda({
  days, airings, day, today, now, stale, showEarlier, activeReminders,
  onDay, onEarlier, onAiring, refreshControl,
}: AgendaProps) {
  const list = useRef<FlatList<AgendaRow>>(null);
  const { fontScale, width } = useWindowDimensions();
  const gutter = width >= 7 * 48 + 2 * Spacing.md ? Spacing.md : Spacing.sm + Spacing.xs;
  const isToday = day === today;
  const selectedItems = days.find(({ date }) => date === day)?.airings;
  const highlights = useMemo(() => agendaHighlights(airings, now, today), [airings, now, today]);
  const current = isToday && !stale && highlights.current.length === 1 ? highlights.current[0] : undefined;
  const next = isToday && !stale ? highlights.next : undefined;
  const canShowHighlights = isToday && !stale && airings.length > 0;
  const rows = useMemo(() => {
    const all = selectedItems ?? [];
    if (!isToday || stale) return buildRows(all, day, now, activeReminders);
    const earlier = all.filter((item) => item.end_timestamp <= now);
    const visible = showEarlier ? all : all.filter((item) => (
      item.end_timestamp > now && item !== current && item !== next
    ));
    const disclosure: AgendaRow[] = earlier.length ? [{ kind: 'earlier', count: earlier.length, key: 'earlier' }] : [];
    return [...disclosure, ...buildRows(visible, day, now, activeReminders)];
  }, [activeReminders, current, day, isToday, next, now, selectedItems, showEarlier, stale]);

  const selectDay = (date: number) => {
    if (date === day) return;
    list.current?.scrollToOffset({ offset: 0, animated: false });
    onDay(date);
  };

  const nextLabel = next && !highlights.nextIsToday ? 'Próximo inicio · ' + guideDate(next.start_timestamp) : 'Próximo inicio';
  return (
    <FlatList
      ref={list}
      data={rows}
      keyExtractor={(row) => row.key}
      contentContainerStyle={[styles.list, { paddingHorizontal: gutter }]}
      refreshControl={refreshControl}
      ListHeaderComponent={
        <View>
          <WeekStrip days={days} day={day} today={today} onDay={selectDay} gutter={gutter} />
          <View style={styles.dateLine}>
            <Text accessibilityRole="header" textBreakStrategy="balanced" style={[guideStyles.heading, guideStyles.grow]}>
              {guideDayLabel(day, today)}
            </Text>
            {!isToday && days.some(({ date }) => date === today) && (
              <GuideButton label="Volver a hoy" onPress={() => selectDay(today)} style={styles.todayButton}>
                <Text style={guideStyles.actionText}>Ir a hoy</Text>
              </GuideButton>
            )}
          </View>
          <Text style={guideStyles.caption}>Hora de tu dispositivo</Text>
          {canShowHighlights && (current || next || highlights.current.length > 1) && (
            <View style={styles.highlights}>
              {highlights.current.length > 1 ? (
                <View style={styles.highlightRow}>
                  <Text style={[guideStyles.caption, styles.currentText, guideStyles.grow]}>
                    {highlights.current.length} espacios previstos ahora
                  </Text>
                </View>
              ) : (
                <Highlight item={current} label="Previsto ahora" current onPress={onAiring} />
              )}
              {next && (
                <View style={styles.highlightDivider}>
                  <Highlight item={next} label={nextLabel} onPress={onAiring} />
                </View>
              )}
            </View>
          )}
          {!selectedItems?.length && (
            <GuideEmpty title="Sin espacios programados" message="La guía disponible no tiene emisiones para este día." />
          )}
        </View>
      }
      renderItem={({ item: row }) => {
        if (row.kind === 'period') {
          return (
            <View style={styles.period}>
              <Text accessibilityRole="header" style={styles.periodLabel}>{row.label}</Text>
              <View style={styles.periodRule} />
            </View>
          );
        }
        if (row.kind === 'earlier') {
          const label = showEarlier ? 'Ocultar horarios anteriores' : 'Ver horarios anteriores (' + row.count + ')';
          return (
            <GuideButton label={label} onPress={onEarlier} state={{ expanded: showEarlier }} style={guideStyles.textAction}>
              <Text style={guideStyles.actionText}>{label}</Text>
              <GuideIcon name={showEarlier ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.signalLight} />
            </GuideButton>
          );
        }
        const { item } = row;
        const displayTitle = formatScheduleTitle(item.title) || 'Espacio sin nombre';
        const status = !isToday || stale ? null : item.end_timestamp <= now
          ? 'Horario anterior' : isScheduledNow(item, now) ? 'Previsto ahora' : null;
        const reminder = activeReminders.has(normalizeTitle(item.title));
        const time = guideTime(item.start_timestamp);
        const continues = item.start_timestamp < day;
        const liveSlot = item.type === 'streamer' ? 'Directo programado' : null;
        return (
          <GuideButton
            label={[displayTitle, time, continues ? 'Inicio el día anterior' : null, status, liveSlot, reminder ? 'Recordatorio guardado' : null].filter(Boolean).join(', ')}
            onPress={() => onAiring(item)}
            style={[guideStyles.row, guideStyles.divider, styles.airingRow]}
          >
            <Text style={[guideStyles.time, styles.timeColumn, { minWidth: 52 * fontScale }]}>{time}</Text>
            <View style={guideStyles.grow}>
              <Text style={[styles.rowTitle, status === 'Horario anterior' && styles.pastTitle]}>{displayTitle}</Text>
              {status === 'Previsto ahora' && <Text style={styles.airingStatus}>{status}</Text>}
              {liveSlot && status !== 'Previsto ahora' && <Text style={guideStyles.caption}>{liveSlot}</Text>}
            </View>
            {row.showReminder && <GuideIcon name="notifications" color={Colors.signalLight} size={16} />}
          </GuideButton>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: Spacing.xl },
  week: {
    flexDirection: 'row', flexWrap: 'wrap', marginTop: Spacing.xs, rowGap: Spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderGlass,
  },
  day: {
    alignItems: 'center', minHeight: 59, paddingVertical: Spacing.xs,
    borderTopWidth: 2, borderTopColor: Colors.background,
  },
  daySelected: { backgroundColor: Colors.signalSoft, borderTopColor: Colors.signalLight },
  weekday: { ...Typography.captionStrong, color: Colors.textMuted, textAlign: 'center' },
  dayNumber: { ...guideStyles.time, fontSize: 16, lineHeight: 21, color: Colors.text, textAlign: 'center' },
  selectedText: { color: Colors.signalLight },
  dateLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.md },
  todayButton: { alignItems: 'flex-end' },
  highlights: { backgroundColor: Colors.inkElevated, marginTop: Spacing.md, marginBottom: Spacing.sm },
  highlightRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 65,
    paddingHorizontal: Spacing.sm + Spacing.xs, paddingVertical: Spacing.sm,
  },
  highlightDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.borderGlass },
  highlightTitle: { ...Typography.bodyStrong, color: Colors.text },
  highlightTime: { fontSize: 20, lineHeight: 27, marginRight: Spacing.xs },
  currentText: { color: Colors.signalLight },
  period: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingTop: Spacing.md, paddingBottom: Spacing.xs },
  periodLabel: { ...Typography.label, color: Colors.textSoft, flexShrink: 1 },
  periodRule: { height: StyleSheet.hairlineWidth, backgroundColor: Colors.borderGlass, flex: 1 },
  airingRow: { paddingVertical: Spacing.sm, columnGap: Spacing.md },
  timeColumn: { textAlign: 'left' },
  rowTitle: { ...Typography.bodyStrong, color: Colors.text },
  airingStatus: { ...Typography.captionStrong, color: Colors.signalLight },
  pastTitle: { color: Colors.textMuted },
});
