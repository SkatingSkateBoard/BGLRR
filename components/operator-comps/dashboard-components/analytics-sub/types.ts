export type Granularity = 'hour' | 'day' | 'month';

export interface AnalyticsKpis {
  total_reports: number;
  resolved_count: number;
  cancelled_count: number;
  active_count: number;
  avg_dispatch_seconds: number | null;
  avg_resolution_seconds: number | null;
}

export interface CategoryCount {
  category: string;
  count: number;
}

export interface TimelinePoint {
  label: string;
  timestamp: string;
  total: number;
  crime: number;
  fire: number;
  medical: number;
  disaster: number;
  missing_person: number;
}

export interface TopStreet {
  street: string;
  total: number;
  crime: number;
  fire: number;
  medical: number;
  disaster: number;
  missing_person: number;
}

export interface Hotspot {
  id: number;
  category: string;
  status: string;
  is_pinned: boolean;
  location_label: string;
  lat: number;
  lng: number;
  created_at: string;
  summary: string | null;
}

export interface AnalyticsResponse {
  kpis: AnalyticsKpis;
  by_category: CategoryCount[];
  timeline: TimelinePoint[];
  top_streets: TopStreet[];
  hotspots: Hotspot[];
}

export const CATEGORY_META: Record<string, { label: string; color: string }> = {
  fire: { label: 'Fire', color: '#f97316' },
  medical: { label: 'Medical', color: '#ef4444' },
  crime: { label: 'Crime', color: '#6366f1' },
  disaster: { label: 'Disaster', color: '#eab308' },
  missing_person: { label: 'Missing Person', color: '#14b8a6' },
};

export const SERIES_KEYS = ['fire', 'medical', 'crime', 'disaster', 'missing_person'] as const;