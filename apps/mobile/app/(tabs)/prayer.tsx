import { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  AccessibilityInfo,
  Keyboard,
  ScrollView,
  Share,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { BACKEND_URL } from '@/constants/api';
import { legalUrl } from '@/constants/legalDocuments';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { tick, success } from '@/lib/haptics';
import { Durations, Easings, Spring } from '@/constants/motion';
import { Entrances } from '@/constants/motion';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useDailyVerse } from '@/hooks/useDailyVerse';
import { getDeviceId } from '@/lib/device';
import { openExternalUrl } from '@/lib/externalLinks';
import { useReducedMotion } from '@/hooks/useReducedMotion';

const NAME_MAX_LENGTH = 50;
const REQUEST_MAX_LENGTH = 500;
const DRAFT_KEY = 'prayer_draft_v1';

interface PrayerFieldErrors {
  request?: string;
  consent?: string;
}

export default function PrayerScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { height: screenHeight } = useWindowDimensions();
  const [name, setName] = useState('');
  const [request, setRequest] = useState('');
  const [acceptsDataTreatment, setAcceptsDataTreatment] = useState(false);
  const [isWriting, setIsWriting] = useState(false);
  const reduceMotion = useReducedMotion();

  // The consent checkbox is a legal gate, so its state change is the one the
  // user must be certain landed. A spring pop gives the toggle a physical
  // acknowledgement instead of relying on the glyph swap alone.
  const consentScale = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) {
      consentScale.value = 1;
      return;
    }
    consentScale.value = acceptsDataTreatment
      ? withSequence(
          withTiming(0.78, { duration: Durations.instant }),
          withSpring(1.2, Spring.bouncy),
          withSpring(1, Spring.gentle)
        )
      : withTiming(0.92, { duration: Durations.fast, easing: Easing.out(Easing.ease) });
  }, [acceptsDataTreatment, consentScale, reduceMotion]);
  const consentIconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: consentScale.value }],
  }));
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<PrayerFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitPending = useRef(false);
  const verse = useDailyVerse();
  const scrollRef = useRef<ScrollView>(null);
  const requestRef = useRef<TextInput>(null);
  const formTop = useRef(0);
  const requestTop = useRef(0);
  const draftLoadedRef = useRef(false);

  // Live height: the compact layout has to follow a window resize (split
  // screen), not the size the app happened to open in.
  const isSmallScreen = screenHeight < 700;

  useEffect(() => {
    AsyncStorage.getItem(DRAFT_KEY)
      .then((raw) => {
        if (!raw) return;
        const draft = JSON.parse(raw) as { name?: string; request?: string };
        if (typeof draft.name === 'string') setName(draft.name.slice(0, NAME_MAX_LENGTH));
        if (typeof draft.request === 'string') setRequest(draft.request.slice(0, REQUEST_MAX_LENGTH));
      })
      .catch(() => {})
      .finally(() => {
        draftLoadedRef.current = true;
      });
  }, []);

  useEffect(() => {
    if (!draftLoadedRef.current || sent) return;
    const timer = setTimeout(() => {
      AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ name, request })).catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
  }, [name, request, sent]);

  const handleSubmit = useCallback(async () => {
    if (submitPending.current) return;
    setSubmitError(null);
    const trimmedName = name.trim();
    const trimmedRequest = request.trim();
    const errors: PrayerFieldErrors = {};

    if (!trimmedRequest) {
      errors.request = 'Escribe tu petición antes de enviarla.';
    } else if (trimmedRequest.length < 10) {
      errors.request = 'Cuéntanos un poco más, mínimo 10 caracteres.';
    }
    if (!acceptsDataTreatment) {
      errors.consent = 'Acepta la Política de Tratamiento de Datos para continuar.';
    }
    setFieldErrors(errors);

    if (errors.request) {
      requestRef.current?.focus();
      scrollRef.current?.scrollTo({
        y: Math.max(0, formTop.current + requestTop.current - Spacing.md),
        animated: !reduceMotion,
      });
    }
    const validationError = errors.request ?? errors.consent;
    if (validationError) {
      AccessibilityInfo.announceForAccessibilityWithOptions(validationError, { queue: true });
      return;
    }

    submitPending.current = true;
    setLoading(true);
    try {
      const deviceId = await getDeviceId();
      const res = await fetch(`${BACKEND_URL}/api/prayer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmedName, request: trimmedRequest, deviceId }),
      });

      if (res.ok) {
        Keyboard.dismiss();
        setSent(true);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
        success();
        setName('');
        setRequest('');
        setFieldErrors({});
        AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});
      } else {
        const data = await res.json().catch(() => ({}));
        setSubmitError(typeof data.error === 'string' && data.error.trim()
          ? data.error
          : 'No pudimos enviar tu petición. Intenta de nuevo.');
      }
    } catch {
      setSubmitError('Revisa tu conexión y vuelve a intentar el envío.');
    } finally {
      submitPending.current = false;
      setLoading(false);
    }
  }, [name, request, acceptsDataTreatment, reduceMotion]);

  const handleReset = () => {
    setSent(false);
    setName('');
    setRequest('');
    setFieldErrors({});
    setAcceptsDataTreatment(false);
    setSubmitError(null);
    AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <LinearGradient
        colors={[Colors.ink, Colors.inkSoft, Colors.ink]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: isSmallScreen ? Spacing.sm : Spacing.md,
            paddingBottom: isSmallScreen ? Spacing.sm : Spacing.md,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="none"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          entering={Entrances.enterBlock()}
          style={styles.header}
        >
          <ScreenHeader
            title="Oración"
            subtitle={sent ? undefined : 'Comparte tu petición con nuestro equipo.'}
          />
        </Animated.View>

        {!sent && !isWriting && (
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => { tick(); setIsWriting(true); }}
              style={styles.submitBtn}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <Ionicons name="create-outline" size={20} color={Colors.textOnSignal} />
              <Text style={styles.submitBtnText}>Escribir una petición</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => { tick(); router.push('/prayer-history'); }}
              style={styles.historyLink}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <Ionicons name="list-outline" size={18} color={Colors.accent} />
              <Text style={styles.historyLinkText}>Mis peticiones</Text>
            </TouchableOpacity>
          </View>
        )}
        {verse && !sent && !isWriting && (
          <Animated.View
            entering={FadeIn.delay(40).duration(240).easing(Easing.bezier(...Easings.enter))}
            style={styles.verseHero}
          >
            <View style={styles.verseHalo} />
            <Text style={styles.verseTextHero}>{verse.text}</Text>
            <Text style={styles.verseReferenceHero}>{verse.reference}</Text>
            <View style={styles.verseActions}>
              <TouchableOpacity
                onPress={() => {
                  tick();
                  Share.share({
                    message: `${verse.text}\n\n${verse.reference}\n\nLa Voz de la Verdad`,
                  }).catch(() => {});
                }}
                style={styles.verseActionBtn}
                activeOpacity={0.8}
                accessibilityLabel="Compartir versículo del día"
              >
                <Ionicons name="share-outline" size={18} color={Colors.signal} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  tick();
                  router.navigate({ pathname: '/', params: { bible: '1' } });
                }}
                style={styles.verseActionBtn}
                activeOpacity={0.8}
                accessibilityLabel="Abrir Biblia en En vivo"
              >
                <Ionicons name="book" size={18} color={Colors.signal} />
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}

        {sent ? (
          <Animated.View
            entering={FadeInDown.duration(Durations.slow).easing(Easing.bezier(...Easings.enter))}
            exiting={FadeOut.duration(Durations.fast).easing(Easing.bezier(...Easings.exit))}
            style={[styles.successScreen, isSmallScreen && styles.successScreenSmall]}
          >
            <View style={styles.successContent}>
              <Animated.View
                entering={ZoomIn.duration(Durations.normal).delay(120).easing(Easing.bezier(...Easings.spring))}
                style={styles.successIconWrap}
                accessible={false}
                importantForAccessibility="no-hide-descendants"
              >
                <Ionicons name="checkmark-circle" size={isSmallScreen ? 64 : 80} color={Colors.success} />
              </Animated.View>
              <Animated.Text
                entering={FadeInDown.delay(200).duration(Durations.normal).easing(Easing.bezier(...Easings.enter))}
                style={[styles.successTitle, isSmallScreen && styles.successTitleSmall]}
              >
                Tu petición fue recibida
              </Animated.Text>
              <Animated.Text
                entering={FadeInDown.delay(260).duration(Durations.normal).easing(Easing.bezier(...Easings.enter))}
                style={[styles.successText, isSmallScreen && styles.successTextSmall]}
              >
                Estaremos orando por ti.
              </Animated.Text>
              <Animated.View
                entering={FadeIn.delay(340).duration(Durations.normal)}
                style={styles.successActions}
              >
                <TouchableOpacity onPress={handleReset} style={styles.resetBtn} activeOpacity={0.8}>
                  <Text style={styles.resetBtnText}>Enviar otra petición</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => router.push('/prayer-history')} style={styles.viewHistoryBtn} activeOpacity={0.8}>
                  <Ionicons name="list-outline" size={14} color={Colors.accent} />
                  <Text style={styles.viewHistoryBtnText}>Ver mis peticiones</Text>
                </TouchableOpacity>
              </Animated.View>
            </View>
          </Animated.View>
        ) : isWriting ? (
          <View style={styles.form} onLayout={(event) => { formTop.current = event.nativeEvent.layout.y; }}>
            <View style={styles.field}>
              <Text style={[styles.label, isSmallScreen && styles.labelSmall]}>Nombre (opcional)</Text>
              <TextInput
                style={[styles.input, isSmallScreen && styles.inputSmall]}
                keyboardAppearance="dark"
                value={name}
                onChangeText={setName}
                maxLength={NAME_MAX_LENGTH}
                editable={!loading}
                accessibilityLabel="Nombre, opcional"
                autoComplete="name"
                returnKeyType="next"
                onSubmitEditing={() => requestRef.current?.focus()}
              />
            </View>

            <View style={styles.field} onLayout={(event) => { requestTop.current = event.nativeEvent.layout.y; }}>
              <Text style={[styles.label, isSmallScreen && styles.labelSmall]}>Petición (obligatoria)</Text>
              <TextInput
                ref={requestRef}
                style={[
                  styles.input,
                  styles.textarea,
                  isSmallScreen && styles.textareaSmall,
                  fieldErrors.request && styles.inputError,
                ]}
                placeholder="Escribe tu petición de oración..."
                placeholderTextColor={Colors.textMuted}
                keyboardAppearance="dark"
                value={request}
                onChangeText={(value) => {
                  setRequest(value);
                  if (fieldErrors.request) setFieldErrors((prev) => ({ ...prev, request: undefined }));
                }}
                multiline
                numberOfLines={isSmallScreen ? 3 : 4}
                textAlignVertical="top"
                maxLength={REQUEST_MAX_LENGTH}
                editable={!loading}
                accessibilityLabel="Petición de oración, obligatoria"
                accessibilityHint={fieldErrors.request ?? 'Escribe al menos 10 caracteres.'}
              />
              {fieldErrors.request && <Text style={styles.errorText}>{fieldErrors.request}</Text>}
              <Text style={styles.charCounter}>
                {request.length}/{REQUEST_MAX_LENGTH}
              </Text>
              <View style={styles.sensitiveNotice}>
                <Ionicons
                  name="information-circle-outline"
                  size={14}
                  color={Colors.info}
                  style={styles.sensitiveIcon}
                />
                <Text style={styles.sensitiveWarning}>
                  Evita incluir datos personales sensibles (salud, situación familiar o económica) o información de otras personas que no sea necesaria para tu petición.
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => {
                setAcceptsDataTreatment((prev) => !prev);
                if (fieldErrors.consent) setFieldErrors((prev) => ({ ...prev, consent: undefined }));
              }}
              style={styles.consentRow}
              activeOpacity={0.8}
              disabled={loading}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: acceptsDataTreatment, disabled: loading }}
              accessibilityLabel="Acepto la Política de Tratamiento de Datos Personales, obligatorio"
              accessibilityHint={fieldErrors.consent}
            >
              <View
              style={styles.consentIconWrap}
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            >
              <Animated.View style={consentIconStyle}>
                <Ionicons
                  name={acceptsDataTreatment ? 'checkmark-circle' : 'ellipse-outline'}
                  size={20}
                  color={acceptsDataTreatment ? Colors.success : Colors.textAltFaint}
                />
              </Animated.View>
            </View>
            <Text style={styles.consentText}>
                He leído y acepto la Política de Tratamiento de Datos Personales y autorizo el tratamiento
                de mis datos para gestionar esta petición de oración. (Obligatorio)
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => openExternalUrl(legalUrl('data-treatment'))}
              style={styles.policyLink}
              accessibilityRole="link"
            >
              <Text style={styles.consentLink}>Leer la Política de Tratamiento de Datos</Text>
            </TouchableOpacity>
            {fieldErrors.consent && (
              <Text style={styles.errorText}>
                {fieldErrors.consent}
              </Text>
            )}

            {submitError && (
              <Text style={styles.errorText} accessibilityRole="alert" accessibilityLiveRegion="polite">
                {submitError}
              </Text>
            )}

            <TouchableOpacity
              onPress={handleSubmit}
              disabled={loading}
              style={[styles.submitBtn, loading && styles.submitBtnDisabled, isSmallScreen && styles.submitBtnSmall]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={loading ? 'Enviando petición' : 'Enviar petición'}
              accessibilityState={{ disabled: loading, busy: loading }}
              accessibilityHint="Envía tu petición al equipo de intercesión"
            >
              {loading ? (
                <ActivityIndicator size="small" color={Colors.textOnSignal} />
              ) : (
                <>
                  <Ionicons name="send" size={isSmallScreen ? 14 : 16} color={Colors.textOnSignal} />
                  <Text style={[styles.submitBtnText, isSmallScreen && styles.submitBtnTextSmall]}>
                    Enviar petición
                  </Text>
                </>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                Keyboard.dismiss();
                setIsWriting(false);
                scrollRef.current?.scrollTo({ y: 0, animated: false });
              }}
              disabled={loading}
              style={styles.historyLink}
              accessibilityRole="button"
            >
              <Text style={styles.historyLinkText}>Volver a Oración</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.backgroundAlt },
  scroll: { paddingHorizontal: Spacing.lg, gap: Spacing.lg, flexGrow: 1 },
  header: { marginBottom: Spacing.xs },
  form: { gap: 16 },
  field: { gap: Spacing.xs },
  label: { ...Typography.bodyStrong, color: Colors.textAlt, fontSize: 13 },
  labelSmall: { fontSize: 12, lineHeight: 18 },
  input: {
    ...Typography.body,
    backgroundColor: Colors.surfaceSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
    color: Colors.textSoft,
  },
  inputSmall: {
    paddingVertical: 10,
    minHeight: 48,
    fontSize: 13,
  },
  inputError: {
    borderColor: Colors.danger,
  },
  errorText: {
    ...Typography.caption,
    color: Colors.dangerText,
    marginTop: 4,
  },
  charCounter: {
    ...Typography.caption,
    color: Colors.textAltFaint,
    fontSize: 13,
    lineHeight: 15,
    alignSelf: 'flex-end',
    marginTop: 4,
  },
  sensitiveNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 6,
  },
  sensitiveIcon: { marginTop: 2 },
  sensitiveWarning: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  textarea: {
    minHeight: 100,
    paddingTop: 12,
  },
  textareaSmall: {
    minHeight: 72,
    paddingTop: 10,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: Spacing.xs,
    minHeight: 48,
  },
  consentIconWrap: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentText: {
    ...Typography.caption,
    flex: 1,
    color: Colors.textMuted,
    lineHeight: 17,
  },
  consentLink: {
    ...Typography.captionStrong,
    color: Colors.accent,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  policyLink: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  submitBtn: {
    backgroundColor: Colors.signalFill,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: Spacing.md,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnSmall: {
    paddingVertical: 12,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitBtnText: { ...Typography.bodyStrong, color: Colors.textOnSignal, flexShrink: 1 },
  submitBtnTextSmall: { fontSize: 13 },
  verseHero: {
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    marginVertical: Spacing.sm,
    position: 'relative',
  },
  verseHalo: {
    ...StyleSheet.absoluteFill,
    borderRadius: Radii.xl,
    backgroundColor: Colors.signalGlow,
    zIndex: -1,
  },
  verseTextHero: {
    ...Typography.message,
    color: Colors.textSoft,
    textAlign: 'center',
    fontSize: 24,
    lineHeight: 34,
  },
  verseReferenceHero: {
    ...Typography.caption,
    color: Colors.signalLight,
    textAlign: 'center',
    marginTop: Spacing.xs,
    fontWeight: '600' as const,
  },
  verseActions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.md,
  },
  verseActionBtn: {
    width: 48,
    height: 48,
    borderRadius: Radii.full,
    backgroundColor: Colors.surfaceSoft,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    alignItems: 'center',
    justifyContent: 'center',
  },

  successActions: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  successCardSmall: {
    padding: 16,
    gap: 8,
  },
  successScreen: {
    flex: 1,
    backgroundColor: Colors.backgroundAlt,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xl,
  },
  successScreenSmall: {
    paddingTop: Spacing.lg,
  },
  successContent: {
    alignItems: 'center',
    gap: Spacing.md,
  },
  successIconWrap: {
    width: 80,
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: { ...Typography.screenTitle, color: Colors.text, fontSize: 24, lineHeight: 32 },
  successTitleSmall: { fontSize: 20, lineHeight: 28 },
  successText: { ...Typography.body, color: Colors.textAlt, textAlign: 'center', fontSize: 16, lineHeight: 24 },
  successTextSmall: { fontSize: 14, lineHeight: 20 },
  headerActions: { gap: Spacing.xs },
  historyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  historyLinkText: { ...Typography.bodyStrong, color: Colors.signalLight, flexShrink: 1 },
  resetBtn: {
    marginTop: 8,
    backgroundColor: Colors.surface,
    borderRadius: 10,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  resetBtnText: { ...Typography.captionStrong, color: Colors.textSoft, fontSize: 13 },
  viewHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.signalSoft,
    borderRadius: 10,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  viewHistoryBtnText: { ...Typography.captionStrong, color: Colors.accent, fontSize: 13 },
});
