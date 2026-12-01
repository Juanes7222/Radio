import { useMemo, useRef, type ReactElement } from 'react';
import { FlatList, Keyboard, StyleSheet, Text, TextInput, View, type RefreshControlProps } from 'react-native';
import type { ScheduleCategorySummary } from '@radio/types';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { normalizeTitle } from '@/lib/formatMedia';
import type { GuideProgram } from '@/lib/scheduleGuide';
import { GuideButton, GuideEmpty, GuideIcon, guideStyles, ProgramMark } from './GuideUI';

export function ScheduleCatalog({ programs, query, category, activeReminders, onQuery, onFilter, onReset, onProgram, refreshControl }: {
  programs: GuideProgram[];
  query: string;
  category: ScheduleCategorySummary | null;
  activeReminders: ReadonlySet<string>;
  onQuery: (query: string) => void;
  onFilter?: () => void;
  onReset: () => void;
  onProgram: (program: GuideProgram) => void;
  refreshControl: ReactElement<RefreshControlProps>;
}) {
  const list = useRef<FlatList<GuideProgram>>(null);
  const filtered = useMemo(() => {
    const words = normalizeTitle(query).split(/\s+/).filter(Boolean);
    return programs.filter((program) => (!category || program.category?.id === category.id)
      && words.every((word) => program.searchText.includes(word)));
  }, [category, programs, query]);

  const updateQuery = (value: string) => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    onQuery(value);
  };

  return (
    <FlatList
      ref={list}
      data={filtered}
      keyExtractor={(program) => program.key}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.list}
      refreshControl={refreshControl}
      ListHeaderComponent={
        <View style={styles.controls}>
          <View style={styles.search}>
            <GuideIcon name="search-outline" />
            <TextInput
              accessibilityLabel="Buscar programas por nombre o categoría"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              placeholder="Buscar programas"
              placeholderTextColor={Colors.textMuted}
              value={query}
              onChangeText={updateQuery}
              style={styles.input}
            />
            {!!query && (
              <GuideButton label="Borrar búsqueda" onPress={() => updateQuery('')} style={styles.clear}>
                <GuideIcon name="close" />
              </GuideButton>
            )}
          </View>
          <View style={styles.catalogHeading}>
            <Text style={[guideStyles.caption, guideStyles.grow]} accessibilityRole="header" accessibilityLiveRegion="polite">
              {filtered.length} {filtered.length === 1 ? 'programa' : 'programas'}
            </Text>
            {onFilter && (
              <GuideButton
                label={category ? 'Filtrar por categoría, ' + category.name : 'Filtrar por categoría'}
                onPress={() => { Keyboard.dismiss(); onFilter(); }}
                style={guideStyles.textAction}
              >
                <GuideIcon name="options-outline" color={Colors.signalLight} />
                <Text style={guideStyles.actionText}>{category?.name ?? 'Categorías'}</Text>
              </GuideButton>
            )}
          </View>
        </View>
      }
      ListEmptyComponent={programs.length === 0 ? (
        <GuideEmpty title="Todavía no hay programas" message="El catálogo se completa con los espacios de la guía disponible." />
      ) : (
        <GuideEmpty
          title="No encontramos programas"
          message="Prueba con otro nombre o restablece los filtros."
          action="Restablecer filtros"
          onAction={onReset}
        />
      )}
      renderItem={({ item: program }) => {
        const category = program.category?.name;
        const categoryName = program.type === 'streamer' ? 'Directo programado'
          : category && normalizeTitle(category) !== normalizeTitle(program.title) ? category : null;
        const reminder = activeReminders.has(normalizeTitle(program.sourceTitle));
        return (
          <GuideButton
            label={[program.title, categoryName, reminder ? 'Recordatorio guardado' : null].filter(Boolean).join(', ')}
            onPress={() => { Keyboard.dismiss(); onProgram(program); }}
            style={[guideStyles.row, guideStyles.divider, styles.program]}
          >
            <ProgramMark program={program} />
            <View style={guideStyles.grow}>
              <Text style={guideStyles.title}>{program.title}</Text>
              {categoryName && <Text style={guideStyles.caption}>{categoryName}</Text>}
            </View>
            <GuideIcon name={reminder ? 'notifications' : 'chevron-forward'} color={reminder ? Colors.signalLight : Colors.textMuted} size={16} />
          </GuideButton>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl },
  controls: { paddingTop: Spacing.xs },
  search: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderGlass,
  },
  input: { ...Typography.body, color: Colors.text, flex: 1, minHeight: 48, minWidth: 0, paddingVertical: Spacing.sm, paddingRight: Spacing.sm },
  clear: { alignItems: 'center' },
  catalogHeading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 48 },
  program: { columnGap: Spacing.md, paddingVertical: Spacing.sm + Spacing.xs },
});
