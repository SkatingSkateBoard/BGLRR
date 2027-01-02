'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CircleX, RefreshCw, TriangleAlert } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { CATEGORY_META, SERIES_KEYS, type AnalyticsResponse } from './analytics-sub/types';
import {
  buildRange,
  formatDuration,
  todayManila,
  type FilterMode,
  type RangeParams,
} from './analytics-sub/utils';

const HotspotMap = dynamic(() => import('./analytics-sub/Hotspotmap'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-gray-100" />,
});

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const CARD = 'rounded-xl border border-gray-200 bg-white p-5';
const CARD_TITLE = 'mb-4 text-[14px] font-semibold text-gray-800';
const SELECT =
  'h-9 rounded-lg border border-gray-200 bg-white px-3 text-[13px] text-gray-700 outline-none focus:border-indigo-400';
const SKELETON = 'animate-pulse rounded-lg bg-gray-100';

const TOOLTIP_STYLE = {
  background: '#ffffff',
  border: '1px solid #e5e7eb',
  borderRadius: 8,
  color: '#1f2937',
  fontSize: 12,
  boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
};

/* ---------- small pieces ---------- */

function KpiCard({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return (
    <div className={CARD}>
      <p className="text-[13px] font-medium text-gray-500">{title}</p>
      <p className="mt-2 text-[26px] font-semibold tracking-tight text-gray-900 tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-xs text-gray-400">{sub}</p>}
    </div>
  );
}

function EmptyState({ text, height = 280 }: { text: string; height?: number }) {
  return (
    <div
      className="flex items-center justify-center px-4 text-center text-[13px] text-gray-400"
      style={{ height }}
    >
      {text}
    </div>
  );
}

function TimelineTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  const totalEntry = payload.find((p: any) => p.dataKey === 'total');
  const rows = payload.filter((p: any) => p.dataKey !== 'total' && p.value > 0);
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold text-gray-800">{label}</p>
      {rows.map((p: any) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 text-gray-600">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
            {CATEGORY_META[p.dataKey]?.label ?? p.dataKey}
          </span>
          <span className="font-medium text-gray-800">{p.value}</span>
        </div>
      ))}
      <div className="mt-1 border-t border-gray-100 pt-1 font-semibold text-gray-800">
        Total: {totalEntry?.value ?? 0}
      </div>
    </div>
  );
}

// Renders **bold** inside a line of text.
function renderInline(text: string) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-gray-900">
        {part}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function InsightsBody({ text }: { text: string }) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-gray-700">
      {lines.map((line, i) => {
        const isBullet = /^[-*•]\s+/.test(line);
        const clean = line.replace(/^#+\s*/, '').replace(/^[-*•]\s+/, '');
        const isHeading =
          !isBullet && (/^#+\s/.test(line) || /^\*\*[^*]+\*\*:?$/.test(line) || /:$/.test(line));
        if (isHeading) {
          return (
            <p key={i} className="pt-2 font-semibold text-gray-900">
              {renderInline(clean.replace(/:$/, ''))}
            </p>
          );
        }
        if (isBullet) {
          return (
            <div key={i} className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-indigo-500" />
              <p>{renderInline(clean)}</p>
            </div>
          );
        }
        return <p key={i}>{renderInline(clean)}</p>;
      })}
    </div>
  );
}

/* ---------- main ---------- */

export default function AnalyticsDashboard() {
  const [supabase] = useState(() => createClient());

  const today = todayManila();
  const currentYear = Number(today.slice(0, 4));

  const [mode, setMode] = useState<FilterMode>('month');
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [day, setDay] = useState(today);

  const range: RangeParams = useMemo(
    () => buildRange(mode, year, month, day),
    [mode, year, month, day],
  );

  // Cache of RPC results, keyed by range.key.
  const cacheRef = useRef<Map<string, AnalyticsResponse>>(new Map());
  // The range the user is looking at right now. Late responses for other ranges are ignored.
  const activeKeyRef = useRef<string>('');

  // The figures on screen, and the range key they were loaded for.
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [dataKey, setDataKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [insights, setInsights] = useState<string | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const load = useCallback(
    async (r: RangeParams) => {
      activeKeyRef.current = r.key;
      setError(null);

      const cached = cacheRef.current.get(r.key);
      if (cached) {
        setData(cached);
        setDataKey(r.key);
        setLoading(false);
        return;
      }

      setLoading(true);
      const { data: rpcData, error: rpcErr } = await supabase.rpc('get_emergency_analytics', {
        p_start: r.p_start,
        p_end: r.p_end,
        p_granularity: r.p_granularity,
      });

      if (rpcErr) {
        if (activeKeyRef.current === r.key) {
          setError(rpcErr.message);
          setLoading(false);
        }
        return;
      }

      const result = rpcData as AnalyticsResponse;
      cacheRef.current.set(r.key, result);

      // The user has moved to another range; keep the result in the cache only.
      if (activeKeyRef.current !== r.key) return;

      setData(result);
      setDataKey(r.key);
      setLoading(false);
    },
    [supabase],
  );

  useEffect(() => {
    // A summary belongs to one range, so clear it when the range changes.
    setInsights(null);
    setInsightsError(null);
    load(range);
  }, [range, load]);

  const refresh = () => {
    cacheRef.current.delete(range.key);
    load(range);
  };

  /* derived values */

  // True while the figures on screen belong to a different range than the one selected.
  const stale = data !== null && dataKey !== range.key;

  const kpis = data?.kpis;
  // Totals include every report in the range. Charts and averages use resolved reports only.
  const resolvedCount = kpis?.resolved_count ?? 0;
  const hasResolved = resolvedCount > 0;

  const canSummarize = !!data && !stale && hasResolved && !insightsLoading;

  const pieData = (data?.by_category ?? []).map((c) => ({
    key: c.category,
    label: CATEGORY_META[c.category]?.label ?? c.category,
    count: c.count,
    color: CATEGORY_META[c.category]?.color ?? '#94a3b8',
  }));

  const peak =
    data?.timeline.reduce<{ label: string; total: number } | null>(
      (best, t) => (t.total > (best?.total ?? 0) ? { label: t.label, total: t.total } : best),
      null,
    ) ?? null;

  const periodLabel =
    mode === 'year'
      ? `Year ${year}`
      : mode === 'month'
        ? `${MONTHS[month - 1]} ${year}`
        : new Date(`${day}T00:00:00+08:00`).toLocaleDateString('en-PH', {
            timeZone: 'Asia/Manila',
            dateStyle: 'long',
          });

  const years = Array.from({ length: 5 }, (_, i) => currentYear - 4 + i);

  // Summary: runs only when the user clicks.
  const generateInsights = async () => {
    if (!data || !canSummarize) return;
    const requestKey = range.key;
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const res = await fetch('/api/analytics/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          range: { start: range.p_start, end: range.p_end, granularity: range.p_granularity },
          analytics: data,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? 'Failed to generate summary');
      if (activeKeyRef.current !== requestKey) return;
      setInsights(json.insights as string);
    } catch (e) {
      if (activeKeyRef.current !== requestKey) return;
      setInsightsError(e instanceof Error ? e.message : 'Failed to generate summary');
    } finally {
      setInsightsLoading(false);
    }
  };

  const summaryHint = !data
    ? 'Loading this period…'
    : stale
      ? 'Waiting for this period’s figures…'
      : !hasResolved
        ? 'There are no resolved reports in this period, so there is nothing to summarize.'
        : 'Click the button to generate a summary for this period.';

  const dim = stale ? 'opacity-60 transition-opacity' : 'transition-opacity';

  return (
    <div className="space-y-4 p-6">
      {/* Header + filters */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Overview</h1>
          <p className="text-[13px] text-gray-500">
            Reports · {periodLabel}
            {stale && <span className="text-gray-400"> · Updating…</span>}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-gray-100 p-1">
            {(['year', 'month', 'day'] as FilterMode[]).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`h-7 rounded-md px-3 text-[13px] transition ${
                  mode === m
                    ? 'bg-indigo-100 font-medium text-indigo-800'
                    : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                {m === 'day' ? 'Day' : m === 'month' ? 'Month' : 'Year'}
              </button>
            ))}
          </div>

          {(mode === 'year' || mode === 'month') && (
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={SELECT}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}

          {mode === 'month' && (
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={SELECT}>
              {MONTHS.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
          )}

          {mode === 'day' && (
            <input
              type="date"
              value={day}
              onChange={(e) => e.target.value && setDay(e.target.value)}
              className={SELECT}
            />
          )}

          <button
            onClick={refresh}
            disabled={loading}
            className="flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-[13px] text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-700">
          Failed to load analytics: {error}
        </div>
      )}

      {/* KPI cards */}
      {!data ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${SKELETON} h-28`} />
          ))}
        </div>
      ) : (
        <div className={`grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4 ${dim}`}>
          <KpiCard
            title="Total reports"
            value={(kpis?.total_reports ?? 0).toLocaleString()}
            sub={`${resolvedCount} resolved · ${kpis?.cancelled_count ?? 0} cancelled`}
          />
          <KpiCard
            title="Peak period"
            value={peak ? peak.label : '—'}
            sub={peak ? `${peak.total} resolved reports` : 'No reports in this period'}
          />
          <KpiCard
            title="Avg dispatch time"
            value={hasResolved ? formatDuration(kpis?.avg_dispatch_seconds ?? null) : '—'}
            sub="From report to dispatch"
          />
          <KpiCard
            title="Avg resolution time"
            value={hasResolved ? formatDuration(kpis?.avg_resolution_seconds ?? null) : '—'}
            sub="From report to resolution"
          />
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className={`${CARD} xl:col-span-2 ${dim}`}>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-gray-800">Incident Timeline</h3>
            {peak && (
              <span className="text-xs text-gray-400">
                Peak: <span className="font-medium text-gray-700">{peak.label}</span> ({peak.total})
              </span>
            )}
          </div>
          {!data ? (
            <div className={`${SKELETON} h-[280px]`} />
          ) : !hasResolved ? (
            <EmptyState text="No resolved reports in this period" />
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={data.timeline} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="label" stroke="#9ca3af" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#9ca3af" fontSize={12} allowDecimals={false} tickLine={false} axisLine={false} />
                <Tooltip content={<TimelineTooltip />} cursor={{ stroke: '#e5e7eb' }} />
                <Legend
                  iconType="plainline"
                  wrapperStyle={{ fontSize: 12, color: '#6b7280' }}
                  formatter={(v: string) => CATEGORY_META[v]?.label ?? (v === 'total' ? 'Total' : v)}
                />
                {SERIES_KEYS.map((k) => (
                  <Line
                    key={k}
                    type="monotone"
                    dataKey={k}
                    stroke={CATEGORY_META[k].color}
                    strokeWidth={2}
                    dot={(p: any) =>
                      p.payload?.[k] > 0 ? (
                        <circle
                          key={`${k}-${p.index}`}
                          cx={p.cx}
                          cy={p.cy}
                          r={3.5}
                          fill={CATEGORY_META[k].color}
                          stroke="#fff"
                          strokeWidth={1.5}
                        />
                      ) : (
                        <g key={`${k}-${p.index}`} />
                      )
                    }
                    activeDot={{ r: 5 }}
                  />
                ))}
                <Line
                  type="monotone"
                  dataKey="total"
                  stroke="#1f2937"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className={`${CARD} ${dim}`}>
          <h3 className={CARD_TITLE}>Category Distribution</h3>
          {!data ? (
            <div className={`${SKELETON} h-[280px]`} />
          ) : pieData.length > 0 && hasResolved ? (
            <>
              <div className="relative h-[200px]">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="count"
                      nameKey="label"
                      innerRadius={62}
                      outerRadius={88}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {pieData.map((d) => (
                        <Cell key={d.key} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-semibold text-gray-900 tabular-nums">{resolvedCount}</span>
                  <span className="text-xs text-gray-400">resolved</span>
                </div>
              </div>

              <ul className="mt-4 space-y-2.5">
                {pieData.map((d) => (
                  <li key={d.key} className="flex items-center justify-between text-[13px]">
                    <span className="flex items-center gap-2 text-gray-600">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
                      {d.label}
                    </span>
                    <span className="font-semibold text-gray-800">{d.count}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState text="No category data in this period" />
          )}
        </div>
      </div>

      {/* Map + top streets */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className={`${CARD} xl:col-span-2 ${dim}`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-gray-800">
              Hotspot Map
              {data && (
                <span className="ml-2 font-normal text-gray-400">{data.hotspots.length} pins</span>
              )}
            </h3>
            <div className="flex flex-wrap gap-3">
              {SERIES_KEYS.map((k) => (
                <span key={k} className="flex items-center gap-1.5 text-xs text-gray-500">
                  <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_META[k].color }} />
                  {CATEGORY_META[k].label}
                </span>
              ))}
            </div>
          </div>
          <div className="relative h-[380px] overflow-hidden rounded-lg border border-gray-200">
            {data ? <HotspotMap hotspots={data.hotspots} /> : <div className={`${SKELETON} h-full`} />}
            {data && data.hotspots.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/70 px-4 text-center text-[13px] text-gray-500">
                No resolved reports with a location in this period
              </div>
            )}
          </div>
        </div>

        <div className={`${CARD} ${dim}`}>
          <h3 className={CARD_TITLE}>Top Hotspot Streets</h3>
          {!data ? (
            <div className={`${SKELETON} h-[300px]`} />
          ) : data.top_streets.length > 0 ? (
            <ul className="divide-y divide-gray-100">
              {data.top_streets.map((s, i) => (
                <li key={`${s.street}-${i}`} className="flex items-center gap-3 py-3">
                  <span className="w-5 text-xs text-gray-400">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-gray-800">{s.street}</p>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-400">
                      {SERIES_KEYS.filter((k) => s[k] > 0).map((k) => (
                        <span key={k}>
                          {CATEGORY_META[k].label} {s[k]}
                        </span>
                      ))}
                    </div>
                  </div>
                  <span className="text-[13px] font-semibold text-gray-800">{s.total}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState text="No hotspot streets in this period" height={300} />
          )}
        </div>
      </div>

      {/* AI summary */}
      <div className={CARD}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[14px] font-semibold text-gray-800">AI Summary</h3>
            <p className="text-xs text-gray-400">Generated from the resolved-report figures for {periodLabel}</p>
          </div>
          <button
            onClick={generateInsights}
            disabled={!canSummarize}
            className="h-9 rounded-lg border border-gray-300 bg-white px-4 text-[13px] font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {insightsLoading ? 'Generating…' : insights ? 'Regenerate' : 'Generate summary'}
          </button>
        </div>

        {insightsError && (
          <div className="mb-3 flex items-center gap-2 text-[13px] text-red-600">
            <CircleX className="h-4 w-4" /> {insightsError}
          </div>
        )}

        {insightsLoading ? (
          <div className="space-y-2">
            <div className={`${SKELETON} h-4 w-1/3`} />
            <div className={`${SKELETON} h-4 w-full`} />
            <div className={`${SKELETON} h-4 w-5/6`} />
          </div>
        ) : insights ? (
          <InsightsBody text={insights} />
        ) : (
          <p className="flex items-center gap-2 text-[13px] text-gray-400">
            <TriangleAlert className="h-4 w-4" />
            {summaryHint}
          </p>
        )}
      </div>
    </div>
  );
}