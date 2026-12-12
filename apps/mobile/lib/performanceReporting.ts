import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import { setPerfReporter, type PerfMetric } from './perf';

const SESSION_SAMPLE_RATE = 0.05;
const dsn = process.env.EXPO_PUBLIC_PERFORMANCE_SENTRY_DSN;
const environment = process.env.EXPO_PUBLIC_PERFORMANCE_ENV;

export function installPerformanceReporting(): void {
  if (__DEV__ || Platform.OS === 'web' || !dsn ||
    (environment !== 'staging' && environment !== 'production') ||
    Math.random() >= SESSION_SAMPLE_RATE) return;

  const sdk = import('@sentry/react-native').then((sentry) => {
    sentry.init({
      dsn,
      environment,
      defaultIntegrations: false,
      enableNative: false,
      enableAutoSessionTracking: false,
      sendDefaultPii: false,
      sendClientReports: false,
      sampleRate: 0,
    });
    return sentry.metrics;
  }).catch(() => null);

  const attributes = {
    platform: Platform.OS,
    app_version: Constants.expoConfig?.version ?? 'unknown',
    update_id: Updates.updateId ?? 'embedded',
  };
  setPerfReporter(({ name, durationMs, outcome, trigger }: PerfMetric) => {
    void sdk.then((metrics) => metrics?.distribution(`radio.mobile.${name}`, durationMs, {
      unit: 'millisecond',
      attributes: {
        ...attributes,
        ...(outcome && { outcome }),
        ...(trigger && { trigger }),
      },
    })).catch(() => {
      // Metrics are optional and must never interrupt the app.
    });
  });
}
