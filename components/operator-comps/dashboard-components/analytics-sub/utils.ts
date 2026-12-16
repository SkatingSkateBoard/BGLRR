import type { Granularity } from './types';

export type FilterMode = 'year' | 'month' | 'day';

export interface RangeParams {
  key: string;
  p_start: string;
  p_end: string;
  p_granularity: Granularity;
}

/** Today's date in Philippine Time, as YYYY-MM-DD. */
export function todayManila(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Builds RPC params with explicit +08:00 offsets. */
export function buildRange(mode: FilterMode, year: number, month: number, day: string): RangeParams {
  let p_start: string;
  let p_end: string;
  let p_granularity: Granularity;

  if (mode === 'year') {
    p_start = `${year}-01-01T00:00:00+08:00`;
    p_end = `${year}-12-31T23:59:59+08:00`;
    p_granularity = 'month';
  } else if (mode === 'month') {
    const mm = String(month).padStart(2, '0');
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    p_start = `${year}-${mm}-01T00:00:00+08:00`;
    p_end = `${year}-${mm}-${String(lastDay).padStart(2, '0')}T23:59:59+08:00`;
    p_granularity = 'day';
  } else {
    p_start = `${day}T00:00:00+08:00`;
    p_end = `${day}T23:59:59+08:00`;
    p_granularity = 'hour';
  }

  return {
    key: `${p_start}_${p_end}_${p_granularity}`,
    p_start,
    p_end,
    p_granularity,
  };
}

/** 2m 15s style. */
export function formatDuration(seconds: number | null): string {
  if (seconds == null) return 'N/A';
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

/** Formatted in Manila time. */
export function formatManila(iso: string): string {
  return new Date(iso).toLocaleString('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}