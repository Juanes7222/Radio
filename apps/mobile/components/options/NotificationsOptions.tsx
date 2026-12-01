import {
  Alert,
  Platform,
  View,
  Text,
  StyleSheet,
  Switch,
  ActivityIndicator,
} from 'react-native';
import { PressScale } from '@/components/ui/PressScale';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { tick } from '@/lib/haptics';
import { useProgramSubscriptions } from '@/hooks/useProgramSubscriptions';
import { requestProgramNotificationAccess } from '@/lib/device';
import { openExactAlarmSettings } from '@/modules/exact-alarms';
import { formatMediaTitle, normalizeTitle } from '@/lib/formatMedia';

function reportSubscriptionError(): void {
  Alert.alert('No pudimos guardar tus recordatorios', 'Vuelve a intentarlo.');
}

interface NotificationsOptionsProps {
  notifyEnabled: boolean;
  onToggleCurrent: () => void;
  currentSongTitle?: string;
  exactAlarmGranted?: boolean | null;
}

export function NotificationsOptions({
  notifyEnabled,
  onToggleCurrent,
  currentSongTitle,
  exactAlarmGranted,
}: NotificationsOptionsProps) {
  const {
    isLoading,
    subscribedPrograms,
    notifiablePrograms,
    toggleSubscription,
    subscribeAll,
    unsubscribeAll,
  } = useProgramSubscriptions();

  const programs = notifiablePrograms;

  return (
    <View>
      {Platform.OS === 'android' && exactAlarmGranted === false && (
        <View style={styles.exactAlarmBanner}>
          <View style={styles.exactAlarmIcon}>
            <Ionicons name="alarm-outline" size={18} color={Colors.signal} />
          </View>
          <View style={styles.exactAlarmTextContainer}>
            <Text style={styles.exactAlarmTitle}>Avisos más puntuales</Text>
            <Text style={styles.exactAlarmBody}>
              Las alertas pueden llegar con retraso. Activa "Alarmas y recordatorios" para hora exacta.
            </Text>
          </View>
          <PressScale
            accessibilityLabel="Abrir los ajustes de alarmas y recordatorios"
            onPress={() => {
              tick();
              openExactAlarmSettings();
            }}
            style={styles.exactAlarmButton}
          >
            <Text style={styles.exactAlarmButtonText}>Activar</Text>
          </PressScale>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Sonando ahora</Text>
        <View style={[styles.row, styles.rowCard]}>
          <View style={styles.rowTextContainer}>
            <Text style={styles.rowTitle}>Avisarme de esta pista</Text>
            <Text style={styles.rowSubtitle} numberOfLines={1}>
              {currentSongTitle || 'Desconocido'}
            </Text>
          </View>
          <Switch
            value={notifyEnabled}
            onValueChange={() => {
              tick();
              onToggleCurrent();
            }}
            trackColor={{ false: Colors.borderGlass, true: Colors.signal }}
            thumbColor="#fff"
          />
        </View>
      </View>

      <View style={styles.divider} />

      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Programas</Text>
          {programs.length > 0 && (
            <View style={styles.bulkActions}>
              <PressScale
                onPress={async () => {
                  tick();
                  if (await requestProgramNotificationAccess()) void subscribeAll(programs).catch(reportSubscriptionError);
                }}
                style={styles.bulkAction}
                accessibilityLabel="Suscribirse a todos los programas"
              >
                <Text style={styles.bulkText}>Todas</Text>
              </PressScale>
              <Text style={styles.bulkSeparator}>·</Text>
              <PressScale
                onPress={() => { tick(); void unsubscribeAll().catch(reportSubscriptionError); }}
                style={styles.bulkAction}
                accessibilityLabel="Desuscribirse de todos los programas"
              >
                <Text style={styles.bulkText}>Ninguna</Text>
              </PressScale>
            </View>
          )}
        </View>

        {isLoading ? (
          <View style={styles.loaderWrap}>
            <ActivityIndicator size="small" color={Colors.signal} />
            <Text style={styles.loaderText}>Cargando programas…</Text>
          </View>
        ) : programs.length > 0 ? (
          programs.map((program) => {
            const isSubscribed = subscribedPrograms.some(
              (sub) => normalizeTitle(sub) === normalizeTitle(program),
            );
            const { title } = formatMediaTitle(program);

            return (
              <View key={program} style={[styles.row, styles.rowCard]}>
                <View style={styles.rowTextContainer}>
                  <Text style={styles.rowTitle}>{title}</Text>
                </View>
                <Switch
                  value={isSubscribed}
                  onValueChange={async () => {
                    tick();
                    if (isSubscribed || await requestProgramNotificationAccess()) {
                      void toggleSubscription(program).catch(reportSubscriptionError);
                    }
                  }}
                  trackColor={{ false: Colors.borderGlass, true: Colors.signal }}
                  thumbColor="#fff"
                />
              </View>
            );
          })
        ) : (
          <Text style={styles.emptyText}>No hay programas disponibles.</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: Spacing.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    ...Typography.label,
    color: Colors.signal,
  },
  bulkActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  bulkAction: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  bulkText: {
    ...Typography.caption,
    color: Colors.signal,
    fontWeight: '700',
  },
  bulkSeparator: {
    ...Typography.caption,
    color: Colors.textFaint,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  rowCard: {
    backgroundColor: Colors.surfaceGlass,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    marginBottom: 8,
  },
  rowTextContainer: {
    flex: 1,
    paddingRight: Spacing.md,
  },
  rowTitle: {
    ...Typography.body,
    color: Colors.text,
    fontWeight: '600',
  },
  rowSubtitle: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.borderGlass,
    marginVertical: Spacing.md,
  },
  loaderWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: Spacing.md },
  loaderText: { ...Typography.caption, color: Colors.textMuted },
  emptyText: {
    ...Typography.body,
    color: Colors.textMuted,
    fontStyle: 'italic',
  },
  exactAlarmBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.signalMuted,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.signalGlow,
  },
  exactAlarmIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Colors.signalSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exactAlarmTextContainer: {
    flex: 1,
  },
  exactAlarmTitle: {
    ...Typography.bodyStrong,
    color: Colors.signal,
    fontSize: 13,
  },
  exactAlarmBody: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 2,
    lineHeight: 16,
  },
  exactAlarmButton: {
    backgroundColor: Colors.signalFill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.full,
  },
  exactAlarmButtonText: {
    ...Typography.captionStrong,
    color: Colors.textOnSignal,
  },
});
