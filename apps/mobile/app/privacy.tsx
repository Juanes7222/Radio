import { useCallback, useState } from 'react';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StationAction } from '@/components/station/StationAction';
import { legalUrl } from '@/constants/legalDocuments';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { syncSubscriptionsToServer } from '@/hooks/useProgramSubscriptions';
import { clearInstallation, ensureNotificationPermission, getInstallationForDeletion, readPushEnabled, setPushEnabled, syncPushPermission } from '@/lib/device';
import { openExternalUrl } from '@/lib/externalLinks';
import { clearFailureReport } from '@/lib/failureReport';
import { saveFeedbackDraft } from '@/lib/feedbackDraft';
import { clearLegacyPrayerDraft } from '@/lib/prayerDraft';
import { privacyRequest } from '@/lib/privacyRequest';
import { CONTENT_MAX_WIDTH } from '@/lib/responsive';
import { clearDiagnosticsPreference, readDiagnosticsEnabled, setDiagnosticsEnabled } from '@/lib/telemetryClient';

type Preference = 'diagnostics' | 'push';
const preferenceLabels: Record<Preference, { title: string; detail: string }> = {
  diagnostics: {
    title: 'Diagnósticos opcionales',
    detail: 'Envía hasta una apertura diaria con el identificador de instalación, la plataforma y la versión.',
  },
  push: {
    title: 'Avisos remotos',
    detail: 'Envía el token de notificaciones y permite estimar tu ciudad por IP para avisos de la emisora, programas y respuestas.',
  },
};

export default function PrivacyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [preferences, setPreferences] = useState<Record<Preference, boolean> | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const readPreferences = useCallback(async () => {
    const [diagnostics, push] = await Promise.all([readDiagnosticsEnabled(), readPushEnabled()]);
    setPreferences({ diagnostics, push });
  }, []);

  useFocusEffect(useCallback(() => {
    void readPreferences().catch(() => setStatus('No pudimos leer tus preferencias. Abre esta pantalla de nuevo.'));
    void syncPushPermission().catch(() => {}).then(readPreferences).catch(() => {});
  }, [readPreferences]));

  async function updatePreference(preference: Preference, enabled: boolean): Promise<void> {
    setBusy(true);
    setStatus('');
    try {
      if (preference === 'push') {
        if (enabled && !(await ensureNotificationPermission())) {
          setStatus('Activa el permiso de notificaciones en los ajustes del dispositivo.');
          return;
        }
        await setPushEnabled(enabled);
        if (enabled) void syncSubscriptionsToServer();
      } else {
        await setDiagnosticsEnabled(enabled);
      }
      setStatus(enabled ? 'Preferencia activada.' : 'Preferencia desactivada.');
    } catch {
      setStatus(enabled ? 'No se pudo activar. Revisa tu conexión.' : 'La revocación sigue pendiente. Vuelve a abrir la app con conexión.');
    } finally {
      await readPreferences().catch(() => {});
      setBusy(false);
    }
  }

  function changePreference(preference: Preference, enabled: boolean): void {
    if (!enabled) {
      void updatePreference(preference, false);
      return;
    }
    Alert.alert(preferenceLabels[preference].title,
      `${preferenceLabels[preference].detail} Confirma que tienes 18 años o más y que autorizas este uso.`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Autorizar', onPress: () => { void updatePreference(preference, true); } },
      ]);
  }

  async function deleteInstallation(): Promise<void> {
    setBusy(true);
    setStatus('');
    try {
      const installation = await getInstallationForDeletion();
      if (installation) {
        const response = await privacyRequest('/privacy/installation', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', 'x-installation-token': installation.token },
          body: JSON.stringify({ deviceId: installation.deviceId }),
        });
        if (!response.ok) throw new Error('Deletion failed');
      }
      await Promise.all([clearInstallation(), clearDiagnosticsPreference(), clearFailureReport(), saveFeedbackDraft(null), clearLegacyPrayerDraft()]);
      await readPreferences();
      setStatus('Se borraron los datos vinculados a esta instalación en la base activa y los borradores locales.');
    } catch {
      setStatus('No pudimos completar la eliminación. Revisa tu conexión. Si la instalación es antigua, consulta el canal de atención en la política.');
    } finally {
      setBusy(false);
    }
  }

  function confirmDeletion() {
    Alert.alert('¿Eliminar los datos de esta instalación?',
      'Se borrarán su historial de oración, su registro de avisos y diagnósticos, y los borradores locales. Para otros envíos, usa su código privado.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar datos', style: 'destructive', onPress: () => { void deleteInstallation(); } },
      ]);
  }

  return (
    <ScrollView style={styles.screen} accessibilityState={{ busy: busy || (!preferences && !status) }}
      contentContainerStyle={[styles.content, {
      paddingTop: insets.top + Spacing.md, paddingBottom: insets.bottom + Spacing.lg,
    }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <StationAction style={styles.action} accessibilityRole="button" onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)/social');
      }}>
        <Text style={styles.link}>Volver</Text>
      </StationAction>
      <Text accessibilityRole="header" style={styles.title}>Privacidad y datos</Text>
      {(Object.keys(preferenceLabels) as Preference[]).map((preference) => (
        <View key={preference} style={styles.row}>
          <View style={styles.copy}>
            <Text style={styles.label}>{preferenceLabels[preference].title}</Text>
            <Text style={styles.body}>{preferenceLabels[preference].detail}</Text>
          </View>
          <Switch accessibilityLabel={preferenceLabels[preference].title}
            accessibilityHint={preferenceLabels[preference].detail}
            hitSlop={8}
            value={preferences?.[preference] ?? false} disabled={busy || !preferences}
            onValueChange={(enabled) => changePreference(preference, enabled)} />
        </View>
      ))}
      <StationAction style={styles.action} accessibilityRole="link"
        onPress={() => openExternalUrl(`${legalUrl('data-treatment')}#eliminar-datos`)}>
        <Text style={styles.link}>Eliminar un envío con código</Text>
      </StationAction>
      <StationAction style={styles.action} accessibilityRole="button" disabled={busy} onPress={confirmDeletion}>
        <Text style={styles.delete}>Eliminar los datos de esta instalación</Text>
      </StationAction>
      {busy || status || !preferences ? (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {status || (busy ? 'Procesando tu solicitud…' : 'Cargando preferencias…')}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: Spacing.lg, gap: Spacing.md },
  title: { ...Typography.display, color: Colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 64, padding: Spacing.md,
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radii.lg },
  copy: { flex: 1, gap: Spacing.xs },
  label: { ...Typography.label, color: Colors.text },
  body: { ...Typography.body, color: Colors.textSoft },
  action: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { ...Typography.label, color: Colors.signalLight },
  delete: { ...Typography.label, color: Colors.dangerText },
});
