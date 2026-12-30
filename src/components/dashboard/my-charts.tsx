import { BarChart3 } from "lucide-react";

import { Fold } from "@/components/shared/glance";
import type { Messages } from "@/i18n";
import { en } from "@/i18n/en";
import { loadMyCharts } from "@/lib/my-charts-data";
import { hasData, type BarsSpec, type ChartSpec, type ColumnsSpec, type Kpi, type PairedSpec, type Unit } from "@/lib/my-charts";
import { formatPHPBig } from "@/lib/money";

type Words = Messages["dashboard"]["charts"];

const compactPHP = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", notation: "compact", maximumFractionDigits: 1 });

// Full text for tooltips, tiles and the screen-reader table; short text for labels drawn on a chart.
function full(value: number, unit: Unit, m: Words) {
  if (unit === "money") return formatPHPBig(value);
  if (unit === "hours") return `${value} h`;
  if (unit === "percent") return `${value}%`;
  if (unit === "days") return `${value} ${value === 1 ? m.day : m.days}`;
  return String(value);
}
function short(value: number, unit: Unit) {
  if (unit === "money") return compactPHP.format(value);
  if (unit === "hours") return `${value}h`;
  return String(value);
}

function KpiTile({ kpi, m }: { kpi: Kpi; m: Words }) {
  return (
    <div className="min-w-0 rounded-2xl bg-background p-4">
      <p className="text-[13px] leading-snug text-muted-foreground">{kpi.label}</p>
      <p className="mt-1 text-xl font-bold tracking-[-0.03em] [overflow-wrap:anywhere] tabular-nums sm:text-2xl">{kpi.value === null ? "—" : full(kpi.value, kpi.unit, m)}</p>
      {kpi.hint ? <p className="mt-0.5 text-xs text-muted-foreground">{kpi.hint}</p> : null}
    </div>
  );
}

const W = 320;
const H = 190;
const BASE = 160;
const TOP = 26;

// A bar with a rounded top that sits on the baseline.
function barPath(x: number, width: number, height: number) {
  const r = Math.min(4, width / 2, height);
  const y = BASE - height;
  return `M${x},${BASE} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${BASE} Z`;
}

function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>{head.map((cell) => <th key={cell}>{cell}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

function Columns({ chart, m }: { chart: ColumnsSpec; m: Words }) {
  const max = Math.max(...chart.points.map((point) => point.value), 1);
  const slot = W / chart.points.length;
  const width = Math.min(34, slot * 0.55);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${chart.title}, ${chart.description}`} className="w-full">
        <line x1="0" x2={W} y1={BASE} y2={BASE} className="stroke-border" />
        {chart.points.map((point, index) => {
          const height = (point.value / max) * (BASE - TOP);
          const x = index * slot + (slot - width) / 2;
          return (
            <g key={point.full}>
              <title>{`${point.full}: ${full(point.value, chart.unit, m)}`}</title>
              {point.value > 0 ? <path d={barPath(x, width, height)} style={{ fill: "var(--viz-1)" }} /> : null}
              {point.value > 0 ? (
                <text x={index * slot + slot / 2} y={BASE - height - 6} textAnchor="middle" fontSize="11" className="fill-foreground tabular-nums">
                  {short(point.value, chart.unit)}
                </text>
              ) : null}
              <text x={index * slot + slot / 2} y={BASE + 16} textAnchor="middle" fontSize="11" className="fill-muted-foreground">
                {point.label}
              </text>
              <rect x={index * slot} y="0" width={slot} height={H} fill="transparent" />
            </g>
          );
        })}
      </svg>
      <DataTable caption={chart.title} head={[m.month, chart.title]} rows={chart.points.map((point) => [point.full, full(point.value, chart.unit, m)])} />
    </>
  );
}

function Paired({ chart, m }: { chart: PairedSpec; m: Words }) {
  const max = Math.max(...chart.points.flatMap((point) => [point.a, point.b]), 1);
  const slot = W / chart.points.length;
  const width = Math.min(16, slot * 0.3);
  const gap = 2;
  return (
    <>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {[
          [chart.a, "var(--viz-1)"],
          [chart.b, "var(--viz-2)"],
        ].map(([name, color]) => (
          <li key={name} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden />
            {name}
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${chart.title}, ${chart.description}`} className="w-full">
        <line x1="0" x2={W} y1={BASE} y2={BASE} className="stroke-border" />
        {chart.points.map((point, index) => {
          const left = index * slot + slot / 2 - width - gap / 2;
          const heightA = (point.a / max) * (BASE - TOP);
          const heightB = (point.b / max) * (BASE - TOP);
          return (
            <g key={point.full}>
              <title>{`${point.full}: ${chart.a} ${full(point.a, chart.unit, m)}, ${chart.b} ${full(point.b, chart.unit, m)}`}</title>
              {point.a > 0 ? <path d={barPath(left, width, heightA)} style={{ fill: "var(--viz-1)" }} /> : null}
              {point.b > 0 ? <path d={barPath(left + width + gap, width, heightB)} style={{ fill: "var(--viz-2)" }} /> : null}
              <text x={index * slot + slot / 2} y={BASE + 16} textAnchor="middle" fontSize="11" className="fill-muted-foreground">
                {point.label}
              </text>
              <rect x={index * slot} y="0" width={slot} height={H} fill="transparent" />
            </g>
          );
        })}
      </svg>
      <DataTable
        caption={chart.title}
        head={[m.month, chart.a, chart.b]}
        rows={chart.points.map((point) => [point.full, full(point.a, chart.unit, m), full(point.b, chart.unit, m)])}
      />
    </>
  );
}

function Bars({ chart, m }: { chart: BarsSpec; m: Words }) {
  const max = Math.max(...chart.rows.map((row) => row.value), 1);
  return (
    <ul className="space-y-3">
      {chart.rows.map((row) => (
        <li key={row.label} className="space-y-1" title={`${row.label}: ${full(row.value, chart.unit, m)}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{row.label}</span>
            <span className="shrink-0 font-medium tabular-nums">{full(row.value, chart.unit, m)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${(row.value / max) * 100}%`, background: "var(--viz-1)" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ChartCard({ chart, m }: { chart: ChartSpec; m: Words }) {
  return (
    <div className="min-w-0 space-y-4 rounded-2xl bg-background p-4">
      <div>
        <h3 className="text-[15px] leading-snug font-semibold">{chart.title}</h3>
        <p className="text-[13px] leading-snug text-muted-foreground">{chart.description}</p>
      </div>
      <div>
        {!hasData(chart) ? (
          <p className="text-sm text-muted-foreground">{chart.kind === "bars" ? chart.empty : m.nothingYet}</p>
        ) : chart.kind === "columns" ? (
          <Columns chart={chart} m={m} />
        ) : chart.kind === "paired" ? (
          <Paired chart={chart} m={m} />
        ) : (
          <Bars chart={chart} m={m} />
        )}
      </div>
    </div>
  );
}

// Charts of the signed-in person's own activity. Loads after the rest of the dashboard and never blocks or breaks it.
export async function MyCharts({ m = en.dashboard.charts }: { m?: Words }) {
  const data = await loadMyCharts(m).catch(() => null);
  if (!data) return null;
  return (
    <Fold icon={BarChart3} title={data.heading} hint={data.description}>
      <section aria-label={data.heading} className="space-y-3 [--viz-1:var(--brand)] [--viz-2:#d99a2b]">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {data.kpis.map((kpi) => <KpiTile key={kpi.label} kpi={kpi} m={m} />)}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {data.charts.map((chart) => <ChartCard key={chart.title} chart={chart} m={m} />)}
        </div>
      </section>
    </Fold>
  );
}
