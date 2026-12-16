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
import {
  Activity,
  CircleCheck,
  CircleX,
  Clock,
  RefreshCw,
  Sparkles,
  Timer,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import {
  CATEGORY_META,
  SERIES_KEYS,
  type AnalyticsResponse,
} from './analytics-sub/types';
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

function KpiCard({
  title,
  value,
  sub,
  icon: Icon,
  accent,
}: {
  title: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
  accent: string;
}) {
  return (
    <div className={CARD}>
      <div className="flex items-start justify-between">
        <p className="text-[13px] text-gray-500">{title}</p>
        <div
          className="flex h-8 w-8 items-center justify-center rounded-lg"
          style={{ background: `${accent}1a` }}
        >
          <Icon className="h-4 w-4" style={{ color: accent }} />
        </div>
      </div>
      <p className="mt-3 text-2xl font-bold text-gray-900">{value}</p>
      {sub && <p className="mt-1 text-xs text-gray-400">{sub}</p>}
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

/* ---------- main ---------- */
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
export default function AnalyticsDashboard() {
  const [supabase] = useState(() => createClient());

  const today = todayManila();
  const currentYear = Number(today.slice(0, 4));

  const [mode, setMode] = useState<FilterMode>('day');
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [day, setDay] = useState(today);

  const range: RangeParams = useMemo(
    () => buildRange(mode, year, month, day),
    [mode, year, month, day],
  );

  // Cache of RPC results, keyed by `${p_start}_${p_end}_${p_granularity}`.
  const cacheRef = useRef<Map<string, AnalyticsResponse>>(new Map());
  const activeKeyRef = useRef<string>('');

  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [insights, setInsights] = useState<string | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);
    const insightsKeyRef = useRef<string>('');

  const load = useCallback(
    async (r: RangeParams) => {
      activeKeyRef.current = r.key;
      setError(null);

      const cached = cacheRef.current.get(r.key);
      if (cached) {
        setData(cached);
        setLoading(false);
        return;
      }

      setLoading(true);
      const { data: rpcData, error: rpcErr } = await supabase.rpc('get_emergency_analytics', {
        p_start: r.p_start,
        p_end: r.p_end,
        p_granularity: r.p_granularity,
      });

      // Ignore responses for a range the user has already moved away from.
      if (activeKeyRef.current !== r.key) {
        if (!rpcErr && rpcData) cacheRef.current.set(r.key, rpcData as AnalyticsResponse);
        return;
      }

      if (rpcErr) {
        setError(rpcErr.message);
        setLoading(false);
        return;
      }

      const result = rpcData as AnalyticsResponse;
      cacheRef.current.set(r.key, result);
      setData(result);
      setLoading(false);
    },
    [supabase],
  );

  useEffect(() => {
    setInsights(null);
    setInsightsError(null);
    load(range);
  }, [range, load]);

  const refresh = () => {
    cacheRef.current.delete(range.key);
    load(range);
  };

  // Only runs when the user clicks the button.
    const generateInsights = async () => {
    if (!data) return;
    const requestKey = range.key;
    insightsKeyRef.current = requestKey;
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to generate insights');
      if (insightsKeyRef.current !== requestKey || activeKeyRef.current !== requestKey) return;
      setInsights(json.insights as string);
    } catch (e) {
      if (activeKeyRef.current !== requestKey) return;
      setInsightsError(e instanceof Error ? e.message : 'Failed to generate insights');
    } finally {
      setInsightsLoading(false);
    }
  };

  /* derived values */
  const kpis = data?.kpis;
  const resolutionRate =
    kpis && kpis.total_reports > 0
      ? `${((kpis.resolved_count / kpis.total_reports) * 100).toFixed(1)}%`
      : 'N/A';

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

  return (
    <div className="space-y-4 p-6">
      {/* Header + filters */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Overview</h1>
          <p className="text-[13px] text-gray-500">{periodLabel}</p>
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
      {loading && !data ? (
         <div className={`space-y-4 transition-opacity ${loading && data ? 'opacity-50' : ''}`}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${SKELETON} h-28`} />
          ))}
        </div>
      ) : kpis ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            title="Total Reports"
            value={kpis.total_reports.toLocaleString()}
            sub={`${kpis.active_count} active`}
            icon={Activity}
            accent="#f97316"
          />
          <KpiCard
            title="Resolution Rate"
            value={resolutionRate}
            sub={`${kpis.resolved_count} resolved · ${kpis.cancelled_count} cancelled`}
            icon={CircleCheck}
            accent="#10b981"
          />
          <KpiCard
            title="Avg Dispatch Time"
            value={formatDuration(kpis.avg_dispatch_seconds)}
            icon={Timer}
            accent="#eab308"
          />
          <KpiCard
            title="Avg Resolution Time"
            value={formatDuration(kpis.avg_resolution_seconds)}
            icon={Clock}
            accent="#4f46e5"
          />
        </div>
      ) : null}

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className={`${CARD} xl:col-span-2`}>
                   <div className="mb-4 flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-gray-800">Incident Timeline</h3>
            {peak && (
              <span className="text-xs text-gray-400">
                Peak: <span className="font-medium text-gray-700">{peak.label}</span> ({peak.total})
              </span>
            )}
          </div>
          {loading && !data ? (
            <div className={`${SKELETON} h-[280px]`} />
          ) : data && data.timeline.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={data.timeline} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="label" stroke="#9ca3af" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#9ca3af" fontSize={12} allowDecimals={false} tickLine={false} axisLine={false} />
                <Tooltip content={<TimelineTooltip />} cursor={{ stroke: '#e5e7eb' }} />
                <Legend
                  iconType="plainline"
                  wrapperStyle={{ fontSize: 12, color: '#6b7280' }}
                  formatter={(v: string) =>
                    CATEGORY_META[v]?.label ?? (v === 'total' ? 'Total' : v)
                  }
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
          ) : (
            <div className="flex h-[280px] items-center justify-center text-[13px] text-gray-400">
              No reports in this range
            </div>
          )}
        </div>

        <div className={CARD}>
          <h3 className={CARD_TITLE}>Category Distribution</h3>
          {loading && !data ? (
            <div className={`${SKELETON} h-[280px]`} />
          ) : pieData.length > 0 ? (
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
                  <span className="text-2xl font-bold text-gray-900">
                    {kpis?.total_reports ?? 0}
                  </span>
                  <span className="text-xs text-gray-400">reports</span>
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
            <div className="flex h-[280px] items-center justify-center text-[13px] text-gray-400">
              No category data
            </div>
          )}
        </div>
      </div>

      {/* Map + top streets */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className={`${CARD} xl:col-span-2`}>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-gray-800">
              Hotspot Map
              {data && <span className="ml-2 font-normal text-gray-400">{data.hotspots.length} pins</span>}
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
          <div className="h-[380px] overflow-hidden rounded-lg border border-gray-200">
            {data ? <HotspotMap hotspots={data.hotspots} /> : <div className={`${SKELETON} h-full`} />}
          </div>
        </div>

        <div className={CARD}>
          <h3 className={CARD_TITLE}>Top Hotspot Streets</h3>
          {loading && !data ? (
            <div className={`${SKELETON} h-[300px]`} />
          ) : data && data.top_streets.length > 0 ? (
            <ul className="divide-y divide-gray-100">
              {data.top_streets.map((s, i) => (
                <li key={`${s.street}-${i}`} className="flex items-center gap-3 py-3">
                  <span className="w-5 text-xs text-gray-400">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-gray-800">{s.street}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {SERIES_KEYS.filter((k) => s[k] > 0).map((k) => (
                        <span
                          key={k}
                          className="rounded-md px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            background: `${CATEGORY_META[k].color}1a`,
                            color: CATEGORY_META[k].color,
                          }}
                        >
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
            <p className="py-10 text-center text-[13px] text-gray-400">No hotspot streets in this range</p>
          )}
        </div>
      </div>

      {/* AI summary (only runs on click) */}
      <div className={CARD}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[14px] font-semibold text-gray-800">AI Summary</h3>
            <p className="text-xs text-gray-400">Generated from the figures above for the selected period</p>
          </div>
          <button
            onClick={generateInsights}
            disabled={!data || data.kpis.total_reports === 0 || insightsLoading}
            className="flex h-9 items-center gap-2 rounded-lg bg-indigo-700 px-4 text-[13px] font-medium text-white hover:bg-indigo-800 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {insightsLoading ? 'Generating…' : insights ? 'Regenerate' : 'Generate AI Insights'}
          </button>
        </div>

        {insightsError && (
          <div className="flex items-center gap-2 text-[13px] text-red-600">
            <CircleX className="h-4 w-4" /> {insightsError}
          </div>
        )}

        {insights ? (
         <InsightsBody text={insights} />
        ) : (
          !insightsLoading && (
            <p className="flex items-center gap-2 text-[13px] text-gray-400">
              <TriangleAlert className="h-4 w-4" />
              Click the button to generate a summary for this period.
            </p>
          )
        )}
      </div>
    </div>
  );
}