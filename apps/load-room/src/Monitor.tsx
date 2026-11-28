import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ReportFile, ReportSnapshot, SeriesBucket, VpsSample } from "../../../scripts/loadtest/control-room/model.ts";
import { profileLabel } from "./Parameters";
import { usePolling } from "./usePolling";

const clock = new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
const chartColors = { blue: "var(--throughput)", purple: "var(--accent)", amber: "var(--warning)", red: "var(--error)", gray: "var(--muted)" };
const reportInterval = (snapshot: ReportSnapshot) => snapshot.indexing ? 200 : 2_000;
const latency = (value: number) => `${number.format(value)} ms`;
const ratio = (value: number) => `${number.format(value)} %`;

export function Monitor({ report, collector, automatic }: { report: ReportFile; collector: string; automatic: boolean }) {
  const query = new URLSearchParams({ name: report.name });
  if (collector) query.set("collector", collector);
  const { data, error } = usePolling<ReportSnapshot>(`report?${query}`, automatic, reportInterval);
  const buckets = data?.buckets ?? [];
  const latest = buckets.findLast((bucket) => bucket.requests > 0);
  const vus = buckets.findLast((bucket) => bucket.vus !== null)?.vus;
  const stage = buckets.findLast((bucket) => bucket.stage !== null)?.stage;
  const vps = data?.vps ?? [];

  return (
    <>
      <section className="panel overflow-hidden" aria-labelledby="traffic-title">
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-5 sm:px-6">
          <div>
            <h2 id="traffic-title" className="text-xl font-semibold">Tráfico de la prueba</h2>
            <p className="mt-1 text-sm text-muted">{profileLabel(report.profile)} · {report.path} · instancia {report.instance}</p>
          </div>
          <p className="text-sm text-muted" role="status">{error ? "Lectura interrumpida" : data?.indexing ? "Procesando reporte…" : automatic ? "Actualización automática" : "Actualización pausada"}</p>
        </div>
        {error && <p className="mx-5 mb-4 text-sm text-error sm:mx-6" role="alert">{error}</p>}
        <dl className="grid grid-cols-2 divide-x divide-rule border-y border-rule bg-inset sm:grid-cols-4">
          <Metric name="Peticiones/s" value={latest && number.format(latest.rps)} />
          <Metric name="Latencia p95" value={latest?.p95 != null ? latency(latest.p95) : undefined} />
          <Metric name="VUs observados" value={vus != null ? number.format(vus) : undefined} />
          <Metric name="Escalón" value={stage} />
        </dl>
        {buckets.length > 0 ? (
          <Chart rows={buckets} unit="pet/s" series={[
            { key: "rps", name: "Peticiones/s", color: chartColors.blue, area: true },
          ]} />
        ) : <p className="px-6 py-12 text-sm text-muted">{data ? "Esperando los primeros puntos de k6." : "Leyendo los puntos de k6…"}</p>}
        {data && <p className="border-t border-rule px-5 py-3 text-xs text-muted sm:px-6">Ventanas de 5 s · últimos 30 min del reporte · archivo actualizado a las {clock.format(data.updatedAt)}</p>}
      </section>
      {buckets.length > 0 && <>
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <section className="panel min-w-0" aria-labelledby="latency-title">
            <div className="px-5 pt-5"><h2 id="latency-title" className="text-lg font-semibold">Latencia HTTP</h2><p className="text-sm text-muted">Percentiles aproximados por intervalo.</p></div>
            <Chart rows={buckets} unit="ms" series={[
              { key: "p50", name: "p50", color: chartColors.gray, dash: "2 4" },
              { key: "p95", name: "p95", color: chartColors.purple },
              { key: "p99", name: "p99", color: chartColors.blue, dash: "7 4" },
            ]} />
          </section>
          <section className="panel min-w-0" aria-labelledby="errors-title">
            <div className="px-5 pt-5"><h2 id="errors-title" className="text-lg font-semibold">Fallos y respuestas 429</h2><p className="text-sm text-muted">El contador de 429 registra respuestas HTTP sin atribuir su origen.</p></div>
            <Chart rows={buckets} unit="%" max={100} series={[
              { key: "failureRate", name: "Fallos k6", color: chartColors.red },
              { key: "throttleRate", name: "HTTP 429", color: chartColors.amber, dash: "7 4" },
            ]} />
          </section>
        </div>
        {collector && <section className="panel px-5 pt-5" aria-labelledby="vps-title">
          <h2 id="vps-title" className="text-lg font-semibold">Recursos del VPS</h2>
          <p className="text-sm text-muted">Muestras de {collector} en la ventana del reporte.</p>
          {vps.length ? <VpsChart samples={vps} /> : <p className="py-8 text-sm text-muted">El CSV no tiene muestras en el intervalo visible.</p>}
        </section>}
        <BucketTable buckets={buckets} />
      </>}
    </>
  );
}

function Metric({ name, value }: { name: string; value?: string | null }) {
  return <div className="min-w-0 px-4 py-3 sm:px-5"><dt className="text-xs text-muted">{name}</dt><dd className="mt-0.5 break-words text-xl font-medium tabular-nums">{value ?? "—"}</dd></div>;
}

function VpsChart({ samples }: { samples: VpsSample[] }) {
  const last = samples[samples.length - 1];
  const restarts = samples.filter((sample, index) => index > 0 && sample.restarts > samples[index - 1].restarts);
  return <>
    <Chart rows={samples} unit="%" markers={restarts.map(({ time }) => time)} series={[
      { key: "cpu", name: "CPU del proceso", color: chartColors.blue },
      { key: "memory", name: "Memoria disponible", color: chartColors.purple, dash: "7 4" },
    ]} />
    <dl className="grid grid-cols-2 gap-1 border-t border-rule sm:grid-cols-4">
      <Metric name="Red RX" value={`${number.format(last.rx / 1024)} KiB/s`} />
      <Metric name="Red TX" value={`${number.format(last.tx / 1024)} KiB/s`} />
      <Metric name="CPU del proceso" value={ratio(last.cpu)} />
      <Metric name="Reinicios en ventana" value={number.format(last.restarts - Math.min(last.restarts, samples[0].restarts))} />
    </dl>
  </>;
}

interface ChartSeries { key: string; name: string; color: string; dash?: string; area?: boolean }

function Chart({ rows, series, unit, max, markers = [] }: { rows: SeriesBucket[] | VpsSample[]; series: ChartSeries[]; unit: string; max?: number; markers?: number[] }) {
  return <>
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 pt-4 text-xs text-muted" aria-label="Series">
      {series.map(({ key, name, color, dash }) => <li key={key} className="flex items-center gap-2">
        <svg width="18" height="4" aria-hidden="true"><line x1="0" y1="2" x2="18" y2="2" stroke={color} strokeWidth="2" strokeDasharray={dash} /></svg>{name}
      </li>)}
      {markers.length > 0 && <li>Marcas verticales · reinicios</li>}
    </ul>
    <div className="h-48 min-w-0 pr-4 pt-3 sm:h-56" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
          <CartesianGrid stroke="var(--rule)" vertical={false} />
          <XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(time: number) => clock.format(time)} tick={{ fill: "var(--muted)", fontSize: 11 }} minTickGap={28} axisLine={false} tickLine={false} />
          <YAxis domain={max === undefined ? [0, "auto"] : [0, max]} width={45} tick={{ fill: "var(--muted)", fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip labelFormatter={(time: number) => clock.format(time)} formatter={(value: number) => `${number.format(value)} ${unit}`} contentStyle={{ backgroundColor: "var(--inset)", borderColor: "var(--control)", color: "var(--ink)" }} />
          {series.map(({ key, name, color, dash, area }) => area
            ? <Area key={key} dataKey={key} name={name} fill={color} fillOpacity={0.14} stroke={color} strokeWidth={2} dot={rows.length < 3 ? { r: 2 } : false} isAnimationActive={false} />
            : <Line key={key} dataKey={key} name={name} stroke={color} strokeDasharray={dash} strokeWidth={2} dot={rows.length < 3 ? { r: 2 } : false} isAnimationActive={false} />)}
          {markers.map((time) => <ReferenceLine key={time} x={time} stroke="var(--warning)" strokeDasharray="3 3" />)}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  </>;
}

function BucketTable({ buckets }: { buckets: SeriesBucket[] }) {
  return <details className="panel px-5">
    <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">Datos por intervalo</summary>
    <div className="overflow-x-auto pb-4" role="region" aria-label="Tabla desplazable de métricas" tabIndex={0}>
      <table className="w-full min-w-max border-collapse text-left text-xs tabular-nums">
        <caption className="sr-only">Métricas HTTP por intervalo de 5 segundos</caption>
        <thead className="text-muted"><tr>{["Hora", "Escalón", "VUs", "Pet/s", "p50", "p95", "p99", "Fallos", "429"].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
        <tbody>{[...buckets].reverse().map((bucket) => <tr key={bucket.time} className="border-t border-rule">
          {[clock.format(bucket.time), bucket.stage, bucket.vus, number.format(bucket.rps), ...[bucket.p50, bucket.p95, bucket.p99].map((value) => value === null ? null : latency(value)), ...[bucket.failureRate, bucket.throttleRate].map((value) => value === null ? null : ratio(value))].map((value, index) => <td className="p-2" key={index}>{value ?? "—"}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </details>;
}
