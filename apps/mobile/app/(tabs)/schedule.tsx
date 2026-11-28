import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Pressable, RefreshControl, useWindowDimensions } from 'react-native';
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
import { formatScheduleTime, getBogotaDayOfWeek, getScheduleHighlights, isScheduledNow } from '@/lib/time';
import { SCHEDULE_CACHE_TTL_MS, readScheduleCache, refreshScheduleCache } from '@/lib/scheduleCache';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { ShimmerBox } from '@/components/ui/Shimmer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';

import { useScheduleClock } from '@/hooks/useScheduleClock';
import { ProgramHighlights } from '@/components/player/ProgramHighlights';
import { normalizeTitle } from '@/lib/formatMedia';
import { useProgramSubscriptions } from '@/hooks/useProgramSubscriptions';
import { requestProgramNotificationAccess } from '@/lib/device';

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const DAYS_FULL = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Map JS/Bogota day (0=Sun..6=Sat) to strip position (0=Mon..6=Sun). */
function dayToPosition(day: number): number {
  return (day + 6) % 7;
}

/** Map strip position (0=Mon..6=Sun) back to JS/Bogota day (0=Sun..6=Sat). */
function positionToDay(position: number): number {
  return (position + 1) % 7;
}

const CARD_BG = Colors.inkElevated;
const TEXT_MUTED = Colors.textMuted;
const CIAN = Colors.signal;
const CIAN_MUTED = Colors.signalMuted;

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

/**
 * Tarjeta destacada del programa que está al aire ahora. Fondo índigo elevado,
 * insignia en vivo y rango horario. Es el único lugar de esta pantalla donde se
 * usa la luz violeta con fuerza.
 */
/**
 * Fila de chips desplazables para filtrar por categoría. Cada chip lleva el
 * punto de color de su categoría; tocar uno filtra inmediatamente, sin abrir
 * una hoja intermedia.
 */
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

function OnAirCard({ program, onPress }: { program: ScheduleItem; onPress: () => void }) {
  const startTime = formatScheduleTime(program.start_timestamp);
  const endTime = formatScheduleTime(program.end_timestamp);
  const accent = getAccent(program.category);

  return (
    <PressScale
      onPress={() => onPress()}
      style={styles.onAirCard}
      accessibilityLabel={`${program.title}, ${startTime} a ${endTime}, al aire ahora`}
    >
      <View style={styles.onAirHeader}>
        <View style={[styles.onAirDot, { backgroundColor: accent.dot }]} />
        <Text style={styles.onAirLabel}>Al aire ahora</Text>
      </View>
      <Text style={styles.onAirTitle}>{program.title}</Text>
      <View style={styles.onAirTime}>
        <Text style={styles.onAirTimeText}>{startTime} – {endTime}</Text>
      </View>
      <View style={styles.onAirRow}>
        <View style={[styles.onAirCategoryDot, { backgroundColor: accent.dot }]} />
        <Text style={styles.onAirCategory}>
          {program.category?.name ?? 'Otros programas'}
        </Text>
      </View>
    </PressScale>
  );
}

interface ScheduleSection {
  category: ScheduleCategorySummary | null;
  items: ScheduleItem[];
}

type ViewMode = 'categories' | 'chronological';

/* ------------------------------------------------------------------ */
/* Toggle entre vistas                                                 */
/* ------------------------------------------------------------------ */

function ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
  const handleChange = (next: ViewMode) => {
    if (next !== mode) tick();
    onChange(next);
  };
  return (
    <View style={styles.viewToggle}>
      <TouchableOpacity
        onPress={() => handleChange('categories')}
        activeOpacity={0.8}
        style={[styles.viewToggleSegment, mode === 'categories' && styles.viewToggleSegmentActive]}
        accessibilityRole="button"
        accessibilityLabel="Ver por categoría"
        accessibilityState={{ selected: mode === 'categories' }}
      >
        <Ionicons
          name="grid-outline"
          size={15}
          color={mode === 'categories' ? Colors.textOnSignal : TEXT_MUTED}
        />
        <Text style={[styles.viewToggleText, mode === 'categories' && styles.viewToggleTextActive]}>
          Por categoría
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => handleChange('chronological')}
        activeOpacity={0.8}
        style={[styles.viewToggleSegment, mode === 'chronological' && styles.viewToggleSegmentActive]}
        accessibilityRole="button"
        accessibilityLabel="Ver cronológico"
        accessibilityState={{ selected: mode === 'chronological' }}
      >
        <Ionicons
          name="time-outline"
          size={15}
          color={mode === 'chronological' ? Colors.textOnSignal : TEXT_MUTED}
        />
        <Text style={[styles.viewToggleText, mode === 'chronological' && styles.viewToggleTextActive]}>
          Cronológico
        </Text>
      </TouchableOpacity>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Filtro de categorías                                                */
/* ------------------------------------------------------------------ */

function CategoryPickerModal({
  visible,
  categories,
  selectedId,
  onSelect,
  onClose,
}: {
  visible: boolean;
  categories: ScheduleCategorySummary[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onClose: () => void;
}) {
  const options: Array<{ id: string | null; name: string; color?: string; icon?: string }> = [
    { id: null, name: 'Todas las categorías' },
    ...categories.map((category) => ({
      id: category.id,
      name: category.name,
      color: category.color,
      icon: category.icon,
    })),
  ];

  return (
    <AppBottomSheet visible={visible} onClose={onClose} snapPoints={['48%', '68%']}>
      <Text style={styles.pickerTitle}>Filtrar por categoría</Text>
      <BottomSheetScrollView style={styles.pickerList} bounces={false} showsVerticalScrollIndicator={false}>
        {options.map((option) => {
          const isSelected = option.id === selectedId;
          const dotColor = option.color ?? TEXT_MUTED;
          const iconName: keyof typeof Ionicons.glyphMap = option.icon
            ? CATEGORY_ICONS[option.icon] ?? 'radio'
            : 'albums-outline';

          return (
            <TouchableOpacity
              key={option.id ?? '__all__'}
              onPress={() => {
                tick();
                onSelect(option.id);
              }}
              activeOpacity={0.8}
              style={[styles.pickerOption, isSelected && styles.pickerOptionSelected]}
            >
              <View style={[styles.pickerOptionIcon, { backgroundColor: `${dotColor}26` }]}>
                <Ionicons name={iconName} size={16} color={dotColor} />
              </View>
              <Text
                style={[styles.pickerOptionText, isSelected && styles.pickerOptionTextSelected]}
                numberOfLines={1}
              >
                {option.name}
              </Text>
              {isSelected && <Ionicons name="checkmark" size={18} color={CIAN} />}
            </TouchableOpacity>
          );
        })}
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

/* ------------------------------------------------------------------ */
/* Vista por categoría                                                 */
/* ------------------------------------------------------------------ */

function ProgramRow({
  program,
  accent,
  onPress,
  isSubscribed,
  onToggleSubscription,
}: {
  program: ScheduleItem;
  accent: { dot: string; glow: string };
  onPress: () => void;
  isSubscribed: boolean;
  onToggleSubscription: () => void;
}) {
  const startTime = formatScheduleTime(program.start_timestamp);
  const endTime = formatScheduleTime(program.end_timestamp);
  const isLive = program.type === 'streamer';
  const isNow = program.is_now;

  return (
    <Animated.View
      layout={LinearTransition.duration(260).easing(Easing.bezier(0.16, 1, 0.3, 1))}
    >
      <PressScale
        onPress={() => {
          tick();
          onPress();
        }}
        style={[styles.rowCard, isNow && styles.rowCardNow]}
        intensity={0.015}
        accessibilityLabel={`${program.title}, ${startTime} a ${endTime}`}
        accessibilityState={{ selected: !!isNow }}
      >
        <View style={[styles.rowDot, { backgroundColor: accent.dot }]} />
        <View style={styles.rowInfo}>
          <Text style={styles.rowTitle} numberOfLines={2}>{program.title}</Text>
          <Text style={styles.rowTime}>
            {startTime} → {endTime}
            {program.slots && program.slots > 1 ? ` · ${program.slots} bloques` : ''}
          </Text>
        </View>
        {isLive && (
          <View style={[styles.liveBadge, { backgroundColor: accent.glow }]}>
            <View style={[styles.liveBadgeDot, { backgroundColor: accent.dot }]} />
            <Text style={[styles.liveBadgeText, { color: accent.dot }]}>
              {isNow ? 'AHORA' : 'EN VIVO'}
            </Text>
          </View>
        )}
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            tick();
            onToggleSubscription();
          }}
          style={styles.bellButton}
          accessibilityRole="button"
          accessibilityLabel={
            isSubscribed
              ? 'Desactivar aviso de programa'
              : 'Activar aviso de programa'
          }
          accessibilityState={{ selected: isSubscribed }}
          hitSlop={8}
        >
          <Ionicons
            name={isSubscribed ? 'notifications' : 'notifications-outline'}
            size={20}
            color={isSubscribed ? Colors.signal : Colors.textMuted}
          />
        </Pressable>
      </PressScale>
    </Animated.View>
  );
}

function ScheduleSectionView({
  section,
  collapsed,
  onToggle,
  onSelect,
  isSubscribed,
  onToggleSubscription,
}: {
  section: ScheduleSection;
  collapsed: boolean;
  onToggle: () => void;
  onSelect: (program: ScheduleItem) => void;
  isSubscribed: (title: string) => boolean;
  onToggleSubscription: (title: string) => void;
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
      <TouchableOpacity onPress={() => { tick(); onToggle(); }} activeOpacity={0.8} style={styles.sectionHeader}>
        <View style={[styles.sectionIcon, { backgroundColor: accent.glow }]}>
          <Ionicons name={getCategoryIcon(section.category)} size={16} color={accent.dot} />
        </View>
        <View style={styles.sectionHeaderInfo}>
          <Text style={styles.sectionTitle} numberOfLines={1}>
            {section.category ? section.category.name : 'Otros programas'}
          </Text>
          <Text style={styles.sectionCount}>
            {section.items.length} horario{section.items.length !== 1 ? 's' : ''}
          </Text>
        </View>
        <View style={[styles.sectionLine, { backgroundColor: accent.dot }]} />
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
          {section.items.map((program) => (
            <ProgramRow
              key={`${program.id}-${program.start_timestamp}`}
              program={program}
              accent={accent}
              onPress={() => onSelect(program)}
              isSubscribed={isSubscribed(program.title)}
              onToggleSubscription={() => onToggleSubscription(program.title)}
            />
          ))}
        </Animated.View>
      )}
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Vista cronológica                                                   */
/* ------------------------------------------------------------------ */

function TimelineRow({
  program,
  isLast,
  onPress,
  isSubscribed,
  onToggleSubscription,
}: {
  program: ScheduleItem;
  isLast: boolean;
  onPress: () => void;
  isSubscribed: boolean;
  onToggleSubscription: () => void;
}) {
  const accent = getAccent(program.category);
  const startTime = formatScheduleTime(program.start_timestamp);
  const endTime = formatScheduleTime(program.end_timestamp);
  const isLive = program.type === 'streamer';
  const isNow = program.is_now;

  return (
    <Animated.View
      layout={LinearTransition.duration(260).easing(Easing.bezier(0.16, 1, 0.3, 1))}
      style={styles.timelineRow}
    >
      <Text style={[styles.timelineTime, isNow && styles.timelineTimeNow]}>{startTime}</Text>

      <View style={styles.timelineRail}>
        <View style={[styles.timelineDot, { backgroundColor: accent.dot }]} />
        {!isLast && <View style={[styles.timelineLine, { backgroundColor: accent.glow }]} />}
      </View>

      <TouchableOpacity
        onPress={() => { tick(); onPress(); }}
        activeOpacity={0.8}
        style={[styles.timelineCard, isNow && styles.timelineCardNow]}
      >
        <View style={styles.timelineCardTop}>
          <Text style={styles.timelineTitle} numberOfLines={2}>
            {program.title}
          </Text>
          {isLive && (
            <View style={[styles.liveBadge, { backgroundColor: accent.glow }]}>
              <View style={[styles.liveBadgeDot, { backgroundColor: accent.dot }]} />
              <Text style={[styles.liveBadgeText, { color: accent.dot }]}>
                {isNow ? 'AHORA' : 'EN VIVO'}
              </Text>
            </View>
          )}
        </View>
        <View style={styles.timelineMeta}>
          <View style={[styles.timelineCategoryDot, { backgroundColor: accent.dot }]} />
          <Text style={styles.timelineCategory} numberOfLines={1}>
            {program.category ? program.category.name : 'Otros programas'}
          </Text>
          <Text style={styles.timelineRange}>
            {endTime}
            {program.slots && program.slots > 1 ? ` · ${program.slots} bloques` : ''}
          </Text>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Pantalla principal                                                  */
/* ------------------------------------------------------------------ */

export default function ScheduleScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { programTitle, programStart } = useLocalSearchParams<{ programTitle?: string; programStart?: string }>();
  const { subscribedPrograms, notifiablePrograms, toggleSubscription } = useProgramSubscriptions();
  const now = useScheduleClock();
  const { width, fontScale } = useWindowDimensions();
  const compactDays = width < 400 || fontScale > 1.25;
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [categories, setCategories] = useState<ScheduleCategorySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProgram, setSelectedProgram] = useState<ScheduleItem | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('categories');
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(new Set());

  const currentDay = getBogotaDayOfWeek(now);
  const [selectedDay, setSelectedDay] = useState(dayToPosition(currentDay));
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
        if (Date.now() - cached.timestamp < SCHEDULE_CACHE_TTL_MS) return;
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
  }, []);

  const openProgram = useCallback((program: ScheduleItem) => {
    setSelectedDay(dayToPosition(getBogotaDayOfWeek(program.start_timestamp)));
    setSelectedCategoryId(null);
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

  const highlights = React.useMemo(() => getScheduleHighlights(schedule, now), [schedule, now]);
  const selectedProgramKey = selectedProgram ? normalizeTitle(selectedProgram.title) : '';
  const canSetReminder = notifiablePrograms.some((title) => normalizeTitle(title) === selectedProgramKey);
  const hasReminder = subscribedPrograms.some((title) => normalizeTitle(title) === selectedProgramKey);
  const isSubscribed = (title: string): boolean =>
    subscribedPrograms.some((t) => normalizeTitle(t) === normalizeTitle(title));

  const dayPrograms = React.useMemo(() => {
    const selectedDayIndex = positionToDay(selectedDay);
    const programsForDay = schedule
      .filter(item => getBogotaDayOfWeek(item.start_timestamp) === selectedDayIndex)
      .sort((a, b) => a.start_timestamp - b.start_timestamp)
      .filter((item, index, self) =>
        index === self.findIndex(i => i.id === item.id && i.start_timestamp === item.start_timestamp)
      )
      .filter(item =>
        selectedCategoryId === null || item.category?.id === selectedCategoryId
      );

    return mergeConsecutiveScheduleItems(programsForDay);
  }, [schedule, selectedDay, selectedCategoryId]);
  const visiblePrograms = React.useMemo(
    () => dayPrograms.map((program) => ({ ...program, is_now: isScheduledNow(program, now) })),
    [dayPrograms, now],
  );

  const onAirProgram = dayPrograms.find((p) => p.is_now);

  const sections: ScheduleSection[] = React.useMemo(() => {
    const groups = new Map<string, ScheduleSection>();
    for (const item of visiblePrograms) {
      const key = item.category?.id ?? '__none__';
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, { category: item.category ?? null, items: [item] });
      }
    }

    return [...groups.values()].sort((a, b) => {
      const indexOf = (category: ScheduleCategorySummary | null) => {
        if (!category) return categories.length;
        const idx = categories.findIndex(c => c.id === category.id);
        return idx === -1 ? categories.length : idx;
      };
      return indexOf(a.category) - indexOf(b.category);
    });
  }, [visiblePrograms, categories]);

  const selectedCategory = categories.find(c => c.id === selectedCategoryId) ?? null;
  const totalSlots = sections.reduce((acc, section) => acc + section.items.length, 0);

  const sectionKeys = sections.map((section) => section.category?.id ?? '__none__');
  const allSectionsCollapsed =
    sectionKeys.length > 0 && sectionKeys.every((key) => collapsedCategories.has(key));

  const toggleCategoryCollapse = useCallback((key: string) => {
    tick();
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const handleToggleAllSections = () => {
    tick();
    setCollapsedCategories(allSectionsCollapsed ? new Set() : new Set(sectionKeys));
  };

  const renderContent = () => {
    if (loading) {
      return (
        <View style={{ gap: 12, marginTop: 8 }}>
          {[0,1,2,3].map((i) => (
            <Animated.View
              key={i}
              entering={Entrances.enterList(i * 60)}
            >
              <View style={[styles.rowCard, { opacity: 0.9 - i*0.08 }]}>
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

    if (dayPrograms.length === 0) {
      return (
        <View style={styles.emptyState}>
          <View style={styles.emptyIconContainer}>
            <Ionicons name="musical-notes" size={24} color={TEXT_MUTED} />
          </View>
          <Text style={styles.emptyTitle}>
            {selectedCategoryId ? 'Sin programas en esta categoría' : 'Programación continua'}
          </Text>
          <Text style={styles.emptyDesc}>
            {selectedCategoryId
              ? `No hay programas de "${selectedCategory?.name ?? 'esta categoría'}" agendados para este día.`
              : 'La radio transmite música continua este día. No hay eventos especiales agendados.'}
          </Text>
        </View>
      );
    }

    if (viewMode === 'chronological') {
      return (
        <Animated.View layout={LinearTransition.duration(260)}>
          {visiblePrograms.map((program, index) => (
            <TimelineRow
              key={`${program.id}-${program.start_timestamp}`}
              program={program}
              isLast={index === visiblePrograms.length - 1}
              onPress={() => setSelectedProgram(program)}
              isSubscribed={isSubscribed(program.title)}
              onToggleSubscription={() => toggleSubscription(program.title)}
            />
          ))}
        </Animated.View>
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
              collapsed={collapsedCategories.has(sectionKey)}
              onToggle={() => toggleCategoryCollapse(sectionKey)}
              onSelect={setSelectedProgram}
              isSubscribed={isSubscribed}
              onToggleSubscription={toggleSubscription}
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
        {(highlights.current || highlights.next) && (
          <View style={styles.highlights}>
            <ProgramHighlights {...highlights} onOpen={openProgram} />
          </View>
        )}

        <View style={styles.daysContainer}>
          {DAYS.map((day, i) => (
            <TouchableOpacity
              key={day}
              onPress={() => {
                if (selectedDay !== i) tick();
                setSelectedDay(i);
              }}
              activeOpacity={0.8}
              style={[
                styles.dayPill,
                compactDays && styles.dayPillCompact,
                selectedDay === i && styles.dayPillSelected,
              ]}
              accessibilityRole="button"
              accessibilityLabel={currentDay === positionToDay(i) ? `${DAYS_FULL[i]}, hoy` : DAYS_FULL[i]}
              accessibilityState={{ selected: selectedDay === i }}
            >
              <Text style={[styles.dayText, selectedDay === i && styles.dayTextSelected]}>{day}</Text>
              {currentDay === positionToDay(i) && (
                <View style={[styles.todayIndicator, selectedDay === i && styles.todayIndicatorSelected]} />
              )}
            </TouchableOpacity>
          ))}
        </View>

        {/* Alternar vista por categoría / cronológica */}
        <ViewToggle mode={viewMode} onChange={setViewMode} />

        {/* Filtro por categoría */}
        <CategoryChips
          categories={categories}
          selectedCategoryId={selectedCategoryId}
          onSelect={setSelectedCategoryId}
        />

        {/* Cabecera del día */}
        <View style={styles.dayHeader}>
          <View>
            <Text style={styles.dayTitle}>{DAYS_FULL[selectedDay]}</Text>
            {!loading && totalSlots > 0 && (
              <Text style={styles.programCount}>
                {viewMode === 'chronological'
                  ? `${totalSlots} horario${totalSlots !== 1 ? 's' : ''} en orden del día`
                  : `${totalSlots} horario${totalSlots !== 1 ? 's' : ''} en ${sections.length} tipo${sections.length !== 1 ? 's' : ''}`}
              </Text>
            )}
            {currentDay === positionToDay(selectedDay) && (
              <View style={styles.todayBadge}>
                <Text style={styles.todayBadgeText}>Hoy</Text>
              </View>
            )}
            {viewMode === 'categories' && sectionKeys.length > 1 && (
              <TouchableOpacity
                onPress={handleToggleAllSections}
                activeOpacity={0.8}
                style={styles.collapseAllButton}
              >
                <Ionicons
                  name={allSectionsCollapsed ? 'expand-outline' : 'contract-outline'}
                  size={14}
                  color={CIAN}
                />
                <Text style={styles.collapseAllText}>
                  {allSectionsCollapsed ? 'Expandir todo' : 'Contraer todo'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {onAirProgram && (
          <View style={styles.onAirCardWrapper}>
            <OnAirCard program={onAirProgram} onPress={() => setSelectedProgram(onAirProgram)} />
          </View>
        )}

        {/* Contenido según la vista */}
        {renderContent()}
      </ScrollView>

      {/* Selector de categorías */}
      <CategoryPickerModal
        visible={showCategoryPicker}
        categories={categories}
        selectedId={selectedCategoryId}
        onSelect={(id) => {
          setSelectedCategoryId(id);
          setShowCategoryPicker(false);
        }}
        onClose={() => setShowCategoryPicker(false)}
      />

      {/* Program Detail Sheet */}
      <AppBottomSheet
        visible={!!selectedProgram}
        onClose={() => setSelectedProgram(null)}
        snapPoints={['44%', '62%']}
      >
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{selectedProgram?.title}</Text>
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
                <Text style={[styles.categoryName, { color: selectedProgram.category.color }]}>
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
              <Text style={styles.reminderText}>{hasReminder ? 'Recordatorio activado' : 'Recordarme este programa'}</Text>
            </Pressable>
          )}
        </BottomSheetScrollView>
      </AppBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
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
  highlights: { marginTop: Spacing.sm },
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
  daysContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginVertical: Spacing.md,
  },
  dayPill: {
    flex: 1,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.sm,
    borderRadius: 12,
    backgroundColor: CARD_BG,
    position: 'relative',
  },
  dayPillCompact: { flexGrow: 0, flexBasis: '23%' },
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
  todayIndicator: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: CIAN,
  },
  todayIndicatorSelected: { backgroundColor: Colors.textOnSignal },
  viewToggle: {
    flexDirection: 'row',
    backgroundColor: CARD_BG,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    padding: 4,
    marginBottom: 12,
  },
  viewToggleSegment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 10,
    borderRadius: 10,
  },
  viewToggleSegmentActive: {
    backgroundColor: Colors.accent,
  },
  viewToggleText: {
    ...Typography.bodyStrong,
    fontSize: 13,
    color: TEXT_MUTED,
    flexShrink: 1,
    textAlign: 'center',
  },
  viewToggleTextActive: {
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
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  dayTitle: {
    ...Typography.bodyStrong,
    fontSize: 18,
    lineHeight: 24,
    color: Colors.textBright,
  },
  programCount: {
    ...Typography.caption,
    color: TEXT_MUTED,
    marginTop: 2,
  },
  collapseAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    justifyContent: 'center',
    marginTop: 2,
    marginLeft: -8,
    alignSelf: 'flex-start',
  },
  collapseAllText: {
    ...Typography.captionStrong,
    color: CIAN,
  },
  todayBadge: {
    backgroundColor: CIAN_MUTED,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  todayBadgeText: {
    ...Typography.captionStrong,
    color: CIAN,
  },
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
  sectionLine: {
    flex: 1,
    height: 1,
    opacity: 0.25,
    marginLeft: 4,
  },
  sectionRows: {
    gap: 8,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: CARD_BG,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.surfaceFaint,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowCardNow: {
    borderColor: CIAN,
    borderWidth: 1.5,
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
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  liveBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveBadgeText: {
    ...Typography.captionStrong,
    fontSize: 12,
    lineHeight: 14,
    letterSpacing: 0.5,
  },
  timelineRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  timelineTime: {
    ...Typography.bodyStrong,
    width: 64,
    fontSize: 13,
    color: TEXT_MUTED,
    textAlign: 'right',
    paddingTop: 13,
  },
  timelineTimeNow: {
    color: CIAN,
  },
  timelineRail: {
    alignItems: 'center',
    width: 14,
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Colors.background,
    marginTop: 14,
    zIndex: 1,
  },
  timelineLine: {
    flex: 1,
    width: 2,
    marginTop: 2,
  },
  timelineCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: CARD_BG,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.surfaceFaint,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  timelineCardNow: {
    borderColor: CIAN,
    borderWidth: 1.5,
  },
  timelineCardTop: {
    alignItems: 'flex-start',
    gap: Spacing.xs,
  },
  bellButton: {
    padding: 4,
    marginLeft: 4,
  },
  timelineTitle: {
    ...Typography.bodyStrong,
    color: Colors.textBright,
  },
  timelineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  timelineCategoryDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  timelineCategory: {
    ...Typography.caption,
    flex: 1,
    color: TEXT_MUTED,
  },
  timelineRange: {
    ...Typography.caption,
    flexShrink: 1,
    color: TEXT_MUTED,
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
    backgroundColor: CARD_BG,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.surfaceFaint,
  },
  emptyIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: Colors.surfaceFaint,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    ...Typography.bodyStrong,
    fontSize: 16,
    lineHeight: 22,
    color: Colors.textBright,
    marginBottom: 8,
    textAlign: 'center',
  },
  emptyDesc: {
    ...Typography.body,
    color: TEXT_MUTED,
    textAlign: 'center',
  },
  onAirCardWrapper: {
    marginBottom: 20,
  },
  onAirCard: {
    backgroundColor: Colors.inkElevated,
    borderRadius: Radii.xl,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.surfaceFaint,
  },
  onAirHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  onAirDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  onAirLabel: {
    ...Typography.captionStrong,
    color: Colors.signal,
    fontSize: 12,
    letterSpacing: 0.5,
  },
  onAirTitle: {
    ...Typography.bodyStrong,
    color: Colors.textBright,
    fontSize: 18,
    lineHeight: 24,
    marginBottom: Spacing.sm,
  },
  onAirTime: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  onAirTimeText: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 13,
  },
  onAirRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  onAirCategoryDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  onAirCategory: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 13,
  },
  pickerTitle: {
    ...Typography.screenTitle,
    fontSize: 16,
    lineHeight: 22,
    color: Colors.textBright,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  pickerList: {
    flexShrink: 1,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    marginBottom: 4,
  },
  pickerOptionSelected: {
    backgroundColor: Colors.signalMuted,
  },
  pickerOptionIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerOptionText: {
    ...Typography.body,
    flex: 1,
    color: Colors.textBright,
  },
  pickerOptionTextSelected: {
    fontWeight: '700',
    letterSpacing: -0.2,
  },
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
