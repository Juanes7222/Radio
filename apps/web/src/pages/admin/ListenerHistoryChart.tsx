import { useState } from 'react';
import type { ListenerHistoryPoint } from '@radio/types';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SegmentedControl } from '@/components/admin/SegmentedControl';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

const LISTENER_CHART_CONFIG = {
  current: { label: 'Oyentes', color: 'hsl(var(--primary))' },
  unique: { label: 'Únicos', color: 'hsl(var(--info))' },
} satisfies ChartConfig;

const periods = [
  { value: '1', label: '1 h' },
  { value: '6', label: '6 h' },
  { value: '24', label: '24 h' },
] as const;

interface Props {
  history: ListenerHistoryPoint[];
  updatedAt: number;
  failed: boolean;
}

export default function ListenerHistoryChart({ history, updatedAt, failed }: Props) {
  const [hours, setHours] = useState<(typeof periods)[number]['value']>('24');
  const since = updatedAt - Number(hours) * 3_600_000;
  const samples = history.filter(point => Date.parse(point.recordedAt) >= since);
  const values = samples.map(point => point.current);
  const change = values[values.length - 1] - values[0];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Audiencia</CardTitle>
          <SegmentedControl label="Periodo de audiencia" value={hours} onChange={setHours} options={periods} />
        </div>
        {!failed && samples.length > 1 && (
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-xs text-muted-foreground">
            <div><dt>Pico</dt><dd className="text-xl font-semibold tabular-nums text-foreground">{Math.max(...values)}</dd></div>
            <div><dt>Promedio</dt><dd className="text-xl font-semibold tabular-nums text-foreground">
              {(values.reduce((sum, value) => sum + value, 0) / values.length).toLocaleString('es-CO', { maximumFractionDigits: 1 })}
            </dd></div>
            <div><dt>Cambio neto</dt><dd className="text-xl font-semibold tabular-nums text-foreground">{change > 0 ? '+' : ''}{change}</dd></div>
          </dl>
        )}
      </CardHeader>
      <CardContent>
        {failed ? <p role="status">Historial no disponible.</p>
          : !updatedAt ? <p role="status">Consultando audiencia…</p>
          : !samples.length ? <p role="status" className="py-8 text-sm text-muted-foreground">Sin muestras en este periodo.</p>
          : (
            <>
              <ChartContainer config={LISTENER_CHART_CONFIG} className="aspect-auto h-52 sm:h-64 w-full">
                <AreaChart data={samples} accessibilityLayer margin={{ left: 0, right: 0, top: 8, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="recordedAt"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    minTickGap={32}
                    tickFormatter={(value: string) =>
                      new Date(value).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
                    }
                  />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                  <ChartTooltip
                    cursor={{ stroke: 'hsl(var(--faint))' }}
                    content={
                      <ChartTooltipContent
                        labelFormatter={(label) =>
                          new Date(String(label)).toLocaleString('es-CO', {
                            timeZone: 'America/Bogota', hourCycle: 'h23',
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        }
                      />
                    }
                  />
                  <Area
                    isAnimationActive={false}
                    dot={samples.length === 1}
                    dataKey="unique"
                    type="monotone"
                    fill="none"
                    strokeDasharray="4 4"
                    stroke="var(--color-unique)"
                    strokeWidth={2}
                  />
                  <Area
                    isAnimationActive={false}
                    dot={samples.length === 1}
                    dataKey="current"
                    type="monotone"
                    fill="var(--color-current)"
                    fillOpacity={0.09}
                    stroke="var(--color-current)"
                    strokeWidth={2}
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                </AreaChart>
              </ChartContainer>
              <p className="mt-3 text-center text-xs text-faint">
                {samples.length} {samples.length === 1 ? 'muestra' : 'muestras'} · Hora de Bogotá
              </p>
            </>
          )}
      </CardContent>
    </Card>
  );
}
