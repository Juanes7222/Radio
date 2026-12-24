import { memo, useCallback, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import type { MyPrayerRequestsResponse } from '@radio/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrayerAction, PrayerNotice, PrayerScaffold, prayerLayout } from '@/components/prayer/PrayerScaffold';
import { PrayerLight } from '@/components/prayer/PrayerLight';
import { StationAction } from '@/components/station/StationAction';
import { BACKEND_URL } from '@/constants/api';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { getInstallationForHistory } from '@/lib/device';
import { tick } from '@/lib/haptics';
import { getPrayerStatusConfig, hasUnreadAnswer, unreadAnswerSummary, type PrayerItem } from '@/lib/prayer';
import { formatPrayerMoment } from '@/lib/time';

interface PrayerRowProps {
  item: PrayerItem;
  onOpen: (id: string) => void;
}

const PrayerRow = memo(function PrayerRow({ item, onOpen }: PrayerRowProps) {
  const status = getPrayerStatusConfig(item);
  const date = formatPrayerMoment(item.createdAt);
  const compactRequest = item.request.replace(/\s+/g, ' ').trim();
  const preview = compactRequest.length > 160 ? `${compactRequest.slice(0, 160).trimEnd()}…` : compactRequest;

  return (
    <StationAction
      style={styles.row}
      onPress={() => onOpen(item.id)}
      accessibilityRole="button"
      accessibilityLabel={[date, preview, status.label].filter(Boolean).join('. ')}
      accessibilityHint="Abre el detalle de la petición"
    >
      <View style={styles.rowCopy}>
        {date !== '' && <Text style={styles.date}>{date}</Text>}
        <Text style={styles.preview} numberOfLines={3}>{preview}</Text>
        <View style={styles.status}>
          <Ionicons name={status.icon} size={16} color={status.color} aria-hidden />
          <Text style={[styles.statusLabel, { color: status.color }]}>{status.label}</Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} aria-hidden />
    </StationAction>
  );
});

type LoadError = 'connection' | 'service';

export default function PrayerHistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const loadRef = useRef<AbortController | null>(null);
  const [requests, setRequests] = useState<PrayerItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<LoadError | null>(null);
  const [previousHistoryUnavailable, setPreviousHistoryUnavailable] = useState(false);
  const unread = requests?.filter(hasUnreadAnswer).length ?? 0;

  const load = useCallback(async (manual = false) => {
    if (loadRef.current) return;
    const controller = new AbortController();
    loadRef.current = controller;
    setLoading(true);
    setRefreshing(manual);
    setError(null);

    try {
      const installation = await getInstallationForHistory();
      if (!installation) {
        if (!controller.signal.aborted) setRequests([]);
        return;
      }
      const { deviceId, token } = installation;
      const response = await fetch(`${BACKEND_URL}/api/prayer/my/${encodeURIComponent(deviceId)}`, {
        headers: { 'x-installation-token': token },
        signal: controller.signal,
      });
      if (!response.ok) {
        if (!controller.signal.aborted) setError('service');
        return;
      }
      const data: MyPrayerRequestsResponse = await response.json();
      if (controller.signal.aborted) return;
      setPreviousHistoryUnavailable(installation.previousHistoryUnavailable === true);
      if (Array.isArray(data?.rows)) setRequests(data.rows);
      else setError('service');
    } catch {
      if (!controller.signal.aborted) setError('connection');
    } finally {
      if (loadRef.current === controller) {
        loadRef.current = null;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      loadRef.current?.abort();
      loadRef.current = null;
    };
  }, [load]));

  const openPrayer = useCallback((id: string) => {
    tick();
    router.push({ pathname: '/prayer/[id]', params: { id } });
  }, [router]);

  const retry = () => { void load(true); };
  const errorMessage = error === 'connection'
    ? 'Revisa tu conexión y vuelve a intentarlo.'
    : 'Intenta de nuevo en unos momentos.';

  return (
    <PrayerScaffold
      title="Oración"
      onBack={() => router.canGoBack() ? router.back() : router.replace('/prayer')}
      trailing={
        <StationAction
          style={prayerLayout.iconAction}
          onPress={() => { tick(); retry(); }}
          accessibilityRole="button"
          accessibilityLabel="Actualizar mis peticiones"
          accessibilityState={{ busy: loading, disabled: loading }}
          disabled={loading}
        >
          <Ionicons name="refresh-outline" size={22} color={Colors.textMuted} aria-hidden />
        </StationAction>
      }
    >
      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <PrayerRow item={item} onOpen={openPrayer} />}
        contentContainerStyle={[prayerLayout.column, styles.list, { paddingBottom: insets.bottom + Spacing.lg }]}
        refreshControl={
          <RefreshControl refreshing={refreshing && requests !== null} onRefresh={retry} tintColor={Colors.signalLight} colors={[Colors.signal]} />
        }
        ListHeaderComponent={
          <View style={styles.heading}>
            <Text style={prayerLayout.title} accessibilityRole="header">Mis peticiones</Text>
            <Text style={prayerLayout.body}>Las peticiones que has compartido y las respuestas del equipo.</Text>
            {unread > 0 && (
              <Text style={styles.unread} accessibilityLiveRegion="polite">{unreadAnswerSummary(unread)}</Text>
            )}
            {error && requests && (
              <View style={styles.refreshError}>
                <Text style={prayerLayout.body} accessibilityLiveRegion="polite">No pudimos actualizar tus peticiones. {errorMessage}</Text>
                <PrayerAction label="Volver a intentar" onPress={retry} />
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          requests === null ? (
            loading ? (
              <View accessibilityState={{ busy: true }}>
                <PrayerNotice title="Cargando tus peticiones…" icon="journal-outline" />
              </View>
            ) : (
              <PrayerNotice
                title="No pudimos cargar tus peticiones"
                icon={error === 'connection' ? 'cloud-offline-outline' : 'journal-outline'}
                message={errorMessage}
                action={<PrayerAction label="Volver a intentar" onPress={retry} />}
              />
            )
          ) : (
            <View style={styles.empty}>
              <PrayerLight width={112} />
              <Text style={styles.emptyTitle} accessibilityRole="header">{previousHistoryUnavailable ? 'Tu instalación se renovó' : 'Aún no has enviado peticiones'}</Text>
              <Text style={prayerLayout.body}>{previousHistoryUnavailable
                ? 'Aquí verás tus nuevas peticiones. Las anteriores siguen con la emisora, pero esta instalación no pudo recuperar el acceso.'
                : 'Cuando compartas una petición, podrás volver aquí para consultarla.'}</Text>
              <PrayerAction primary icon="create-outline" label="Escribir una petición" onPress={() => router.navigate('/prayer/compose')} />
            </View>
          )
        }
      />
    </PrayerScaffold>
  );
}

const styles = StyleSheet.create({
  list: { paddingTop: Spacing.lg },
  heading: { gap: Spacing.sm, paddingBottom: Spacing.lg },
  unread: { ...Typography.bodyStrong, color: Colors.signalLight },
  refreshError: { gap: Spacing.sm, marginTop: Spacing.sm },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.xs,
    paddingVertical: Spacing.md,
  },
  rowCopy: { flex: 1, gap: Spacing.sm },
  date: { ...Typography.caption, color: Colors.textMuted },
  preview: { ...Typography.body, color: Colors.text },
  status: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  statusLabel: { ...Typography.captionStrong, flexShrink: 1 },
  empty: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderStrong, paddingTop: Spacing.md, gap: Spacing.md },
  emptyTitle: { ...Typography.screenTitle, color: Colors.text },
});
