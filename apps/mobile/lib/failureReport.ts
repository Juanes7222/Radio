import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { updateId } from 'expo-updates';
import { Alert, Platform } from 'react-native';
import { isDiagnosticError, parseDiagnosticReport, type DiagnosticReport } from '@radio/types';
import { privacyRequest } from './privacyRequest';
import { readBundleFrames } from './telemetry';

const DRAFT_KEY = '@radio/pendingFailureReport';
const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type GlobalErrorHandler = (error: unknown, isFatal?: boolean) => void;

interface ErrorUtilsLike {
  getGlobalHandler: () => GlobalErrorHandler;
  setGlobalHandler: (handler: GlobalErrorHandler) => void;
}

declare global {
  var __failureReportHandlerInstalled: boolean | undefined;
}

export function createFailureReport(error: unknown): DiagnosticReport | null {
  const name = error instanceof Error ? error.name : null;
  const nativeBuild = Platform.OS === 'android' ? Constants.platform?.android?.versionCode : Constants.platform?.ios?.buildNumber;
  const buildVersion = nativeBuild != null ? String(nativeBuild) : null;
  return parseDiagnosticReport({
    // A receipt identifies one delivery attempt sequence, not a device or an authorization.
    id: Array.from({ length: 3 }, () => Math.random().toString(36).slice(2).padEnd(12, '0').slice(0, 12)).join(''),
    category: isDiagnosticError(name) ? name : 'Error',
    platform: Platform.OS,
    appVersion: Constants.expoConfig?.version ?? '0.0.0',
    buildVersion: buildVersion && /^\d{1,8}(?:\.\d{1,8}){0,2}$/.test(buildVersion) ? buildVersion : null,
    updateId: updateId?.toLowerCase() ?? null,
    frames: readBundleFrames(error instanceof Error ? error.stack : null),
  });
}

/** Keeps one local draft and leaves React Native in charge of the crash. */
export function installErrorReporting(): void {
  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (!errorUtils || globalThis.__failureReportHandlerInstalled) return;

  const previousHandler = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error, isFatal) => {
    try {
      const report = createFailureReport(error);
      if (report) {
        void AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ report, savedAt: Date.now() })).catch(() => {});
      }
    } catch {
      // Diagnostics must never interrupt the default crash handler.
    } finally {
      previousHandler(error, isFatal);
    }
  });
  globalThis.__failureReportHandlerInstalled = true;
}

export function clearFailureReport(): Promise<void> {
  return AsyncStorage.removeItem(DRAFT_KEY);
}

let lastOfferedId: string | null = null;

export async function offerPendingFailureReport(isActive: () => boolean): Promise<void> {
  const raw = await AsyncStorage.getItem(DRAFT_KEY);
  if (!raw || !isActive()) return;

  let draft: { report?: unknown; savedAt?: unknown } | null;
  try {
    draft = JSON.parse(raw) as typeof draft;
  } catch {
    await clearFailureReport();
    return;
  }
  const report = parseDiagnosticReport(draft?.report);
  const savedAt = draft?.savedAt;
  if (!report || typeof savedAt !== 'number' || !Number.isFinite(savedAt) || savedAt <= Date.now() - DRAFT_MAX_AGE_MS) {
    await clearFailureReport();
    return;
  }
  if (lastOfferedId === report.id) return;
  lastOfferedId = report.id;

  function removeDraft(): void {
    void AsyncStorage.getItem(DRAFT_KEY).then((current) => {
      if (current === raw) return clearFailureReport();
    }).catch(() => {});
  }

  confirmFailureReport(report, {
    title: 'Informe del último fallo',
    discard: removeDraft,
    sent: removeDraft,
  });
}

interface ReportActions {
  title?: string;
  discard?: () => void;
  sent: () => void;
  sending?: (value: boolean) => void;
}

export function confirmFailureReport(report: DiagnosticReport, actions: ReportActions): void {
  const bundle = report.frames.map(({ line, column }) => `${line}:${column}`).join(', ');
  const preview = [
    `Tipo de fallo · ${report.category}`,
    `Versión ${report.appVersion} · ${report.platform === 'android' ? 'Android' : 'iOS'}`,
    report.buildVersion ? `Compilación · ${report.buildVersion}` : null,
    report.updateId ? `Actualización · ${report.updateId}` : null,
    bundle ? `Posiciones en el código (línea y columna) · ${bundle}` : null,
    'El informe lleva un código aleatorio para evitar duplicados.',
    '\nAl enviar, confirmas que tienes 18 años o más y autorizas compartir este informe.',
  ].filter(Boolean).join('\n');

  Alert.alert(actions.title ?? 'Revisa el informe del fallo', preview, [
    { text: actions.discard ? 'Descartar' : 'Cancelar', style: 'cancel', onPress: actions.discard },
    { text: 'Enviar informe', onPress: () => { void sendFailureReport(report, actions); } },
  ]);
}

async function sendFailureReport(report: DiagnosticReport, actions: ReportActions): Promise<void> {
  actions.sending?.(true);
  try {
    const response = await privacyRequest('/telemetry/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report, consent: true, adult: true }),
    });
    if (!response.ok) throw new Error('Failure report rejected');
    actions.sent();
    Alert.alert('Informe enviado', 'El equipo de la app recibió los datos del fallo.');
  } catch {
    Alert.alert('No se pudo enviar el informe', 'Comprueba tu conexión o inténtalo más tarde.', [
      { text: 'Cerrar', style: 'cancel' },
      { text: 'Revisar informe', onPress: () => confirmFailureReport(report, actions) },
    ]);
  } finally {
    actions.sending?.(false);
  }
}
