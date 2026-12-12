import { useCallback, useEffect, useRef } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';

const ITEM_HEIGHT = 48;
const VISIBLE_ITEMS = 3;
const COLUMN_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEMS;
const CENTER_PADDING = ITEM_HEIGHT;
// Fallback so the value also settles on platforms where drag/momentum end events never fire
const SETTLE_DELAY_MS = 120;
const HOURS = Array.from({ length: 12 }, (_, index) => String(index + 1));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));
const PERIODS = ['AM', 'PM'];
const WHEEL_ACTIONS = [{ name: 'increment' }, { name: 'decrement' }];

function indexFromOffset(offsetY: number, length: number): number {
  return Math.min(Math.max(Math.round(offsetY / ITEM_HEIGHT), 0), length - 1);
}

interface WheelColumnProps {
  items: string[];
  selected: number;
  onChange: (index: number) => void;
  label: string;
  period?: boolean;
}

function WheelColumn({ items, selected, onChange, label, period }: WheelColumnProps) {
  const scrollRef = useRef<ScrollView>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shownRef = useRef<number | null>(null);
  const isDragging = useRef(false);

  const clearSettleTimer = useCallback(() => {
    if (settleTimerRef.current === null) return;
    clearTimeout(settleTimerRef.current);
    settleTimerRef.current = null;
  }, []);

  const moveTo = useCallback((index: number) => {
    clearSettleTimer();
    isDragging.current = false;
    shownRef.current = index;
    scrollRef.current?.scrollTo({ y: index * ITEM_HEIGHT, animated: false });
  }, [clearSettleTimer]);

  const settle = useCallback(
    (offsetY: number) => {
      const index = indexFromOffset(offsetY, items.length);
      if (shownRef.current === index) return;
      shownRef.current = index;
      onChange(index);
    },
    [items.length, onChange]
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!isDragging.current) return;
      const { y } = event.nativeEvent.contentOffset;
      clearSettleTimer();
      settleTimerRef.current = setTimeout(() => settle(y), SETTLE_DELAY_MS);
    },
    [clearSettleTimer, settle]
  );

  // A pending timer from an earlier frame would land after the drag ended and
  // overwrite the index the user just parked on.
  const handleScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!isDragging.current) return;
      clearSettleTimer();
      settle(event.nativeEvent.contentOffset.y);
      isDragging.current = false;
    },
    [clearSettleTimer, settle]
  );

  useEffect(() => {
    // The first move waits until the native scroll content is measured.
    if (shownRef.current === null || shownRef.current === selected) return;
    moveTo(selected);
  }, [moveTo, selected]);

  useEffect(() => clearSettleTimer, [clearSettleTimer]);

  const handleContentSize = useCallback(() => {
    if (shownRef.current === null) moveTo(selected);
  }, [moveTo, selected]);

  const handlePress = useCallback(
    (index: number) => {
      moveTo(index);
      onChange(index);
    },
    [moveTo, onChange]
  );

  return (
    <View
      style={[styles.column, period && styles.periodColumn]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: items[selected] }}
      accessibilityActions={WHEEL_ACTIONS}
      onAccessibilityAction={({ nativeEvent }) => {
        const step = nativeEvent.actionName === 'increment' ? 1 : -1;
        const index = (selected + step + items.length) % items.length;
        handlePress(index);
      }}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.columnScroll}
        contentContainerStyle={styles.columnContent}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        overScrollMode="never"
        onScrollBeginDrag={() => { isDragging.current = true; }}
        onScroll={handleScroll}
        onMomentumScrollEnd={handleScrollEnd}
        onScrollEndDrag={handleScroll}
        scrollEventThrottle={16}
        onContentSizeChange={handleContentSize}
      >
        {items.map((item, index) => (
          <Pressable
            key={item}
            style={styles.item}
            onPress={() => handlePress(index)}
          >
            <Text
              style={[styles.itemText, period && styles.periodText, index === selected && styles.itemTextActive]}
              maxFontSizeMultiplier={1.3}
            >
              {item}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

interface TimeWheelPickerProps {
  hour: number;
  minute: number;
  onHourChange: (hour: number) => void;
  onMinuteChange: (minute: number) => void;
}

export function TimeWheelPicker({ hour, minute, onHourChange, onMinuteChange }: TimeWheelPickerProps) {
  const isPM = hour >= 12;
  // Map the 24-hour value to the index of the displayed hours (1 through 12).
  const hourIndex = (hour + 11) % 12;

  const handleHourChange = (index: number) => {
    const hour12 = index + 1;
    onHourChange((hour12 % 12) + (isPM ? 12 : 0));
  };

  const handlePeriodChange = (index: number) => {
    onHourChange((hour % 12) + (index === 1 ? 12 : 0));
  };

  return (
    <View style={styles.container}>
      <View style={styles.highlightBar} pointerEvents="none" />
      <WheelColumn
        items={HOURS}
        selected={hourIndex}
        onChange={handleHourChange}
        label="Hora"
      />
      <Text style={styles.separator} accessible={false} importantForAccessibility="no">:</Text>
      <WheelColumn
        items={MINUTES}
        selected={minute}
        onChange={onMinuteChange}
        label="Minutos"
      />
      <WheelColumn
        items={PERIODS}
        selected={isPM ? 1 : 0}
        onChange={handlePeriodChange}
        label="Periodo del día"
        period
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    backgroundColor: Colors.surfaceDim,
  },
  column: {
    height: COLUMN_HEIGHT,
    flex: 1,
    minWidth: 48,
  },
  periodColumn: { flex: 0.85 },
  columnScroll: {
    flex: 1,
  },
  columnContent: {
    paddingVertical: CENTER_PADDING,
  },
  item: {
    minHeight: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: {
    ...Typography.monoLarge,
    color: Colors.textMuted,
    fontSize: 29,
    lineHeight: 36,
    includeFontPadding: false,
  },
  periodText: { ...Typography.bodyStrong, textAlign: 'center' },
  itemTextActive: {
    color: Colors.signalLight,
  },
  separator: {
    ...Typography.monoLarge,
    color: Colors.signalLight,
    fontSize: 24,
    lineHeight: 31,
  },
  highlightBar: {
    position: 'absolute',
    top: ITEM_HEIGHT,
    left: Spacing.sm,
    right: Spacing.sm,
    height: ITEM_HEIGHT,
    backgroundColor: Colors.signalMuted,
    borderRadius: Radii.md,
  },
});
