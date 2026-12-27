import { useEffect, useId, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SUBMISSION_CONSENT, type SubmissionReceipt } from '@radio/types';
import { PrayerReceipt } from '@/components/prayer/PrayerReceipt';
import { StoreUpdateNotice } from '@/components/StoreUpdateNotice';
import { useStoreUpdate } from '@/hooks/useStoreUpdate';
import { PrayerAction, PrayerNotice, PrayerScaffold, prayerLayout } from '@/components/prayer/PrayerScaffold';
import { StationAction } from '@/components/station/StationAction';
import { BACKEND_URL } from '@/constants/api';
import { legalUrl } from '@/constants/legalDocuments';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getInstallation } from '@/lib/device';
import { openExternalUrl } from '@/lib/externalLinks';
import { success, tick } from '@/lib/haptics';
import { PRAYER_NAME_FALLBACK } from '@/lib/prayer';
import { NAME_MAX_LENGTH, REQUEST_MAX_LENGTH, restorePrayerDraft } from '@/lib/prayerDraft';

const CONSENT =
  'Confirmo que tengo 18 años o más y autorizo al equipo a tratar mis datos para gestionar y responder esta petición. (Obligatorio)';
const SENSITIVE_CONSENT =
  'Si incluyo datos propios sobre mi salud o mis creencias, autorizo expresamente que el equipo los use para gestionar esta petición. Es opcional.';
const SUBMISSION_TIMEOUT_MS = 20_000;

type SubmissionError = 'connection' | 'service';

export default function PrayerComposerScreen() {
  const store = useStoreUpdate();
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const scrollRef = useRef<ScrollView>(null);
  const requestRef = useRef<TextInput>(null);
  const requestTop = useRef(0);
  const consentTop = useRef(0);
  const pending = useRef(false);
  const discardAction = useRef<(() => void) | null>(null);
  const legacyDraft = useRef<ReturnType<typeof restorePrayerDraft> | null>(null);
  const [ready, setReady] = useState(false);
  const [request, setRequest] = useState('');
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [sensitiveConsent, setSensitiveConsent] = useState(false);
  const [deletionCode, setDeletionCode] = useState('');
  const [focusedField, setFocusedField] = useState<'request' | 'name' | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [submitError, setSubmitError] = useState<SubmissionError | null>(null);
  const requestId = useId();
  const consentId = useId();

  const trimmedRequest = request.trim();
  const requestError = !attempted || trimmedRequest.length >= 10 ? null : trimmedRequest.length === 0
    ? 'Escribe tu petición antes de enviarla.'
    : 'Escribe al menos 10 caracteres.';
  const consentError = attempted && !consent ? 'Acepta la política para poder enviar tu petición.' : null;
  const hasDraft = !sent && (request.length > 0 || name.length > 0);

  useEffect(() => {
    let active = true;
    legacyDraft.current ??= restorePrayerDraft();
    void legacyDraft.current.then((draft) => {
      if (!active) return;
      legacyDraft.current = null;
      setRequest(draft.request);
      setName(draft.name);
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  usePreventRemove(!ready || sending || hasDraft, ({ data: { action } }) => {
    if (!ready || pending.current) return;
    if (Platform.OS === 'web') {
      if (window.confirm('Si sales ahora, perderás lo que escribiste. ¿Quieres salir?')) navigation.dispatch(action);
      return;
    }
    Keyboard.dismiss();
    discardAction.current = () => navigation.dispatch(action);
    setConfirmDiscard(true);
  });

  function closeDiscard() {
    setConfirmDiscard(false);
    discardAction.current = null;
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/prayer');
  }

  async function handleSubmit() {
    if (store?.prayer || !ready || pending.current) return;
    setAttempted(true);
    setSubmitError(null);

    const invalidRequest = trimmedRequest.length < 10;
    if (invalidRequest || !consent) {
      if (invalidRequest) requestRef.current?.focus();
      else Keyboard.dismiss();

      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({
          y: Math.max(0, (invalidRequest ? requestTop.current : consentTop.current) - Spacing.md),
          animated: !reduceMotion,
        });
        AccessibilityInfo.announceForAccessibility(invalidRequest
          ? 'Escribe una petición de al menos 10 caracteres.'
          : 'Acepta la política para poder enviar tu petición.');
      });
      return;
    }

    pending.current = true;
    setSending(true);
    Keyboard.dismiss();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SUBMISSION_TIMEOUT_MS);

    try {
      const { deviceId, token } = await getInstallation();
      const response = await fetch(`${BACKEND_URL}/api/prayer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-installation-token': token },
        body: JSON.stringify({ name: name.trim() || PRAYER_NAME_FALLBACK, request: trimmedRequest, deviceId, ...SUBMISSION_CONSENT, sensitiveConsent }),
        signal: controller.signal,
      });

      if (!response.ok) {
        setSubmitError('service');
        return;
      }
      const receipt = await response.json() as Partial<SubmissionReceipt>;
      setDeletionCode(receipt.deletionCode ?? '');

      setRequest('');
      setName('');
      setConsent(false);
      setSensitiveConsent(false);
      setSent(true);
      success();
      AccessibilityInfo.announceForAccessibility('Tu petición fue recibida.');
    } catch {
      setSubmitError('connection');
    } finally {
      clearTimeout(timeout);
      pending.current = false;
      setSending(false);
    }
  }

  return (
    <PrayerScaffold title={sent ? 'Oración' : 'Escribir una petición'} onBack={goBack}>
      <Modal
        visible={confirmDiscard}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType={reduceMotion ? 'none' : 'fade'}
        onRequestClose={closeDiscard}
      >
        <View style={styles.dialogBackdrop}>
          <ScrollView
            style={styles.dialog}
            contentContainerStyle={styles.dialogContent}
            accessibilityViewIsModal
          >
            <Text style={prayerLayout.title} accessibilityRole="header">¿Descartar esta petición?</Text>
            <Text style={prayerLayout.body}>Si sales ahora, perderás lo que escribiste.</Text>
            <PrayerAction primary label="Seguir escribiendo" onPress={closeDiscard} />
            <PrayerAction
              label="Descartar petición"
              onPress={() => {
                const leave = discardAction.current;
                closeDiscard();
                leave?.();
              }}
            />
          </ScrollView>
        </View>
      </Modal>
      {sent ? (
        <PrayerReceipt
          deletionCode={deletionCode}
          onHistory={() => router.dismissTo('/prayer-history')}
          onBack={() => router.dismissTo('/(tabs)/prayer')}
        />
      ) : store?.prayer && !sending && !hasDraft ? (
        <ScrollView contentContainerStyle={[prayerLayout.column, styles.content, { paddingBottom: insets.bottom + Spacing.lg }]}>
          <StoreUpdateNotice update={store.update} prayer />
        </ScrollView>
      ) : (
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[prayerLayout.column, styles.content, { paddingBottom: insets.bottom + Spacing.lg }]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          >
            <View style={styles.intro}>
              <Text style={prayerLayout.title} accessibilityRole="header">¿Por qué podemos orar contigo?</Text>
            </View>

            {ready ? (
              <>
                <View style={styles.field} onLayout={(event) => { requestTop.current = event.nativeEvent.layout.y; }}>
                  <View style={styles.fieldHeading}>
                    <Text style={styles.label}>Tu petición</Text>
                    <Text style={styles.caption} accessibilityLabel={`${request.length} de ${REQUEST_MAX_LENGTH} caracteres`}>
                      {request.length}/{REQUEST_MAX_LENGTH}
                    </Text>
                  </View>
                  <TextInput
                    ref={requestRef}
                    style={[
                      styles.input, styles.textarea,
                      focusedField === 'request' && styles.focusedInput,
                      requestError && styles.invalidInput,
                    ]}
                    value={request}
                    onChangeText={setRequest}
                    onFocus={() => setFocusedField('request')}
                    onBlur={() => setFocusedField(null)}
                    placeholder="Escribe aquí tu petición"
                    placeholderTextColor={Colors.textMuted}
                    multiline
                    textAlignVertical="top"
                    editable={!sending}
                    maxLength={REQUEST_MAX_LENGTH}
                    keyboardAppearance="dark"
                    autoComplete="off"
                    accessibilityLabel="Tu petición de oración, obligatoria"
                    accessibilityHint={requestError ?? 'De 10 a 500 caracteres.'}
                    {...(Platform.OS === 'web' && {
                      'aria-invalid': Boolean(requestError),
                      'aria-describedby': requestError ? requestId : undefined,
                      'aria-required': true,
                    })}
                  />
                  {requestError && <Text nativeID={requestId} style={styles.errorText} accessibilityLiveRegion="polite">{requestError}</Text>}
                </View>

                <View style={styles.privacy}>
                  <Ionicons name="information-circle-outline" size={20} color={Colors.info} aria-hidden />
                  <View style={styles.privacyCopy}>
                    <Text style={styles.privacyTitle}>Cuida tu privacidad</Text>
                    <Text style={styles.sensitiveWarning}>
                      El equipo autorizado leerá tu mensaje. Puedes pedir oración sin dar datos sensibles. Si incluyes datos sensibles propios, marca la casilla opcional. Evita identificar a otras personas.
                    </Text>
                  </View>
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>Tu nombre <Text style={styles.caption}>(opcional)</Text></Text>
                  <TextInput
                    style={[styles.input, focusedField === 'name' && styles.focusedInput]}
                    value={name}
                    onChangeText={setName}
                    onFocus={() => setFocusedField('name')}
                    onBlur={() => setFocusedField(null)}
                    maxLength={NAME_MAX_LENGTH}
                    editable={!sending}
                    keyboardAppearance="dark"
                    autoComplete="off"
                    returnKeyType="done"
                    accessibilityLabel="Tu nombre, opcional"
                  />
                </View>

                <View style={styles.consent} onLayout={(event) => { consentTop.current = event.nativeEvent.layout.y; }}>
                  <StationAction style={styles.consentRow} accessibilityRole="checkbox"
                    accessibilityState={{ checked: sensitiveConsent, disabled: sending }}
                    disabled={sending} onPress={() => { tick(); setSensitiveConsent(!sensitiveConsent); }}>
                    <View style={[styles.checkbox, sensitiveConsent && styles.checked]}>
                      {sensitiveConsent && <Ionicons name="checkmark" size={17} color={Colors.textOnSignal} aria-hidden />}
                    </View>
                    <Text style={styles.consentText}>{SENSITIVE_CONSENT}</Text>
                  </StationAction>
                  <StationAction
                    style={styles.consentRow}
                    accessibilityRole="checkbox"
                    accessibilityLabel={CONSENT}
                    accessibilityState={{ checked: consent, disabled: sending }}
                    accessibilityHint={consentError ?? undefined}
                    {...(Platform.OS === 'web' && {
                      'aria-invalid': Boolean(consentError),
                      'aria-describedby': consentError ? consentId : undefined,
                      'aria-required': true,
                    })}
                    disabled={sending}
                    onPress={() => { tick(); setConsent(!consent); }}
                  >
                    <View style={[styles.checkbox, consent && styles.checked, consentError && styles.invalidInput]}>
                      {consent && <Ionicons name="checkmark" size={17} color={Colors.textOnSignal} aria-hidden />}
                    </View>
                    <Text style={styles.consentText}>{CONSENT}</Text>
                  </StationAction>
                  <StationAction
                    style={styles.policy}
                    accessibilityRole="link"
                    onPress={() => openExternalUrl(legalUrl('data-treatment'))}
                  >
                    <Text style={styles.policyLabel}>Leer la política de tratamiento de datos</Text>
                    <Ionicons name="open-outline" size={16} color={Colors.signalLight} aria-hidden />
                  </StationAction>
                  {consentError && <Text nativeID={consentId} style={styles.errorText} accessibilityLiveRegion="polite">{consentError}</Text>}
                </View>

                <View style={styles.submit}>
                  {submitError && (
                    <Text style={styles.errorText} accessibilityRole="alert" accessibilityLiveRegion="polite">
                      {submitError === 'connection'
                        ? 'No pudimos confirmar el envío. Tu texto sigue aquí. Revisa tu conexión y consulta Mis peticiones antes de reintentar.'
                        : 'El servicio no pudo confirmar el envío. Tu texto sigue aquí. Puedes volver a intentarlo.'}
                    </Text>
                  )}
                  {store?.prayer && !sending ? (
                    <>
                      <Text style={styles.caption}>Copia tu texto antes de actualizar. La app no guarda esta petición.</Text>
                      <StoreUpdateNotice update={store.update} prayer />
                    </>
                  ) : (
                    <PrayerAction
                      primary
                      busy={sending}
                      icon={sending ? undefined : 'send-outline'}
                      label={sending ? 'Enviando tu petición…' : submitError ? 'Volver a intentar' : 'Enviar petición'}
                      onPress={() => void handleSubmit()}
                    />
                  )}
                  {submitError === 'connection' && (
                    <PrayerAction label="Ver mis peticiones" onPress={() => router.push('/prayer-history')} />
                  )}
                </View>
              </>
            ) : (
              <PrayerNotice title="Preparando la página" icon="create-outline" />
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </PrayerScaffold>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  content: { paddingTop: Spacing.lg, gap: Spacing.lg },
  intro: { borderLeftColor: Colors.signal, borderLeftWidth: 2, paddingLeft: Spacing.md, paddingVertical: Spacing.xs },
  field: { gap: Spacing.sm },
  fieldHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  label: { ...Typography.bodyStrong, color: Colors.text },
  caption: { ...Typography.caption, color: Colors.textMuted },
  input: {
    ...Typography.body,
    color: Colors.text,
    backgroundColor: Colors.inkElevated,
    borderColor: Colors.textAltFaint,
    borderRadius: Radii.sm,
    borderWidth: 1,
    minHeight: 48,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  textarea: { minHeight: 144, maxHeight: 320, paddingTop: Spacing.md, paddingBottom: Spacing.md },
  focusedInput: {
    borderColor: Colors.signalLight,
    outlineColor: Colors.signalLight,
    outlineOffset: 2,
    outlineStyle: 'solid',
    outlineWidth: 1,
  },
  invalidInput: { borderColor: Colors.dangerText },
  errorText: { ...Typography.captionStrong, color: Colors.dangerText },
  privacy: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  privacyCopy: { flex: 1, gap: Spacing.xs },
  privacyTitle: { ...Typography.captionStrong, color: Colors.textSoft },
  sensitiveWarning: { ...Typography.caption, color: Colors.textMuted },
  consent: { gap: Spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderStrong, paddingTop: Spacing.sm },
  consentRow: { minHeight: 48, flexDirection: 'row', gap: Spacing.sm, paddingVertical: Spacing.sm, borderRadius: Radii.xs },
  checkbox: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderRadius: Spacing.xs, borderColor: Colors.textMuted },
  checked: { backgroundColor: Colors.signalLight, borderColor: Colors.signalLight },
  consentText: { ...Typography.body, color: Colors.textSoft, flex: 1 },
  policy: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, borderRadius: Radii.sm, alignSelf: 'flex-start' },
  policyLabel: { ...Typography.captionStrong, color: Colors.signalLight, textDecorationLine: 'underline', flexShrink: 1 },
  submit: { gap: Spacing.sm },
  dialogBackdrop: { flex: 1, backgroundColor: Colors.scrimStrong, justifyContent: 'center', alignItems: 'center', padding: Spacing.lg },
  dialog: { flexGrow: 0, width: '100%', maxWidth: 400, backgroundColor: Colors.inkElevated, borderRadius: Radii.lg },
  dialogContent: { padding: Spacing.lg, gap: Spacing.md },
});
