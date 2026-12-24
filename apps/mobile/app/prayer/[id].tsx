import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { PrayerAction, PrayerNotice, PrayerScaffold, prayerLayout } from '@/components/prayer/PrayerScaffold';
import { BACKEND_URL } from '@/constants/api';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { usePrayerAnswers } from '@/hooks/usePrayerAnswers';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getInstallationForHistory } from '@/lib/device';
import { getPrayerStatusConfig, hasUnreadAnswer, PRAYER_NAME_FALLBACK, type PrayerItem } from '@/lib/prayer';
import { formatPrayerMoment } from '@/lib/time';

type DetailState =
  | { kind: 'loading' | 'unavailable' | 'service' | 'connection' }
  | { kind: 'loaded'; item: PrayerItem };

export default function PrayerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { acknowledgeAnswer } = usePrayerAnswers();
  const [state, setState] = useState<DetailState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const url = `${BACKEND_URL}/api/prayer/${encodeURIComponent(id)}`;

    async function load() {
      try {
        const installation = await getInstallationForHistory();
        if (!installation) {
          if (!controller.signal.aborted) setState({ kind: 'unavailable' });
          return;
        }
        const { deviceId, token } = installation;
        const headers = { 'x-device-id': deviceId, 'x-installation-token': token };
        const response = await fetch(url, { headers, signal: controller.signal });
        if (!response.ok) {
          if (!controller.signal.aborted) {
            setState({ kind: [403, 404].includes(response.status) ? 'unavailable' : 'service' });
          }
          return;
        }
        const item: PrayerItem = await response.json();
        if (controller.signal.aborted) return;
        setState({ kind: 'loaded', item });

        if (hasUnreadAnswer(item)) {
          void fetch(`${url}/answer-read`, { method: 'POST', headers })
            .then((receipt) => { if (receipt.ok) acknowledgeAnswer(); })
            .catch(() => {});
        }
      } catch {
        if (!controller.signal.aborted) setState({ kind: 'connection' });
      }
    }

    void load();
    return () => controller.abort();
  }, [id, attempt, acknowledgeAnswer]);

  const goBack = () => router.canGoBack() ? router.back() : router.replace('/prayer-history');
  const retry = () => {
    setState({ kind: 'loading' });
    setAttempt((previous) => previous + 1);
  };

  return (
    <PrayerScaffold title="Mis peticiones" onBack={goBack}>
      <ScrollView contentContainerStyle={[prayerLayout.column, styles.content, { paddingBottom: insets.bottom + Spacing.xl }]}>
        {!id || state.kind === 'unavailable' ? (
          <PrayerNotice
            title="Petición no disponible"
            message="Vuelve a Mis peticiones para consultar las que enviaste desde esta instalación."
            icon="document-text-outline"
            action={<PrayerAction label="Volver a Mis peticiones" onPress={goBack} />}
          />
        ) : state.kind === 'loaded' ? (
          <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(180)}>
            <PrayerLetter item={state.item} />
          </Animated.View>
        ) : state.kind === 'loading' ? (
          <View accessibilityState={{ busy: true }}>
            <PrayerNotice title="Abriendo tu petición…" icon="document-text-outline" />
          </View>
        ) : (
          <PrayerNotice
            title="No pudimos abrir tu petición"
            message={state.kind === 'connection' ? 'Revisa tu conexión y vuelve a intentarlo.' : 'Intenta de nuevo en unos momentos.'}
            icon={state.kind === 'connection' ? 'cloud-offline-outline' : 'document-text-outline'}
            action={<PrayerAction label="Volver a intentar" onPress={retry} />}
          />
        )}
      </ScrollView>
    </PrayerScaffold>
  );
}

function PrayerLetter({ item }: { item: PrayerItem }) {
  const status = getPrayerStatusConfig(item, false);
  const sentAt = formatPrayerMoment(item.createdAt);
  const answeredAt = item.answeredAt ? formatPrayerMoment(item.answeredAt) : '';
  const signature = item.name.trim();

  return (
    <View style={styles.letter}>
      <View style={styles.request}>
        <Text style={prayerLayout.title} accessibilityRole="header">Tu petición</Text>
        {sentAt !== '' && <Text style={styles.metadata}>Enviada · {sentAt}</Text>}
        <Text style={styles.message}>{item.request}</Text>
        {signature !== '' && signature !== PRAYER_NAME_FALLBACK && <Text style={styles.signature}>{item.name}</Text>}
        {item.respuesta && item.estado === 'CERRADA' && <Text style={styles.metadata}>Petición cerrada</Text>}
      </View>

      {item.respuesta ? (
        <View style={styles.reply}>
          <View style={styles.replyHeading}>
            <View style={styles.replyIcon}>
              <Ionicons name="chatbubble-ellipses-outline" size={22} color={Colors.signalLight} aria-hidden />
            </View>
            <View style={styles.replyTitle}>
              <Text style={styles.sectionTitle} accessibilityRole="header">Respuesta del equipo</Text>
              <Text style={styles.metadata}>La Voz de la Verdad{answeredAt && ` · ${answeredAt}`}</Text>
            </View>
          </View>
          <Text style={styles.message}>{item.respuesta}</Text>
        </View>
      ) : (
        <View style={styles.state}>
          <Ionicons name={status.icon} size={20} color={status.color} aria-hidden />
          <View style={styles.replyTitle}>
            <Text style={styles.sectionTitle}>{status.label}</Text>
            <Text style={styles.metadata}>
              {item.estado === 'CERRADA' ? 'Esta petición se cerró sin una respuesta escrita.' : 'Aún no hay una respuesta del equipo.'}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.lg },
  letter: { gap: Spacing.xl },
  request: { gap: Spacing.sm, paddingVertical: Spacing.xs },
  metadata: { ...Typography.caption, color: Colors.textMuted },
  signature: { ...Typography.bodyStrong, color: Colors.textMuted, marginTop: Spacing.xs },
  message: { ...Typography.body, color: Colors.text, lineHeight: 26, marginTop: Spacing.sm },
  reply: { backgroundColor: Colors.inkElevated, borderRadius: Radii.md, padding: Spacing.md, gap: Spacing.sm, borderLeftWidth: 2, borderLeftColor: Colors.signal },
  replyHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  replyIcon: { padding: Spacing.sm, backgroundColor: Colors.signalMuted, borderRadius: Radii.sm },
  replyTitle: { flex: 1, gap: Spacing.xs },
  sectionTitle: { ...Typography.bodyStrong, color: Colors.textSoft },
  state: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderStrong, paddingTop: Spacing.md },
});
