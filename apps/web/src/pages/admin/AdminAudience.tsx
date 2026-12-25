import { usePanelPreference } from '@/hooks/usePanelPreference';
import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, Bug, RefreshCw, TrendingUp, UserPlus, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ResponsiveTable } from '@/components/admin/ResponsiveTable';
import StatCard from '@/components/admin/StatCard';
import { useAdminApi } from '@/hooks/useAdminApi';
import { formatDateTime, timeAgo } from '@/lib/format';
import type {
  TelemetryErrorStatus,
  TelemetryPlatform,
  TelemetryRecentError,
  TelemetryRetentionRate,
  TelemetrySnapshot,
} from '@radio/types';

const WINDOW_OPTIONS = [
  { value: '7', label: 'Últimos 7 días' },
  { value: '30', label: 'Últimos 30 días' },
  { value: '90', label: 'Últimos 90 días' },
];

const RETENTION_READINGS = [
  { key: 'd1', label: 'Día 1' },
  { key: 'd7', label: 'Día 7' },
  { key: 'd30', label: 'Día 30' },
] as const;

const ERROR_STATUS_OPTIONS: { value: TelemetryErrorStatus; label: string }[] = [
  { value: 'open', label: 'Abiertos' },
  { value: 'resolved', label: 'Resueltos' },
  { value: 'all', label: 'Todos' },
];

const ERROR_STATUS_DESCRIPTIONS: Record<TelemetryErrorStatus, string> = {
  open: 'Sin resolver',
  resolved: 'Resueltos',
  all: 'Todos los estados',
};

const ALL_VALUES = 'all';

const USAGE_CHART_CONFIG = {
  devices: { label: 'Dispositivos activos', color: 'hsl(var(--primary))' },
} satisfies ChartConfig;

const DAY_LABEL_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  day: '2-digit',
  month: 'short',
  timeZone: 'UTC',
});

/** Station day keys are calendar dates, so they are rendered in UTC. */
function formatDay(day: string): string {
  return DAY_LABEL_FORMATTER.format(new Date(`${day}T00:00:00Z`));
}

function formatRate(rate: number | null): string {
  return rate === null ? '—' : `${rate}%`;
}

function formatPlatform(platform: string): string {
  if (platform === 'android') return 'Android';
  if (platform === 'ios') return 'iOS';
  return platform;
}

function RetentionReading({ label, rate }: { label: string; rate: TelemetryRetentionRate }) {
  const width = rate.rate === null ? 0 : Math.min(100, Math.max(0, rate.rate));

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className="font-mono text-2xl font-semibold tabular-nums">{formatRate(rate.rate)}</p>
      </div>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-sunken">
        <div className="h-full rounded-full bg-primary" style={{ width: `${width}%` }} />
      </div>
      <p className="text-xs text-faint">
        {rate.eligible === 0
          ? 'Aún sin cohorte elegible'
          : `${rate.retained} de ${rate.eligible} dispositivos volvieron`}
      </p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, index) => (
          <div key={index} className="h-28 animate-pulse rounded-xl bg-sunken" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl bg-sunken" />
      <div className="h-72 animate-pulse rounded-xl bg-sunken" />
    </div>
  );
}

/**
 * Usage of the mobile app: daily active devices, retention cohorts and the
 * failures the app reported. The backend computes every figure on the station
 * day, so the panel does not re-derive or re-bucket anything.
 */
export default function AdminAudience() {
  const { getTelemetry, setTelemetryErrorResolved } = useAdminApi();

  const [windowDays, setWindowDays] = usePanelPreference<string>('audience.period', '30',
    (value): value is string => WINDOW_OPTIONS.some(option => option.value === value));
  const [platform, setPlatform] = usePanelPreference<TelemetryPlatform | typeof ALL_VALUES>('audience.platform', ALL_VALUES,
    (value): value is TelemetryPlatform | typeof ALL_VALUES => value === 'android' || value === 'ios' || value === ALL_VALUES);
  const [appVersion, setAppVersion] = useState(ALL_VALUES);
  const [errorStatus, setErrorStatus] = usePanelPreference<TelemetryErrorStatus>('audience.status', 'open',
    (value): value is TelemetryErrorStatus => ERROR_STATUS_OPTIONS.some(option => option.value === value));
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [snapshot, setSnapshot] = useState<TelemetrySnapshot | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requestKey = `${windowDays}|${platform}|${appVersion}|${errorStatus}|${refreshToken}`;
  const loading = loadedKey !== requestKey;
  const days = Number(windowDays);
  /**
   * Only a snapshot of the selected window is rendered. Keeping the previous
   * answer while the new one loads would show a 30 day series under a 90 day
   * label, which is worse than a skeleton.
   */
  const current = !loading && snapshot !== null && snapshot.windowDays === days ? snapshot : null;

  useEffect(() => {
    let cancelled = false;
    const key = requestKey;

    getTelemetry(days, {
      ...(platform === ALL_VALUES ? {} : { platform }),
      ...(appVersion === ALL_VALUES ? {} : { appVersion }),
      status: errorStatus,
    })
      .then((data) => {
        if (cancelled) return;
        setSnapshot(data);
        setError(null);
        setLoadedKey(key);
      })
      .catch(() => {
        if (cancelled) return;
        setSnapshot(null);
        setError('No se pudo leer la telemetría. Revisa la conexión con el backend e inténtalo de nuevo.');
        setLoadedKey(key);
      });

    return () => {
      cancelled = true;
    };
  }, [getTelemetry, days, platform, appVersion, errorStatus, requestKey]);

  const handleToggleResolved = useCallback(
    async (row: TelemetryRecentError) => {
      const resolved = row.resolvedAt === null;
      setResolvingId(row.id);

      try {
        await setTelemetryErrorResolved(row.id, resolved);
        toast.success(resolved ? 'Fallo marcado como resuelto.' : 'Fallo reabierto.');
        setRefreshToken((current) => current + 1);
      } catch {
        toast.error('No se pudo actualizar el fallo. Inténtalo de nuevo.');
      } finally {
        setResolvingId(null);
      }
    },
    [setTelemetryErrorResolved]
  );

  const errorFilterSummary = [
    platform === ALL_VALUES ? null : formatPlatform(platform),
    appVersion === ALL_VALUES ? null : `v${appVersion}`,
  ]
    .filter((value): value is string => value !== null)
    .join(' · ');

  const errorCountDescription =
    errorFilterSummary === ''
      ? ERROR_STATUS_DESCRIPTIONS[errorStatus]
      : `${ERROR_STATUS_DESCRIPTIONS[errorStatus]} · ${errorFilterSummary}`;

  const hasActivity = current?.dailyActive.some((point) => point.devices > 0) ?? false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Uso de la app</h1>
          <p className="mt-0.5 max-w-[65ch] text-sm text-muted-foreground">
            Actividad diaria, retención y fallos que reporta la app móvil. Cada cifra se calcula
            con la hora de Bogotá.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={windowDays} onValueChange={setWindowDays}>
            <SelectTrigger className="w-44" aria-label="Período de la telemetría">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WINDOW_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshToken((current) => current + 1)}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
        </div>
      </div>

      {error !== null ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 py-8">
            <p className="text-sm text-destructive">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRefreshToken((current) => current + 1)}
              disabled={loading}
            >
              Reintentar
            </Button>
          </CardContent>
        </Card>
      ) : current === null ? (
        <LoadingState />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Activos hoy"
              value={current.activeToday}
              icon={Users}
              tone="primary"
              description={`Hasta ${formatDay(current.stationDay)}`}
            />
            <StatCard
              title="Dispositivos nuevos"
              value={current.retention.cohort}
              icon={UserPlus}
              description={`Primera actividad en ${current.windowDays} días`}
            />
            <StatCard
              title="Fallos únicos"
              value={current.errors.unique}
              icon={Bug}
              description={errorCountDescription}
            />
            <StatCard
              title="Avisos de fallo"
              value={current.errors.occurrences}
              icon={AlertTriangle}
              description={errorCountDescription}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="h-4 w-4 text-primary" />
                Retención por cohorte
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
                {RETENTION_READINGS.map((reading) => (
                  <RetentionReading
                    key={reading.key}
                    label={reading.label}
                    rate={current.retention[reading.key]}
                  />
                ))}
              </div>
              <p className="mt-4 text-xs text-faint">
                Solo cuenta dispositivos cuya primera actividad cae dentro del período. Una cohorte
                demasiado reciente queda vacía hasta que cumple los días.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-primary" />
                Actividad diaria
                <Badge variant="secondary">{current.windowDays} días</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!hasActivity ? (
                <div className="space-y-1 py-10 text-center">
                  <p className="text-sm text-muted-foreground">Todavía no hay actividad registrada.</p>
                  <p className="text-xs text-faint">
                    La app envía un aviso al abrirse por primera vez en el día de estación.
                  </p>
                </div>
              ) : (
                <ChartContainer config={USAGE_CHART_CONFIG} className="aspect-auto h-72 w-full">
                  <BarChart
                    data={current.dailyActive}
                    margin={{ left: 0, right: 0, top: 8, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="day"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                      minTickGap={24}
                      tickFormatter={(value: string) => formatDay(value)}
                    />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
                    <ChartTooltip
                      cursor={false}
                      content={
                        <ChartTooltipContent
                          labelFormatter={(label) => formatDay(String(label))}
                        />
                      }
                    />
                    <Bar dataKey="devices" fill="var(--color-devices)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Bug className="h-4 w-4 text-primary" />
                Fallos reportados
                {current.errors.recent.length > 0 && (
                  <Badge variant="secondary">{current.errors.unique} únicos</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-faint">Plataforma</span>
                  <Select
                    value={platform}
                    onValueChange={(value) =>
                      setPlatform(value as TelemetryPlatform | typeof ALL_VALUES)
                    }
                  >
                    <SelectTrigger className="w-40" aria-label="Filtrar fallos por plataforma">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_VALUES}>Todas</SelectItem>
                      {current.errors.platforms.map((value) => (
                        <SelectItem key={value} value={value}>
                          {formatPlatform(value)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-faint">Versión</span>
                  <Select value={appVersion} onValueChange={setAppVersion}>
                    <SelectTrigger className="w-40" aria-label="Filtrar fallos por versión de la app">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_VALUES}>Todas</SelectItem>
                      {current.errors.versions.map((value) => (
                        <SelectItem key={value} value={value}>
                          v{value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-faint">Estado</span>
                  <Select
                    value={errorStatus}
                    onValueChange={(value) => setErrorStatus(value as TelemetryErrorStatus)}
                  >
                    <SelectTrigger className="w-40" aria-label="Filtrar fallos por estado de resolución">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ERROR_STATUS_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                {(platform !== ALL_VALUES || appVersion !== ALL_VALUES || errorStatus !== 'open') && (
                  <Button variant="outline" onClick={() => {
                    setPlatform(ALL_VALUES);
                    setAppVersion(ALL_VALUES);
                    setErrorStatus('open');
                  }}>Restablecer filtros</Button>
                )}
              </div>

              {current.errors.recent.length === 0 ? (
                <div className="space-y-1 py-10 text-center">
                  <p className="text-sm text-muted-foreground">
                    {errorStatus === 'open'
                      ? 'No hay fallos abiertos.'
                      : errorStatus === 'resolved'
                        ? 'No hay fallos resueltos.'
                        : 'Sin fallos reportados.'}
                  </p>
                  <p className="text-xs text-faint">
                    La app avisa cuando su manejador global captura un error de JavaScript.
                  </p>
                </div>
              ) : (
                <ResponsiveTable
                  label="Fallos reportados por la app"
                  columns={['Fallo', 'Avisos', 'App', 'Último aviso', 'Estado']}
                >
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fallo</TableHead>
                      <TableHead className="text-right">Avisos</TableHead>
                      <TableHead>App</TableHead>
                      <TableHead>Último aviso</TableHead>
                      <TableHead>Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {current.errors.recent.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="max-w-lg">
                          <p className="break-words text-sm text-foreground">{row.message}</p>
                          {row.stack !== null && (
                            <details className="mt-1">
                              <summary className="cursor-pointer text-xs text-primary">
                                Ver traza
                              </summary>
                              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md bg-sunken p-2 font-mono text-[11px] leading-relaxed text-muted-foreground">
                                {row.stack}
                              </pre>
                            </details>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {row.occurrences}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-faint">
                          <p>{row.platform ?? 'Plataforma desconocida'}</p>
                          <p>{row.appVersion === null ? 'Sin versión' : `v${row.appVersion}`}</p>
                        </TableCell>
                        <TableCell
                          className="whitespace-nowrap text-faint"
                          title={formatDateTime(row.lastSeenAt)}
                        >
                          {timeAgo(row.lastSeenAt)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {row.resolvedAt === null ? (
                              <Badge variant="outline">Abierto</Badge>
                            ) : (
                              <Badge variant="secondary" title={formatDateTime(row.resolvedAt)}>
                                Resuelto
                              </Badge>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              disabled={resolvingId === row.id}
                              onClick={() => void handleToggleResolved(row)}
                              aria-label={`${
                                row.resolvedAt === null
                                  ? 'Marcar como resuelto'
                                  : 'Reabrir'
                              }: ${row.message.slice(0, 80)}`}
                            >
                              {row.resolvedAt === null ? 'Resolver' : 'Reabrir'}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </ResponsiveTable>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
