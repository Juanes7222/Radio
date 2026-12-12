import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { getPermissionsAsync } from 'expo-notifications';
import type { ScheduleItem } from '@radio/types';
import { ShimmerBox } from '@/components/ui/Shimmer';
import { GuideButton, GuideEmpty, GuideIcon, guideStyles } from '@/components/schedule/GuideUI';
import { ServiceNotice } from '@/components/ServiceNotice';
import { ScheduleAgenda } from '@/components/schedule/ScheduleAgenda';
import { ScheduleCatalog } from '@/components/schedule/ScheduleCatalog';
import {
  AiringDetail, CategoryPicker, ProgramDetail, ReminderList, ScheduleSheet, UnlistedReminder,
} from '@/components/schedule/ScheduleDetails';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { useProgramSubscriptions } from '@/hooks/useProgramSubscriptions';
import { useScheduleClock } from '@/hooks/useScheduleClock';
import { useScheduleSnapshot } from '@/hooks/useScheduleSnapshot';
import { useStoredPreferences } from '@/hooks/useStoredPreferences';
import { requestProgramNotificationAccess } from '@/lib/device';
import { normalizeTitle } from '@/lib/formatMedia';
import { airingKey, buildScheduleGuide, guideDate, guideTime, nextAiring, programKey } from '@/lib/scheduleGuide';
import { DEFAULT_SCHEDULE_PREFERENCES, decodeSchedulePreferences } from '@/lib/schedulePreferences';
import { getLocalDayStart, isScheduledNow } from '@/lib/time';

const VIEWS = [
  { id: 'agenda', label: 'Agenda' },
  { id: 'programs', label: 'Programas' },
] as const;

type Detail =
  | { kind: 'airing'; key: string; program: string }
  | { kind: 'program'; key: string; changed?: boolean }
  | { kind: 'reminder'; key: string }
  | { kind: 'filters' | 'reminders' | 'unavailable'; key?: never };

const sheetLabels: Record<Detail['kind'], string> = {
  airing: 'Emisión prevista',
  program: 'Programa',
  reminder: 'Recordatorio',
  reminders: 'Recordatorios',
  filters: 'Filtrar programas',
  unavailable: 'Programación',
};

export default function ScheduleScreen() {
  const { top } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const router = useRouter();
  const { programTitle, programStart, programSlot } = useLocalSearchParams<{
    programTitle?: string;
    programStart?: string;
    programSlot?: string;
  }>();
  const now = useScheduleClock();
  const today = getLocalDayStart(now);
  const { snapshot, loading, refreshing, failed, stale, refresh } = useScheduleSnapshot(now, today);
  const { subscribedPrograms, notifiablePrograms, isLoading: loadingReminders, toggleSubscription } = useProgramSubscriptions();
  const { preferences, update: updateSchedulePreferences } = useStoredPreferences(
    'schedule-view-preferences', DEFAULT_SCHEDULE_PREFERENCES, decodeSchedulePreferences,
  );
  const [showLinkedAgenda, setShowLinkedAgenda] = useState(false);
  const mode = showLinkedAgenda ? 'agenda' : preferences.mode;
  const setCategoryId = (categoryId: string | null) => {
    updateSchedulePreferences((saved) => saved.categoryId === categoryId ? saved : { ...saved, categoryId });
  };
  const [selectedDate, setSelectedDate] = useState<number | null>(null);
  const [showEarlier, setShowEarlier] = useState(false);
  const [query, setQuery] = useState('');
  const [details, setDetails] = useState<Detail[]>([]);
  const [reminderPending, setReminderPending] = useState(false);
  const [notificationsAllowed, setNotificationsAllowed] = useState<boolean | null>(null);
  const [reminderFeedback, setReminderFeedback] = useState<{ title: string; message: string } | null>(null);
  const reminderLock = useRef(false);
  const consumedLink = useRef<string | null>(null);
  const detail = details.at(-1);
  const observesNotificationPermission = !!detail && (detail.kind === 'reminder' || detail.kind === 'airing' || detail.kind === 'program');

  useEffect(() => {
    if (!observesNotificationPermission) return;
    let active = true;
    const check = () => {
      void getPermissionsAsync().then(({ granted }) => {
        if (active) setNotificationsAllowed(granted);
      }).catch(() => {
        if (active) setNotificationsAllowed(null);
      });
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => { active = false; subscription.remove(); };
  }, [observesNotificationPermission]);

  const guide = useMemo(() => snapshot
    ? buildScheduleGuide(snapshot.schedule, getLocalDayStart(snapshot.timestamp / 1000))
    : null, [snapshot]);
  const categories = useMemo(() => {
    const represented = new Map(guide?.programs.flatMap((program) => program.category
      ? [[program.category.id, program.category] as const] : []));
    const ordered = snapshot?.categories.flatMap(({ id }) => {
      const category = represented.get(id);
      if (!category) return [];
      represented.delete(id);
      return [category];
    }) ?? [];
    return [...ordered, ...represented.values()];
  }, [guide, snapshot?.categories]);
  const category = categories.find(({ id }) => id === preferences.categoryId) ?? null;
  const activeReminders = useMemo(() => new Set(subscribedPrograms.map(normalizeTitle)), [subscribedPrograms]);
  const availableReminders = useMemo(() => new Set(notifiablePrograms.map(normalizeTitle)), [notifiablePrograms]);
  const day = guide?.days.find(({ date }) => date === selectedDate)?.date
    ?? guide?.days.find(({ date }) => date === today)?.date
    ?? guide?.days.at(-1)?.date
    ?? today;

  const openAiring = useCallback((item: ScheduleItem) => {
    const key = airingKey(item);
    setDetails((history) => {
      const index = history.findIndex((entry) => entry.kind === 'airing' && entry.key === key);
      return index >= 0 ? history.slice(0, index + 1) : [...history, { kind: 'airing', key, program: programKey(item) }];
    });
  }, []);

  const openProgram = (key: string) => {
    setDetails((history) => {
      const index = history.findIndex((entry) => entry.kind === 'program' && entry.key === key);
      return index >= 0 ? history.slice(0, index + 1) : [...history, { kind: 'program', key }];
    });
  };

  useEffect(() => {
    if (!programTitle) {
      consumedLink.current = null;
      return;
    }
    if (loading || refreshing) return;
    const signature = JSON.stringify([programTitle, programStart, programSlot]);
    if (consumedLink.current === signature) return;
    consumedLink.current = signature;
    const key = normalizeTitle(programTitle);
    const matches = guide?.programs.filter((program) => normalizeTitle(program.sourceTitle) === key) ?? [];
    const airings = guide?.airings.filter((item) => normalizeTitle(item.title) === key) ?? [];
    const found = programStart
      ? airings.find((item) => String(item.start_timestamp) === programStart && (!programSlot || String(item.id) === programSlot))
      : airings.find((item) => isScheduledNow(item, now)) ?? nextAiring(airings, now) ?? airings[0];
    if (found) {
      setShowLinkedAgenda(true);
      setSelectedDate(getLocalDayStart(found.start_timestamp));
      setShowEarlier(false);
      setDetails([{ kind: 'airing', key: airingKey(found), program: programKey(found) }]);
    } else if (matches.length === 1) {
      setDetails([{ kind: 'program', key: matches[0].key, changed: !!programStart }]);
    } else {
      setDetails([{ kind: 'unavailable' }]);
    }
    router.setParams({ programTitle: undefined, programStart: undefined, programSlot: undefined });
  }, [guide, loading, now, programSlot, programStart, programTitle, refreshing, router]);

  const changeReminder = async (title: string, active: boolean) => {
    if (reminderLock.current) return;
    reminderLock.current = true;
    setReminderPending(true);
    setReminderFeedback(null);
    const key = normalizeTitle(title);
    try {
      if (!active) {
        const granted = await requestProgramNotificationAccess();
        setNotificationsAllowed(granted);
        if (!granted) {
          setReminderFeedback({ title: key, message: 'Activa las notificaciones para guardar el recordatorio.' });
          return;
        }
      }
      await toggleSubscription(title);
    } catch {
      setReminderFeedback({ title: key, message: 'No pudimos guardar el cambio. Inténtalo de nuevo.' });
    } finally {
      reminderLock.current = false;
      setReminderPending(false);
    }
  };

  const reminderFor = (title: string) => {
    const key = normalizeTitle(title);
    const active = activeReminders.has(key);
    if (loadingReminders || (!active && !availableReminders.has(key))) return undefined;
    return {
      active,
      pending: reminderPending,
      message: reminderFeedback?.title === key ? reminderFeedback.message : undefined,
      onPress: () => void changeReminder(title, active),
      onEnableNotifications: active && notificationsAllowed === false
        ? () => { void requestProgramNotificationAccess().then(setNotificationsAllowed); }
        : undefined,
    };
  };

  const close = () => {
    setDetails([]);
    setReminderFeedback(null);
  };
  const back = () => {
    setDetails((history) => history.slice(0, -1));
    setReminderFeedback(null);
  };
  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.signal} colors={[Colors.signal]} />
  );

  let detailContent: React.ReactNode;
  if (detail?.kind === 'airing') {
    const item = guide?.byAiring.get(detail.key);
    const program = guide?.byProgram.get(item ? programKey(item) : detail.program);
    detailContent = item && program ? (
      <AiringDetail key={detail.key} item={item} program={program} reminder={reminderFor(program.sourceTitle)} onProgram={() => openProgram(program.key)} />
    ) : (
      <View style={styles.messageContent}>
        <GuideEmpty
          title="Este horario cambió"
          message="La emisión ya no aparece en la guía disponible."
          action={program ? 'Ver horarios del programa' : undefined}
          onAction={program ? () => openProgram(program.key) : undefined}
        />
      </View>
    );
  } else if (detail?.kind === 'program') {
    const program = guide?.byProgram.get(detail.key);
    detailContent = program ? (
      <ProgramDetail key={detail.key} program={program} now={now} today={today} stale={stale} changed={detail.changed} reminder={reminderFor(program.sourceTitle)} onAiring={openAiring} />
    ) : (
      <View style={styles.messageContent}>
        <GuideEmpty title="Programa fuera de la guía" message="La guía disponible no incluye horarios para este programa." />
      </View>
    );
  } else if (detail?.kind === 'filters') {
    detailContent = <CategoryPicker categories={categories} selected={category?.id ?? null} onSelect={(id) => { setCategoryId(id); close(); }} />;
  } else if (detail?.kind === 'reminders') {
    detailContent = (
      <ReminderList
        titles={subscribedPrograms}
        loading={loadingReminders}
        programs={guide?.programs ?? []}
        now={now}
        stale={stale}
        onOpen={(title, program) => program ? openProgram(program.key) : setDetails([...details, { kind: 'reminder', key: title }])}
      />
    );
  } else if (detail?.kind === 'reminder') {
    detailContent = <UnlistedReminder title={detail.key} reminder={reminderFor(detail.key)} />;
  } else if (detail) {
    detailContent = (
      <View style={styles.messageContent}>
        <GuideEmpty title="Horario no disponible" message="No encontramos esa emisión en la guía disponible." />
      </View>
    );
  }

  const status = failed || stale;
  const saved = snapshot && 'Guía guardada el ' + guideDate(snapshot.timestamp / 1000) + ' a las ' + guideTime(snapshot.timestamp / 1000) + ' (hora de tu dispositivo).';
  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <View style={styles.frame}>
        <View style={styles.top}>
          <Text
            accessibilityRole="header"
            textBreakStrategy="balanced"
            style={[guideStyles.display, guideStyles.grow, fontScale >= 1.5 && styles.largeTextHeading]}
          >
            Programación
          </Text>
          <GuideButton
            label={'Ver recordatorios' + (activeReminders.size ? ', ' + activeReminders.size + ' guardados' : '')}
            onPress={() => { Keyboard.dismiss(); setDetails([{ kind: 'reminders' }]); }}
            style={styles.remindersButton}
          >
            <GuideIcon name={activeReminders.size ? 'notifications' : 'notifications-outline'} color={Colors.textSoft} size={23} />
            {activeReminders.size > 0 && <View style={styles.reminderDot} />}
          </GuideButton>
        </View>
        <View style={styles.tabs} accessibilityRole="tablist">
          {VIEWS.map(({ id, label }) => {
            const selected = mode === id;
            return (
              <GuideButton
                key={id}
                label={label}
                role="tab"
                state={{ selected }}
                onPress={() => {
                  Keyboard.dismiss();
                  setShowLinkedAgenda(false);
                  updateSchedulePreferences((saved) => saved.mode === id ? saved : { ...saved, mode: id });
                }}
                style={[styles.tab, selected && styles.tabActive]}
              >
                <Text style={[styles.tabText, selected && styles.tabTextActive]}>{label}</Text>
              </GuideButton>
            );
          })}
        </View>
        {guide && status && (
          <View style={styles.status}>
            <Text accessibilityLiveRegion="polite" style={[guideStyles.caption, guideStyles.grow]}>
              {failed ? 'No pudimos actualizar. ' : ''}{saved}
            </Text>
            <GuideButton label="Actualizar la programación" disabled={refreshing} state={{ busy: refreshing, disabled: refreshing }} onPress={() => void refresh()} style={styles.remindersButton}>
              {refreshing ? <ActivityIndicator color={Colors.signalLight} /> : <GuideIcon name="refresh" color={Colors.signalLight} />}
            </GuideButton>
          </View>
        )}
        {guide ? (
          <View style={styles.view}>
            <View
              style={[StyleSheet.absoluteFill, mode !== 'agenda' && styles.hidden]}
              pointerEvents={mode === 'agenda' ? 'auto' : 'none'}
              accessibilityElementsHidden={mode !== 'agenda'}
              importantForAccessibility={mode === 'agenda' ? 'auto' : 'no-hide-descendants'}
            >
              <ScheduleAgenda
                days={guide.days} airings={guide.airings} day={day} today={today} now={now}
                stale={status} showEarlier={selectedDate === day && showEarlier}
                activeReminders={activeReminders} onAiring={openAiring} refreshControl={refreshControl}
                onDay={(date) => { setSelectedDate(date); setShowEarlier(false); }}
                onEarlier={() => { setSelectedDate(day); setShowEarlier((value) => !value); }}
              />
            </View>
            <View
              style={[StyleSheet.absoluteFill, mode !== 'programs' && styles.hidden]}
              pointerEvents={mode === 'programs' ? 'auto' : 'none'}
              accessibilityElementsHidden={mode !== 'programs'}
              importantForAccessibility={mode === 'programs' ? 'auto' : 'no-hide-descendants'}
            >
              <ScheduleCatalog
                programs={guide.programs} query={query} category={category} activeReminders={activeReminders}
                onQuery={setQuery} onProgram={(program) => openProgram(program.key)} refreshControl={refreshControl}
                onFilter={categories.length > 0 ? () => setDetails([{ kind: 'filters' }]) : undefined}
                onReset={() => { setCategoryId(null); setQuery(''); }}
              />
            </View>
          </View>
        ) : loading || refreshing ? (
          <View accessibilityLabel="Cargando programación" accessibilityState={{ busy: true }} accessible style={styles.messageContent}>
            <ShimmerBox style={styles.skeletonSummary} borderRadius={Radii.md} />
            {(['58%', '53%', '48%', '43%'] as const).map((width) => (
              <View key={width} style={[guideStyles.row, styles.skeletonRow]}>
                <ShimmerBox style={styles.skeletonTime} borderRadius={Radii.xs} />
                <ShimmerBox style={[styles.skeletonTitle, { width }]} borderRadius={Radii.xs} />
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.messageContent}>
            <ServiceNotice state="unavailable" message="No pudimos cargar la programación."
              action={{ label: 'Volver a intentar', run: () => void refresh() }}
            />
          </View>
        )}
      </View>
      <ScheduleSheet
        visible={!!detail}
        header={detail ? sheetLabels[detail.kind] + (status && (detail.kind === 'airing' || detail.kind === 'program') ? ' · Guía guardada' : '') : ''}
        nested={details.length > 1}
        onBack={back}
        onClose={close}
      >
        {detailContent}
      </ScheduleSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  frame: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  top: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingHorizontal: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing.xs,
  },
  largeTextHeading: { fontSize: 28, lineHeight: 34 },
  remindersButton: { alignItems: 'center' },
  reminderDot: { position: 'absolute', width: 7, height: 7, borderRadius: Radii.full, backgroundColor: Colors.signalLight, top: 11, right: 10 },
  tabs: {
    flexDirection: 'row', columnGap: Spacing.lg, marginHorizontal: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderGlass,
  },
  tab: { flexShrink: 1, paddingVertical: Spacing.sm, borderBottomWidth: 2, borderBottomColor: Colors.background },
  tabActive: { borderBottomColor: Colors.signalLight },
  tabText: { ...Typography.bodyStrong, color: Colors.textMuted },
  tabTextActive: { color: Colors.text },
  status: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.inkElevated, marginHorizontal: Spacing.md, paddingLeft: Spacing.sm },
  view: { flex: 1 },
  hidden: { opacity: 0 },
  messageContent: { paddingHorizontal: Spacing.md },
  skeletonSummary: { height: 100, marginVertical: Spacing.md },
  skeletonRow: { minHeight: 52 },
  skeletonTime: { width: 44, height: 16 },
  skeletonTitle: { height: 16 },
});
