import { useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import Animated from 'react-native-reanimated';
import { submitFeedback } from '@radio/api';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_LIMITS,
  FEEDBACK_MIN_MENSAJE,
  SUBMISSION_CONSENT,
  type FeedbackCategory,
} from '@radio/types';
import { StationAction } from '@/components/station/StationAction';
import { SubmissionCode } from '@/components/station/SubmissionCode';
import { StoreUpdateNotice } from '@/components/StoreUpdateNotice';
import { useStoreUpdate } from '@/hooks/useStoreUpdate';
import { BACKEND_URL } from '@/constants/api';
import { legalUrl } from '@/constants/legalDocuments';
import { Entrances } from '@/constants/motion';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { openExternalUrl } from '@/lib/externalLinks';
import { EMPTY_FEEDBACK_DRAFT, loadFeedbackDraft, saveFeedbackDraft, type FeedbackDraft } from '@/lib/feedbackDraft';
import { click, success, tick } from '@/lib/haptics';
import { CONTENT_MAX_WIDTH, useResponsive } from '@/lib/responsive';

const CATEGORY_ROWS = [
  [FEEDBACK_CATEGORIES.FELICITACION, FEEDBACK_CATEGORIES.SUGERENCIA],
  [FEEDBACK_CATEGORIES.CONSULTA, FEEDBACK_CATEGORIES.PROBLEMA],
] as const;
const CATEGORY_DETAILS: Record<FeedbackCategory, { icon: ComponentProps<typeof Ionicons>['name']; prompt: string }> = {
  FELICITACION: { icon: 'heart-outline', prompt: '¿Qué te alegró escuchar en la emisora?' },
  SUGERENCIA: { icon: 'bulb-outline', prompt: '¿Qué te gustaría escuchar o cambiar en la emisora?' },
  CONSULTA: { icon: 'help-circle-outline', prompt: '¿Qué te gustaría preguntarnos?' },
  PROBLEMA: { icon: 'warning-outline', prompt: 'Cuéntanos qué pasó y cuándo lo notaste.' },
};
const CONSENT_TEXT =
  'Confirmo que tengo 18 años o más y autorizo al equipo a gestionar mi mensaje y responderme si dejo mi contacto.';
const POLICY_LABEL = 'política de tratamiento de datos';
const CONSENT_ERROR = 'Autoriza el tratamiento de datos para enviar tu mensaje.';
const RECEIPT_ENTRANCE = Entrances.enterBlock(0);
const INPUT_PROPS = {
  placeholderTextColor: Colors.textMuted,
  selectionColor: Colors.signal,
  cursorColor: Colors.signal,
  keyboardAppearance: 'dark',
} as const;

type EditableField = 'mensaje' | 'nombre' | 'contacto';
type Submission =
  | { status: 'idle' | 'sending' }
  | { status: 'sent'; deletionCode: string }
  | { status: 'failed'; detail: string };

function getMessageError(message: string): string | null {
  const length = message.trim().length;
  if (length < FEEDBACK_MIN_MENSAJE) return `Escribe al menos ${FEEDBACK_MIN_MENSAJE} caracteres para enviarlo.`;
  if (length > FEEDBACK_LIMITS.mensaje) return `Reduce tu mensaje a ${FEEDBACK_LIMITS.mensaje} caracteres como máximo.`;
  return null;
}

function ConversationMark({ received = false }: { received?: boolean }) {
  return (
    <View style={styles.mark} aria-hidden pointerEvents="none">
      <Ionicons name="chatbubble-outline" size={60} color={Colors.signal} style={styles.markEcho} />
      <Ionicons name="chatbubble" size={72} color={Colors.signalLight} style={styles.markBubble} />
      <View style={styles.markCenter}>
        {received ? <Ionicons name="checkmark" size={30} color={Colors.textOnSignal} /> : (
          [7, 14, 22, 14, 7].map((height, index) => (
            <View key={index} style={[styles.markBar, { height }]} />
          ))
        )}
      </View>
    </View>
  );
}

export default function FeedbackScreen() {
  const store = useStoreUpdate();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { width, fontScale } = useResponsive();
  const availableWidth = width - insets.left - insets.right;
  const narrow = availableWidth < 375;
  const singleColumn = availableWidth < 350 || fontScale > 1.1;

  const [draft, setDraft] = useState<FeedbackDraft | null>(null);
  const draftRef = useRef<FeedbackDraft | null>(null);
  const [acceptsDataTreatment, setAcceptsDataTreatment] = useState(false);
  const [submission, setSubmission] = useState<Submission>({ status: 'idle' });
  const [focusedField, setFocusedField] = useState<EditableField | null>(null);
  const [validateMessage, setValidateMessage] = useState(false);
  const [validateConsent, setValidateConsent] = useState(false);

  const pending = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const messageRef = useRef<TextInput>(null);
  const contactRef = useRef<TextInput>(null);
  const receiptRef = useRef<Text>(null);

  const sending = submission.status === 'sending';
  const messageError = draft && validateMessage ? getMessageError(draft.mensaje) : null;
  const consentError = validateConsent && !acceptsDataTreatment;
  const remaining = FEEDBACK_LIMITS.mensaje - (draft?.mensaje.length ?? 0);

  usePreventRemove(sending, () => {});

  useEffect(() => {
    let active = true;
    void loadFeedbackDraft().then((loaded) => {
      if (!active) return;
      draftRef.current = loaded;
      setDraft(loaded);
    });
    return () => { active = false; };
  }, []);

  function updateDraft(changes: Partial<FeedbackDraft>): void {
    if (pending.current || !draftRef.current) return;
    const updated = { ...draftRef.current, ...changes };
    draftRef.current = updated;
    setDraft(updated);
    void saveFeedbackDraft(updated).catch(() => {});
  }

  function handleBack(): void {
    if (pending.current) return;
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/social');
  }

  function showFooter(): void {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: !reduceMotion }));
  }

  async function handleSubmit(): Promise<void> {
    const current = draftRef.current;
    if (store?.feedback || pending.current || !current) return;

    const error = getMessageError(current.mensaje);
    setValidateMessage(true);
    setValidateConsent(true);
    if (error) {
      messageRef.current?.focus();
      return;
    }
    if (!acceptsDataTreatment) {
      Keyboard.dismiss();
      showFooter();
      return;
    }

    pending.current = true;
    Keyboard.dismiss();
    click();
    setSubmission({ status: 'sending' });
    try {
      const result = await submitFeedback(BACKEND_URL, {
        categoria: current.categoria,
        mensaje: current.mensaje.trim(),
        nombre: current.includeContact ? current.nombre.trim() || undefined : undefined,
        contacto: current.includeContact ? current.contacto.trim() || undefined : undefined,
        ...SUBMISSION_CONSENT,
      });

      if (!result.success) {
        setSubmission({ status: 'failed', detail: result.errorMessage });
        return;
      }

      success();
      void saveFeedbackDraft(null).catch(() => {});
      draftRef.current = EMPTY_FEEDBACK_DRAFT;
      setDraft(EMPTY_FEEDBACK_DRAFT);
      setSubmission({ status: 'sent', deletionCode: result.deletionCode });
    } catch {
      setSubmission({ status: 'failed', detail: 'Revisa tu conexión e inténtalo de nuevo.' });
    } finally {
      pending.current = false;
    }
  }

  function resetForm(): void {
    setAcceptsDataTreatment(false);
    setValidateConsent(false);
    setValidateMessage(false);
    setFocusedField(null);
    setSubmission({ status: 'idle' });
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <Stack.Screen options={{ gestureEnabled: !sending }} />
      <View style={[styles.header, narrow && styles.narrowGutters]}>
        <StationAction
          style={styles.back}
          onPress={handleBack}
          disabled={sending}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          accessibilityState={{ disabled: sending }}
        >
          <Ionicons name="arrow-back" size={22} color={sending ? Colors.textFaint : Colors.text} aria-hidden />
        </StationAction>
        <Text style={styles.screenLabel}>Escríbenos</Text>
      </View>

      {submission.status === 'sent' ? (
        <ScrollView contentContainerStyle={[styles.receiptScroll, { paddingBottom: insets.bottom + Spacing.lg }]}>
          <Animated.View
            entering={reduceMotion ? undefined : RECEIPT_ENTRANCE}
            style={styles.receipt}
          >
            <ConversationMark received />
            <Text
              ref={receiptRef}
              accessible
              accessibilityRole="header"
              onLayout={() => {
                if (receiptRef.current) AccessibilityInfo.sendAccessibilityEvent(receiptRef.current, 'focus');
              }}
              style={[styles.title, styles.receiptTitle]}
            >
              Mensaje recibido
            </Text>
            <Text style={styles.receiptBody}>Gracias por tomarte el tiempo de escribirle al equipo de La Voz de la Verdad.</Text>
            <SubmissionCode code={submission.deletionCode} />
            <StationAction style={[styles.action, styles.actionPrimary, styles.receiptAction]} darkFocus onPress={handleBack} accessibilityRole="button">
              <Text style={styles.primaryText}>Volver a Estación</Text>
            </StationAction>
            <StationAction style={styles.secondaryAction} onPress={resetForm} accessibilityRole="button">
              <Text style={styles.linkText}>Escribir otro mensaje</Text>
            </StationAction>
          </Animated.View>
        </ScrollView>
      ) : store?.feedback && !sending ? (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.lg }]}>
          <StoreUpdateNotice update={store.update} feedback />
        </ScrollView>
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, narrow && styles.narrowGutters, { paddingBottom: insets.bottom + Spacing.lg }]}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        >
          <View style={styles.intro}>
            <View style={styles.introText}>
              <Text accessibilityRole="header" style={styles.title}>Queremos escucharte</Text>
              <Text style={styles.body}>Solo el equipo de la emisora leerá tu mensaje. Envía datos propios y evita incluir datos sensibles.</Text>
            </View>
            {!singleColumn && <ConversationMark />}
          </View>

          {draft ? (
            <>
              <View style={styles.group}>
                <Text accessibilityRole="header" style={styles.label}>¿Sobre qué nos escribes?</Text>
                <View accessibilityRole="radiogroup" accessibilityLabel="Motivo" style={styles.categories}>
                  {CATEGORY_ROWS.map((row) => (
                    <View key={row[0]} style={[styles.categoryRow, singleColumn && styles.categoryColumn]}>
                      {row.map((category) => {
                        const selected = draft.categoria === category;
                        return (
                          <StationAction
                            key={category}
                            style={[
                              styles.category,
                              narrow && styles.categoryTight,
                              singleColumn && styles.categoryFullWidth,
                              selected && styles.categorySelected,
                            ]}
                            disabled={sending}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: selected, disabled: sending }}
                            onPress={() => {
                              if (selected) return;
                              tick();
                              updateDraft({ categoria: category });
                            }}
                          >
                            <Ionicons name={CATEGORY_DETAILS[category].icon} size={19} color={selected ? Colors.signalLight : Colors.textMuted} aria-hidden />
                            <Text style={[styles.categoryText, selected && styles.categoryTextSelected]}>{FEEDBACK_CATEGORY_LABELS[category]}</Text>
                            {selected && <Ionicons name="checkmark" size={16} color={Colors.signalLight} aria-hidden />}
                          </StationAction>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </View>

              <View style={styles.group}>
                <Text style={styles.label}>Tu mensaje</Text>
                <View style={[styles.inputSurface, styles.messageFrame, focusedField === 'mensaje' && styles.inputFocused, messageError && styles.inputError]}>
                  <TextInput
                    {...INPUT_PROPS}
                    ref={messageRef}
                    accessibilityLabel="Tu mensaje"
                    accessibilityHint={messageError ?? `${CATEGORY_DETAILS[draft.categoria].prompt} De ${FEEDBACK_MIN_MENSAJE} a ${FEEDBACK_LIMITS.mensaje} caracteres.`}
                    style={[styles.messageInput, { height: 116 * Math.min(fontScale, 1.5) }]}
                    placeholder={CATEGORY_DETAILS[draft.categoria].prompt}
                    value={draft.mensaje}
                    onChangeText={(mensaje) => updateDraft({ mensaje })}
                    onFocus={() => setFocusedField('mensaje')}
                    onBlur={() => {
                      setFocusedField(null);
                      if (draftRef.current?.mensaje.trim()) setValidateMessage(true);
                    }}
                    multiline
                    textAlignVertical="top"
                    maxLength={FEEDBACK_LIMITS.mensaje}
                    editable={!sending}
                  />
                </View>
                {messageError && <Text accessibilityLiveRegion="polite" style={styles.errorText}>{messageError}</Text>}
                {!messageError && (remaining <= 80 || focusedField === 'mensaje') && (
                  <Text style={styles.counter}>
                    {remaining <= 80 ? `Quedan ${remaining} caracteres` : `Hasta ${FEEDBACK_LIMITS.mensaje} caracteres`}
                  </Text>
                )}
              </View>

              <View style={styles.contactGroup}>
                <StationAction
                  style={styles.contactToggle}
                  onPress={() => {
                    tick();
                    updateDraft({ includeContact: !draft.includeContact });
                  }}
                  disabled={sending}
                  accessibilityRole="button"
                  accessibilityLabel="Añadir datos de contacto"
                  accessibilityState={{ expanded: draft.includeContact, disabled: sending }}
                  accessibilityHint={draft.includeContact ? 'Al cerrar, tus datos quedan fuera del envío' : 'Puedes enviar tu mensaje de forma anónima'}
                >
                  <Ionicons name="person-outline" size={20} color={Colors.signalLight} aria-hidden />
                  <View style={styles.contactLabel}>
                    <Text style={styles.label}>Añadir datos de contacto</Text>
                    <Text style={styles.caption}>{draft.includeContact ? 'Datos opcionales' : 'Puedes escribir de forma anónima.'}</Text>
                  </View>
                  <Ionicons name={draft.includeContact ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textMuted} aria-hidden />
                </StationAction>
                {draft.includeContact && (
                  <View style={styles.contactFields}>
                    <Text style={styles.caption}>Deja tu correo o teléfono si quieres que podamos responderte. Al cerrar esta sección, los datos que añadiste aquí quedan fuera del envío.</Text>
                    <View style={styles.group}>
                      <Text style={styles.label}>Nombre</Text>
                      <TextInput
                        {...INPUT_PROPS}
                        accessibilityLabel="Nombre, opcional"
                        style={[styles.inputSurface, styles.input, focusedField === 'nombre' && styles.inputFocused]}
                        value={draft.nombre}
                        onChangeText={(nombre) => updateDraft({ nombre })}
                        onFocus={() => setFocusedField('nombre')}
                        onBlur={() => setFocusedField(null)}
                        maxLength={FEEDBACK_LIMITS.nombre}
                        editable={!sending}
                        autoComplete="name"
                        autoCapitalize="words"
                        submitBehavior="submit"
                        returnKeyType="next"
                        onSubmitEditing={() => contactRef.current?.focus()}
                      />
                    </View>
                    <View style={styles.group}>
                      <Text style={styles.label}>Correo o teléfono</Text>
                      <TextInput
                        {...INPUT_PROPS}
                        ref={contactRef}
                        accessibilityLabel="Correo o teléfono, opcional"
                        style={[styles.inputSurface, styles.input, focusedField === 'contacto' && styles.inputFocused]}
                        value={draft.contacto}
                        onChangeText={(contacto) => updateDraft({ contacto })}
                        onFocus={() => setFocusedField('contacto')}
                        onBlur={() => setFocusedField(null)}
                        maxLength={FEEDBACK_LIMITS.contacto}
                        editable={!sending}
                        autoComplete="email"
                        autoCapitalize="none"
                        keyboardType="email-address"
                        returnKeyType="done"
                      />
                    </View>
                  </View>
                )}
              </View>

              <View style={styles.footer}>
                <View>
                  <StationAction
                    style={styles.consent}
                    onPress={() => {
                      tick();
                      setAcceptsDataTreatment(!acceptsDataTreatment);
                    }}
                    disabled={sending}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`${CONSENT_TEXT} Conozco la ${POLICY_LABEL}.`}
                    accessibilityState={{ checked: acceptsDataTreatment, disabled: sending }}
                  >
                    <View style={[styles.checkbox, acceptsDataTreatment && styles.checkboxChecked, consentError && styles.inputError]}>
                      {acceptsDataTreatment && <Ionicons name="checkmark" size={16} color={Colors.textOnSignal} aria-hidden />}
                    </View>
                    <Text style={styles.legalText}>{CONSENT_TEXT}</Text>
                  </StationAction>
                  <StationAction
                    style={styles.policy}
                    onPress={() => openExternalUrl(legalUrl('data-treatment'))}
                    accessibilityRole="link"
                    accessibilityLabel="Política de tratamiento de datos"
                    accessibilityHint="Se abre en el navegador"
                  >
                    <Text style={[styles.legalText, styles.policyText]}>
                      Conozco la <Text style={styles.policyLink}>{POLICY_LABEL}</Text>.
                    </Text>
                    <Ionicons name="open-outline" size={16} color={Colors.signalLight} aria-hidden />
                  </StationAction>
                  {consentError && (
                    <Text accessibilityLiveRegion="polite" onLayout={messageError ? undefined : showFooter} style={styles.errorText}>
                      {CONSENT_ERROR}
                    </Text>
                  )}
                </View>

                {submission.status === 'failed' && (
                  <View style={styles.failure} accessibilityRole="alert" accessibilityLiveRegion="polite" onLayout={showFooter}>
                    <Ionicons name="alert-circle-outline" size={20} color={Colors.dangerText} aria-hidden />
                    <View style={styles.failureText}>
                      <Text style={styles.label}>No pudimos confirmar el envío</Text>
                      <Text style={styles.caption}>{submission.detail} Tu mensaje sigue aquí.</Text>
                    </View>
                  </View>
                )}

                <StationAction
                  style={[styles.action, sending ? styles.actionSending : styles.actionPrimary]}
                  darkFocus={!sending}
                  disabled={sending}
                  accessibilityRole="button"
                  accessibilityState={{ busy: sending, disabled: sending }}
                  onPress={() => void handleSubmit()}
                >
                  {sending
                    ? <ActivityIndicator color={Colors.signalLight} aria-hidden />
                    : <Ionicons name="send-outline" size={19} color={Colors.textOnSignal} aria-hidden />}
                  <Text accessibilityLiveRegion="polite" style={sending ? styles.sendingText : styles.primaryText}>
                    {sending ? 'Enviando mensaje…' : submission.status === 'failed' ? 'Reintentar envío' : 'Enviar mensaje'}
                  </Text>
                </StationAction>
              </View>
            </>
          ) : (
            <ActivityIndicator color={Colors.signalLight} accessibilityLabel="Cargando borrador" />
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xs,
  },
  back: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.sm },
  screenLabel: { ...Typography.monoLarge, flexShrink: 1, color: Colors.textMuted, textTransform: 'uppercase' },
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    gap: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  narrowGutters: { paddingHorizontal: Spacing.md },
  intro: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingBottom: Spacing.xs },
  introText: { flex: 1, gap: Spacing.sm },
  title: { fontFamily: Fonts.displayBold, fontSize: 38, lineHeight: 42, letterSpacing: -1.1, color: Colors.text },
  body: { ...Typography.body, color: Colors.textMuted },
  mark: { width: 96, height: 88, flexShrink: 0 },
  markEcho: { position: 'absolute', top: 0, right: 0, transform: [{ scaleX: -1 }] },
  markBubble: { position: 'absolute', top: 14, left: 0 },
  markCenter: { position: 'absolute', top: 27, left: 14, width: 44, height: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  markBar: { width: 3, borderRadius: Radii.full, backgroundColor: Colors.textOnSignal },
  group: { gap: Spacing.sm },
  label: { ...Typography.bodyStrong, color: Colors.text },
  categories: { gap: Spacing.sm },
  categoryRow: { flexDirection: 'row', gap: Spacing.sm },
  categoryColumn: { flexDirection: 'column' },
  category: {
    flexGrow: 1,
    flexBasis: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.sm + Spacing.xs,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.inkElevated,
  },
  categoryTight: { paddingHorizontal: Spacing.sm, gap: Spacing.xs },
  categorySelected: { borderColor: Colors.signal, backgroundColor: Colors.inkSoft },
  categoryFullWidth: { flexBasis: 'auto' },
  categoryText: { ...Typography.captionStrong, fontSize: 15, lineHeight: 20, color: Colors.textSoft, flex: 1 },
  categoryTextSelected: { color: Colors.text },
  inputSurface: {
    backgroundColor: Colors.inkElevated,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.textAltFaint,
    paddingHorizontal: Spacing.md,
  },
  input: {
    ...Typography.body,
    color: Colors.text,
    minHeight: 48,
    paddingVertical: Spacing.sm,
  },
  inputFocused: { borderColor: Colors.signalLight },
  inputError: { borderColor: Colors.dangerText },
  messageFrame: { paddingTop: Spacing.md, paddingBottom: Spacing.sm + Spacing.xs },
  messageInput: { ...Typography.body, color: Colors.text, padding: 0 },
  counter: { ...Typography.caption, color: Colors.textMuted, textAlign: 'right' },
  contactGroup: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  contactToggle: {
    minHeight: 56,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + Spacing.xs,
  },
  contactLabel: { flex: 1, gap: 2 },
  contactFields: { gap: Spacing.md, paddingVertical: Spacing.md },
  caption: { ...Typography.caption, color: Colors.textMuted },
  footer: { gap: Spacing.md },
  consent: { minHeight: 48, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm + Spacing.xs },
  checkbox: {
    marginTop: 2,
    width: 21,
    height: 21,
    borderWidth: 1,
    borderRadius: Spacing.xs,
    borderColor: Colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: Colors.signalLight, borderColor: Colors.signalLight },
  legalText: { ...Typography.caption, fontSize: 14, lineHeight: 20, color: Colors.textSoft, flex: 1 },
  policy: { minHeight: 48, marginLeft: 33, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  policyText: { paddingVertical: Spacing.sm },
  policyLink: { color: Colors.signalLight, textDecorationLine: 'underline' },
  errorText: { ...Typography.captionStrong, color: Colors.dangerText },
  failure: { flexDirection: 'row', padding: Spacing.sm + Spacing.xs, gap: Spacing.sm, borderRadius: Radii.sm, backgroundColor: Colors.dangerMuted },
  failureText: { flex: 1, gap: Spacing.xs },
  action: {
    minHeight: 52,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + Spacing.xs,
    borderRadius: Radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  actionPrimary: { backgroundColor: Colors.signalLight },
  actionSending: { backgroundColor: Colors.inkSoft },
  primaryText: { ...Typography.bodyStrong, color: Colors.textOnSignal, flexShrink: 1, textAlign: 'center' },
  sendingText: { ...Typography.bodyStrong, color: Colors.text, flexShrink: 1, textAlign: 'center' },
  receiptScroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingTop: Spacing.xl },
  receipt: { width: '100%', maxWidth: 344, alignSelf: 'center', alignItems: 'center', gap: Spacing.md },
  receiptTitle: { textAlign: 'center' },
  receiptBody: { ...Typography.body, color: Colors.textMuted, textAlign: 'center' },
  receiptAction: { alignSelf: 'stretch', marginTop: Spacing.sm },
  secondaryAction: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: Radii.sm },
  linkText: { ...Typography.bodyStrong, color: Colors.signalLight, textAlign: 'center' },
});
