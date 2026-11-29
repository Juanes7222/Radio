import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Pressable, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Animated, { FadeOut, LinearTransition, Easing, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { mergeConsecutiveScheduleItems } from '@radio/api';
import type { ScheduleItem, ScheduleCategorySummary } from '@radio/types';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { tick } from '@/lib/haptics';
import { PressScale } from '@/components/ui/PressScale';
import { Spring } from '@/constants/motion';
import { Entrances } from '@/constants/motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  formatScheduleDate, formatScheduleTime, formatScheduleWeekday,
  getBogotaDayStart, getScheduleForDay, isScheduledNow, SECONDS_PER_DAY,
} from '@/lib/time';
import { SCHEDULE_CACHE_TTL_MS, readScheduleCache, refreshScheduleCache } from '@/lib/scheduleCache';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { ShimmerBox } from '@/components/ui/Shimmer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';

import { useScheduleClock } from '@/hooks/useScheduleClock';
import { formatScheduleTitle, normalizeTitle } from '@/lib/formatMedia';
import { useProgramSubscriptions } from '@/hooks/useProgramSubscriptions';
import { requestProgramNotificationAccess } from '@/lib/device';

const CARD_BG = Colors.inkElevated;
const TEXT_MUTED = Colors.textMuted;
const CIAN = Colors.signal;

const NEUTRAL_ACCENT = { dot: Colors.textFaint, glow: 'rgba(248,247,255,0.12)' };

const CATEGORY_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  music: 'musical-notes',
  mic: 'mic',
  radio: 'radio',
  book: 'book',
  flag: 'flag',
  bell: 'notifications',
  heart: 'heart',
  news: 'newspaper',
  sparkles: 'sparkles',
  user: 'person',
  star: 'star',
  message: 'chatbubble',
};

function getAccent(category: ScheduleCategorySummary | null | undefined) {
  if (category) {
    return { dot: category.color, glow: `${category.color}40` };
  }
  return NEUTRAL_ACCENT;
}

function getCategoryIcon(category: ScheduleCategorySummary | null | undefined): keyof typeof Ionicons.glyphMap {
  if (!category) return 'musical-notes';
  return CATEGORY_ICONS[category.icon] ?? 'radio';
}

function CategoryChips({
  categories,
  selectedCategoryId,
  onSelect,
}: {
  categories: ScheduleCategorySummary[];
  selectedCategoryId: string | null;
  onSelect: (id: string | null) => void;
}) {
  return (
    <View style={styles.chipsContainer}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsContent}
        scrollEventThrottle={16}
      >
        <PressScale
          style={[styles.chip, selectedCategoryId === null && styles.chipActive]}
          onPress={() => {
            tick();
            onSelect(null);
          }}
          accessibilityState={{ selected: selectedCategoryId === null }}
          accessibilityLabel="Todas las categorías"
        >
          <Text style={[styles.chipText, selectedCategoryId === null && styles.chipTextActive]}>
            Todas
          </Text>
        </PressScale>
        {categories.map((category) => (
          <PressScale
            key={category.id}
            style={[
              styles.chip,
              selectedCategoryId === category.id && styles.chipActive,
              { borderColor: category.color },
            ]}
            onPress={() => {
              tick();
              onSelect(category.id);
            }}
            accessibilityState={{ selected: selectedCategoryId === category.id }}
            accessibilityLabel={`Filtrar por ${category.name}`}
          >
            <View style={[styles.chipDot, { backgroundColor: category.color }]} />
            <Text style={[styles.chipText, selectedCategoryId === category.id && styles.chipTextActive]}>
              {category.name}
            </Text>
          </PressScale>
        ))}
      </ScrollView>
    </View>
  );
}

interface ScheduleSection {
  category: ScheduleCategorySummary | null;
  items: ScheduleItem[];
}

type ViewMode = 'categories' | 'chronological';

function groupProgramsByCategory(
  programs: ScheduleItem[],
  categories: ScheduleCategorySummary[],
  today: number,
  selectedCategoryId: string | null,
): ScheduleSection[] {
  const groups = new Map<string, ScheduleSection>();
  const end = today + 7 * SECONDS_PER_DAY;
  for (const program of programs) {
    if (program.end_timestamp <= today || program.start_timestamp >= end) continue;
    const category = program.category ?? null;
    if (selectedCategoryId !== null && category?.id !== selectedCategoryId) continue;
    const key = category?.id ?? '__none__';
    const group = groups.get(key);
    if (group) group.items.push(program);
    else groups.set(key, { category, items: [program] });
  }

  const order = new Map(categories.map((category, index) => [category.id, index]));
  return [...groups.values()].sort((a, b) =>
    (order.get(a.category?.id ?? '') ?? categories.length)
    - (order.get(b.category?.id ?? '') ?? categories.length),
  );
}

function ProgramRow({
  program,
  now,
  showWeekday,
  onPress,
  canRemind,
  isSubscribed,
}: {
  program: ScheduleItem;
  now: number;
  showWeekday: boolean;
  onPress: () => void;
  canRemind: boolean;
  isSubscribed: boolean;
}) {
  const accent = getAccent(program.category);
  const displayTitle = formatScheduleTitle(program.title);
  const isNow = isScheduledNow(program, now);
  const timeRange = `${formatScheduleTime(program.start_timestamp)} – ${formatScheduleTime(program.end_timestamp)}`;
  const weekday = showWeekday ? formatScheduleWeekday(program.start_timestamp) : null;

  return (
    <View style={[styles.programRow, isNow && styles.programRowNow]}>
      <Pressable
        onPress={() => { tick(); onPress(); }}
        style={styles.programDetails}
        accessibilityRole="button"
        accessibilityLabel={[displayTitle, weekday, timeRange, isNow ? 'Al aire' : null].filter(Boolean).join(', ')}
      >
        <View style={[styles.rowDot, { backgroundColor: accent.dot }]} />
        <View style={styles.rowInfo}>
          <Text style={styles.rowTime}>{weekday ? `${weekday} · ` : ''}{timeRange}</Text>
          <Text style={styles.rowTitle}>{displayTitle}</Text>
          {isNow && <Text style={styles.onAirLabel}>Al aire</Text>}
        </View>
        {!canRemind && <Ionicons name="chevron-forward" size={16} color={TEXT_MUTED} />}
      </Pressable>
      {canRemind && (
        <Pressable
          onPress={() => { tick(); onPress(); }}
          style={styles.bellButton}
          accessibilityRole="button"
          accessibilityLabel={isSubscribed
            ? `Recordatorio activado para ${displayTitle}`
            : `Configurar recordatorio para ${displayTitle}`}
          accessibilityHint="Abre el detalle para gestionar el recordatorio"
        >
          <Ionicons
            name={isSubscribed ? 'notifications' : 'notifications-outline'}
            size={20}
            color={isSubscribed ? Colors.signalLight : TEXT_MUTED}
          />
        </Pressable>
      )}
    </View>
  );
}

function ScheduleSectionView({
  section,
  collapsed,
  onToggle,
  renderProgram,
}: {
  section: ScheduleSection;
  collapsed: boolean;
  onToggle: () => void;
  renderProgram: (program: ScheduleItem) => React.ReactNode;
}) {
  const accent = getAccent(section.category);
  const reduceMotion = useReducedMotion();

  // The chevron used to snap between two rotations on a plain render style.
  // A spring carries the direction of the change, and Reduce Motion drops it to
  // an instant cut rather than removing the state change itself.
  const chevronRotation = useSharedValue(collapsed ? 0 : 180);
  useEffect(() => {
    const target = collapsed ? 0 : 180;
    chevronRotation.value = reduceMotion ? target : withSpring(target, Spring.snappy);
  }, [chevronRotation, collapsed, reduceMotion]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronRotation.value}deg` }],
  }));

  return (
    <Animated.View layout={LinearTransition.duration(260).easing(Easing.bezier(0.16, 1, 0.3, 1))} style={styles.section}>
      <TouchableOpacity onPress={onToggle} activeOpacity={0.8} style={styles.sectionHeader} accessibilityRole="button" accessibilityState={{ expanded: !collapsed }}>
        <View style={[styles.sectionIcon, { backgroundColor: accent.glow }]}>
          <Ionicons name={getCategoryIcon(section.category)} size={16} color={accent.dot} />
        </View>
        <View style={styles.sectionHeaderInfo}>
          <Text style={styles.sectionTitle}>
            {section.category ? section.category.name : 'Otros programas'}
          </Text>
          <Text style={styles.sectionCount}>
            {section.items.length} horario{section.items.length !== 1 ? 's' : ''}
          </Text>
        </View>
        <Animated.View style={chevronStyle}>
          <Ionicons
            name="chevron-down"
            size={16}
            color={TEXT_MUTED}
          />
        </Animated.View>
      </TouchableOpacity>

      {!collapsed && (
        <Animated.View
          entering={Entrances.enterSheet()}
          exiting={FadeOut.duration(180).easing(Easing.bezier(0.4, 0, 1, 1))}
          style={styles.sectionRows}
        >
          {section.items.map(renderProgram)}
        </Animated.View>
      )}
    </Animated.View>
  );
}

export default function ScheduleScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { programTitle, programStart } = useLocalSearchParams<{ programTitle?: string; programStart?: string }>();
  const { subscribedPrograms, notifiablePrograms, toggleSubscription } = useProgramSubscriptions();
  const now = useScheduleClock();
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [categories, setCategories] = useState<ScheduleCategorySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProgram, setSelectedProgram] = useState<ScheduleItem | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('chronological');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());

  const today = getBogotaDayStart(now);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [showEarlier, setShowEarlier] = useState(false);
  const dayStart = selectedDay !== null && selectedDay >= today ? selectedDay : today;
  const isToday = dayStart === today;
  const [refreshing, setRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const refreshPending = useRef(false);

  const handleRefresh = useCallback(async () => {
    if (refreshPending.current) return;
    refreshPending.current = true;
    setRefreshing(true);
    const snapshot = await refreshScheduleCache();
    if (snapshot) {
      setSchedule(snapshot.schedule);
      setCategories(snapshot.categories);
    }
    setLoadFailed(!snapshot);
    setRefreshing(false);
    refreshPending.current = false;
  }, []);

  useEffect(() => {
    let mounted = true;
    async function load() {
      const cached = await readScheduleCache();
      if (!mounted) return;
      if (cached) {
        setSchedule(cached.schedule);
        setCategories(cached.categories);
        setLoading(false);
        if (Date.now() - cached.timestamp < SCHEDULE_CACHE_TTL_MS && getBogotaDayStart(cached.timestamp / 1000) === today) return;
      }

      const snapshot = await refreshScheduleCache();
      if (!mounted) return;
      if (snapshot) {
        setSchedule(snapshot.schedule);
        setCategories(snapshot.categories);
      }
      setLoadFailed(!snapshot);
      setLoading(false);
    }
    void load();
    return () => { mounted = false; };
  }, [today]);

  const openProgram = useCallback((program: ScheduleItem) => {
    setViewMode('chronological');
    setSelectedDay(getBogotaDayStart(program.start_timestamp));
    setShowEarlier(false);
    setSelectedProgram(program);
  }, []);

  useEffect(() => {
    const key = typeof programTitle === 'string' ? normalizeTitle(programTitle) : '';
    if (!key || loading || schedule.length === 0) return;
    const matching = schedule.filter((item) => normalizeTitle(item.title) === key);
    const found = programStart
      ? matching.find((program) => String(program.start_timestamp) === programStart)
      : matching.find((program) => isScheduledNow(program, now)) ??
        matching.find((program) => program.start_timestamp > now) ??
        matching[0];

    if (found) openProgram(found);
    router.setParams({ programTitle: undefined, programStart: undefined });
  }, [programTitle, programStart, loading, schedule, now, openProgram, router]);

  const availableReminders = new Set(notifiablePrograms.map(normalizeTitle));
  const activeReminders = new Set(subscribedPrograms.map(normalizeTitle));
  const selectedProgramKey = selectedProgram ? normalizeTitle(selectedProgram.title) : '';
  const canSetReminder = availableReminders.has(selectedProgramKey);
  const hasReminder = activeReminders.has(selectedProgramKey);

  const orderedPrograms = React.useMemo(() => {
    const unique = new Map(schedule.map((program) => [`${program.id}-${program.start_timestamp}`, program]));
    return mergeConsecutiveScheduleItems([...unique.values()]);
  }, [schedule]);
  const dayPrograms = getScheduleForDay(orderedPrograms, dayStart);
  const earlierPrograms = isToday ? dayPrograms.filter((program) => program.end_timestamp <= now) : [];
  const upcomingPrograms = isToday ? dayPrograms.filter((program) => program.end_timestamp > now) : dayPrograms;

  const renderProgram = (program: ScheduleItem) => {
    const programKey = normalizeTitle(program.title);
    return (
      <ProgramRow
        key={`${program.id}-${program.start_timestamp}`}
        program={program}
        now={now}
        showWeekday={viewMode === 'categories'}
        onPress={() => setSelectedProgram(program)}
        canRemind={program.start_timestamp > now && availableReminders.has(programKey)}
        isSubscribed={activeReminders.has(programKey)}
      />
    );
  };

  const sections = viewMode === 'categories'
    ? groupProgramsByCategory(orderedPrograms, categories, today, selectedCategoryId)
    : [];

  const toggleCategoryCollapse = useCallback((key: string) => {
    tick();
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const renderContent = () => {
    if (loading) {
      return (
        <View style={{ gap: 12, marginTop: 8 }}>
          {[0,1,2,3].map((i) => (
            <Animated.View
              key={i}
              entering={Entrances.enterList(i * 60)}
            >
              <View style={[styles.programDetails, { opacity: 0.9 - i*0.08 }]}>
                <ShimmerBox style={[styles.rowDot, { backgroundColor: Colors.surfaceElevated }]} borderRadius={5} />
                <View style={{ flex: 1, gap: 6 }}>
                  <ShimmerBox style={{ height: 12, width: `${68 - i * 7}%` }} borderRadius={6} />
                  <ShimmerBox style={{ height: 8, width: 90, opacity: 0.7 }} borderRadius={4} />
                </View>
                <ShimmerBox style={{ width: 64, height: 22, opacity: 0.5 }} borderRadius={8} />
              </View>
            </Animated.View>
          ))}
          <ActivityIndicator size="small" color={CIAN} style={{ marginTop: 12 }} />
        </View>
      );
    }

    const isEmpty = viewMode === 'chronological' ? dayPrograms.length === 0 : sections.length === 0;
    if (isEmpty) {
      return (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>
            {viewMode === 'categories' ? 'Sin horarios en esta categoría' : 'Sin espacios programados'}
          </Text>
        </View>
      );
    }

    if (viewMode === 'chronological') {
      return (
        <View style={styles.sectionRows}>
          {upcomingPrograms.map(renderProgram)}
          {earlierPrograms.length > 0 && (
            <>
              <Pressable
                onPress={() => setShowEarlier((value) => !value)}
                style={styles.textAction}
                accessibilityRole="button"
                accessibilityState={{ expanded: showEarlier }}
              >
                <Text style={styles.textActionLabel}>{showEarlier ? 'Ocultar' : 'Ver'} horarios anteriores</Text>
                <Ionicons name={showEarlier ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.signalLight} />
              </Pressable>
              {showEarlier && earlierPrograms.map(renderProgram)}
            </>
          )}
        </View>
      );
    }

    return (
      <View>
        {sections.map((section) => {
          const sectionKey = section.category?.id ?? '__none__';
          return (
            <ScheduleSectionView
              key={sectionKey}
              section={section}
              collapsed={!expandedCategories.has(sectionKey)}
              onToggle={() => toggleCategoryCollapse(sectionKey)}
              renderProgram={renderProgram}
            />
          );
        })}
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={Colors.accent}
            colors={[Colors.accent]}
          />
        }
      >
        {/* Cabecera */}
        <ScreenHeader
          title="Programación"
          subtitle="Horarios de la emisora en hora de Colombia."
        />

        {loadFailed && (
          <Pressable onPress={() => void handleRefresh()} style={styles.refreshError} accessibilityRole="button">
            <Text style={styles.refreshErrorText}>No pudimos actualizar la programación. Reintentar</Text>
          </Pressable>
        )}
        <View style={styles.dayHeader}>
          <Text style={styles.dayTitle} accessibilityRole="header">
            {viewMode === 'categories' ? 'Próximos siete días' : formatScheduleDate(dayStart)}
          </Text>
          <Pressable
            onPress={() => {
              tick();
              setViewMode(viewMode === 'chronological' ? 'categories' : 'chronological');
            }}
            style={styles.textAction}
            accessibilityRole="button"
          >
            <Text style={styles.textActionLabel}>
              {viewMode === 'chronological' ? 'Ver por categoría' : 'Ver por día'}
            </Text>
          </Pressable>
        </View>

        {viewMode === 'chronological' ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.daysContainer}
          >
            {Array.from({ length: 7 }, (_, index) => {
              const day = today + index * SECONDS_PER_DAY;
              const label = index === 0 ? 'Hoy' : formatScheduleWeekday(day);
              const selected = day === dayStart;
              return (
                <TouchableOpacity
                  key={day}
                  onPress={() => {
                    if (!selected) tick();
                    setSelectedDay(index === 0 ? null : day);
                    setShowEarlier(false);
                  }}
                  activeOpacity={0.8}
                  style={[styles.dayPill, selected && styles.dayPillSelected]}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.dayText, selected && styles.dayTextSelected]}>
                    {index === 0 ? label : label.slice(0, 3)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : categories.length > 0 && (
          <CategoryChips
            categories={categories}
            selectedCategoryId={selectedCategoryId}
            onSelect={(id) => {
              setSelectedCategoryId(id);
              if (id) setExpandedCategories((previous) => new Set(previous).add(id));
            }}
          />
        )}

        {renderContent()}
      </ScrollView>

      {/* Program Detail Sheet */}
      <AppBottomSheet
        visible={!!selectedProgram}
        onClose={() => setSelectedProgram(null)}
        snapPoints={['55%', '85%']}
      >
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle} accessibilityRole="header">
            {selectedProgram && formatScheduleTitle(selectedProgram.title)}
          </Text>
          <Pressable
            onPress={() => setSelectedProgram(null)}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Cerrar detalle del programa"
          >
            <Ionicons name="close" size={22} color={Colors.textMuted} />
          </Pressable>
        </View>
        <BottomSheetScrollView contentContainerStyle={styles.modalBody}>
          {selectedProgram?.category && (
            <>
              <View style={styles.detailRow}>
                <View style={[styles.sectionIcon, { backgroundColor: selectedProgram.category ? `${selectedProgram.category.color}26` : NEUTRAL_ACCENT.glow }]}>
                  <Ionicons
                    name={getCategoryIcon(selectedProgram.category)}
                    size={16}
                    color={selectedProgram.category.color}
                  />
                </View>
                <Text style={styles.categoryName}>
                  {selectedProgram.category.name}
                </Text>
              </View>
              {selectedProgram.category.description && (
                <Text style={styles.categoryDescription}>
                  {selectedProgram.category.description}
                </Text>
              )}
            </>
          )}
          <View style={styles.detailRow}>
            <Ionicons name="time-outline" size={18} color={TEXT_MUTED} />
            <Text style={styles.detailText}>
              {selectedProgram
                ? `${formatScheduleTime(selectedProgram.start_timestamp)} - ${formatScheduleTime(selectedProgram.end_timestamp)}`
                : ''}
            </Text>
          </View>
          {selectedProgram?.slots && selectedProgram.slots > 1 && (
            <View style={styles.detailRow}>
              <Ionicons name="layers-outline" size={18} color={TEXT_MUTED} />
              <Text style={styles.detailText}>
                Programado en {selectedProgram.slots} bloques consecutivos
              </Text>
            </View>
          )}
          <View style={styles.detailRow}>
            <Ionicons
              name={selectedProgram?.type === 'streamer' ? "mic-outline" : "musical-notes-outline"}
              size={18}
              color={TEXT_MUTED}
            />
            <Text style={styles.detailText}>
              {selectedProgram?.type === 'streamer' ? 'Programa en vivo' : 'Programa automático'}
            </Text>
          </View>
          {selectedProgram && canSetReminder && (
            <Pressable
              style={styles.reminderButton}
              onPress={async () => {
                tick();
                if (hasReminder || await requestProgramNotificationAccess()) {
                  toggleSubscription(selectedProgram.title);
                }
              }}
              accessibilityRole="switch"
              accessibilityState={{ checked: hasReminder }}
              accessibilityLabel="Recordatorio del programa"
            >
              <Ionicons name={hasReminder ? 'notifications' : 'notifications-outline'} color={Colors.signalLight} size={20} />
              <Text style={styles.reminderText}>{hasReminder ? 'Recordatorio activado' : 'Recordarme'}</Text>
            </Pressable>
          )}
        </BottomSheetScrollView>
      </AppBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  programRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  programRowNow: { backgroundColor: CARD_BG, borderColor: Colors.signalGlow },
  programDetails: {
    minHeight: 60,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.sm,
    gap: Spacing.sm,
  },
  textAction: {
    alignSelf: 'flex-start',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.xs,
  },
  textActionLabel: { ...Typography.bodyStrong, color: Colors.signalLight, flexShrink: 1 },
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  refreshError: { minHeight: 48, justifyContent: 'center', marginBottom: Spacing.sm },
  refreshErrorText: { ...Typography.captionStrong, color: Colors.signalLight },
  reminderButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.signalMuted,
    paddingHorizontal: Spacing.md,
    borderRadius: 12,
  },
  reminderText: { ...Typography.bodyStrong, color: Colors.text, flex: 1 },
  daysContainer: { gap: Spacing.xs, paddingBottom: Spacing.md },
  dayPill: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radii.md,
    backgroundColor: CARD_BG,
  },
  dayPillSelected: {
    backgroundColor: Colors.accent,
  },
  dayText: {
    ...Typography.bodyStrong,
    color: TEXT_MUTED,
  },
  dayTextSelected: {
    color: Colors.textOnSignal,
  },
  chipsContainer: {
    marginBottom: 20,
  },
  chipsContent: {
    gap: 8,
    paddingHorizontal: 20,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    borderRadius: Radii.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 40,
  },
  chipActive: {
    backgroundColor: Colors.signalMuted,
    borderColor: Colors.signal,
  },
  chipText: {
    ...Typography.body,
    color: Colors.textMuted,
    fontSize: 13,
  },
  chipTextActive: {
    color: Colors.signal,
    fontWeight: '700' as const,
  },
  chipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dayHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: Spacing.sm,
    marginTop: Spacing.md,
  },
  dayTitle: { ...Typography.sectionTitle, color: Colors.textBright, flexShrink: 1 },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    marginBottom: 10,
  },
  sectionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionHeaderInfo: {
    flex: 1,
    minWidth: 0,
  },
  sectionTitle: {
    ...Typography.sectionTitle,
    color: Colors.textBright,
  },
  sectionCount: {
    ...Typography.caption,
    fontSize: 13,
    lineHeight: 15,
    color: TEXT_MUTED,
    marginTop: 1,
  },
  sectionRows: {
    gap: 8,
  },
  rowDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  rowInfo: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    ...Typography.bodyStrong,
    color: Colors.textBright,
  },
  rowTime: {
    ...Typography.caption,
    color: TEXT_MUTED,
    marginTop: 2,
  },
  bellButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.xs,
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
    backgroundColor: CARD_BG,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.surfaceFaint,
  },
  emptyTitle: {
    ...Typography.bodyStrong,
    fontSize: 16,
    lineHeight: 22,
    color: Colors.textBright,
    marginBottom: 8,
    textAlign: 'center',
  },
  onAirLabel: { ...Typography.captionStrong, color: Colors.signalLight },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceFaint,
  },
  modalTitle: {
    ...Typography.bodyStrong,
    fontSize: 18,
    lineHeight: 24,
    color: Colors.textBright,
    flex: 1,
    marginRight: 12,
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -8,
  },
  modalBody: {
    padding: 20,
    gap: 16,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  detailText: {
    ...Typography.body,
    color: Colors.textBright,
    flex: 1,
  },
  categoryName: {
    ...Typography.bodyStrong,
    color: Colors.textBright,
    fontWeight: '700',
    letterSpacing: -0.2,
    flex: 1,
  },
  categoryDescription: {
    ...Typography.body,
    fontSize: 13,
    lineHeight: 19,
    color: TEXT_MUTED,
  },
});
