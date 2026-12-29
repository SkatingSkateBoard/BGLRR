"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { divIcon, latLngBounds, type Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { GREATER_LAGRO_CENTER } from "@/lib/barangay";
import BarangayOutline from "@/components/map/barangay-outline";

type LatLng = { lat: number; lng: number };
// 'incident' is the pinned emergency location. 'operator' is the "you are here" pin.
type PinKey = "incident" | "resident" | "responder" | "operator" | "backup";
// `id` is only needed when a key repeats (several backups). It keeps React keys unique.
type Pin = { key: PinKey; id?: string; lat: number; lng: number };
type EdgePin = Pin & { x: number; y: number };
type Focus = { lat: number; lng: number; nonce: number };

// Distance from the container edge for edge buttons, in pixels.
const EDGE_MARGIN = 28;

const makeIcon = (color: string, label: string) =>
  divIcon({
    className: "",
    html: `<div style="background:${color};height:28px;min-width:28px;padding:0 6px;border-radius:9999px;border:3px solid white;box-shadow:0 0 0 2px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;color:white;font:700 11px system-ui;white-space:nowrap">${label}</div>`,
    iconSize: [36, 28],
    iconAnchor: [18, 14],
  });

const PIN_STYLE: Record<
  PinKey,
  { color: string; label: string; icon: ReturnType<typeof makeIcon> }
> = {
  incident: {
    color: "#ea580c",
    label: "EMG",
    icon: makeIcon("#ea580c", "EMG"),
  },
  resident: { color: "#dc2626", label: "R", icon: makeIcon("#dc2626", "R") },
  responder: {
    color: "#059669",
    label: "RSP",
    icon: makeIcon("#059669", "RSP"),
  },
  operator: {
    color: "#7c3aed",
    label: "YOU",
    icon: makeIcon("#7c3aed", "YOU"),
  },
  backup: { color: "#d97706", label: "BKP", icon: makeIcon("#d97706", "BKP") },
};

/**
 * Fits the map to the pins when a new pin appears (count grows). Plain position
 * updates don't refit, so panning isn't interrupted.
 */
function FitOnce({ points }: { points: [number, number][] }) {
  const map = useMap();
  const [fittedCount, setFittedCount] = useState(0);

  useEffect(() => {
    if (points.length === 0 || points.length <= fittedCount) return;
    setFittedCount(points.length);

    if (points.length === 1) {
      map.setView(points[0], 17);
    } else {
      map.fitBounds(latLngBounds(points), { padding: [40, 40], maxZoom: 18 });
    }
    // Only runs when the number of pins grows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, points.length]);

  return null;
}

/**
 * Fits the map to a newly calculated route. `routeKey` changes only when a
 * new route is calculated, so trimming the line never refits the map.
 */
function FitRoute({
  route,
  routeKey,
}: {
  route: [number, number][] | null;
  routeKey: unknown;
}) {
  const map = useMap();

  useEffect(() => {
    if (!route || route.length < 2 || !routeKey) return;
    map.fitBounds(latLngBounds(route), { padding: [48, 48], maxZoom: 17 });
    // Only refit on a new route, not on every trimmed update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, routeKey]);

  return null;
}

/** Recenters the map when `focus` changes (the pin button on the Emergencies screen). */
function FocusOn({ focus }: { focus: Focus | null }) {
  const map = useMap();

  useEffect(() => {
    if (!focus) return;
    map.setView([focus.lat, focus.lng], Math.max(map.getZoom(), 17));
  }, [map, focus]);

  return null;
}

function computeEdges(map: LeafletMap, pins: Pin[]): EdgePin[] {
  const size = map.getSize();
  const cx = size.x / 2;
  const cy = size.y / 2;
  const edges: EdgePin[] = [];

  for (const pin of pins) {
    const p = map.latLngToContainerPoint([pin.lat, pin.lng]);
    const inside = p.x >= 0 && p.x <= size.x && p.y >= 0 && p.y <= size.y;
    if (inside) continue;

    const dx = p.x - cx;
    const dy = p.y - cy;
    const sx = dx !== 0 ? (cx - EDGE_MARGIN) / Math.abs(dx) : Infinity;
    const sy = dy !== 0 ? (cy - EDGE_MARGIN) / Math.abs(dy) : Infinity;
    const s = Math.min(sx, sy);

    edges.push({ ...pin, x: cx + dx * s, y: cy + dy * s });
  }

  return edges;
}

/** Edge buttons for pins outside the view. Tapping one pans to that pin. */
function EdgePins({ pins }: { pins: Pin[] }) {
  const map = useMap();
  const [edges, setEdges] = useState<EdgePin[]>([]);

  const update = useCallback(() => {
    setEdges(computeEdges(map, pins));
  }, [map, pins]);

  useEffect(() => {
    update();
  }, [update]);

  useMapEvents({
    move: update,
    zoom: update,
    resize: update,
  });

  return createPortal(
    edges.map((e) => {
      const style = PIN_STYLE[e.key];
      return (
        <button
          key={e.id ?? e.key}
          type="button"
          title={`Show ${style.label}`}
          onClick={() => map.panTo([e.lat, e.lng])}
          style={{
            left: e.x,
            top: e.y,
            transform: "translate(-50%, -50%)",
            backgroundColor: style.color,
            minWidth: 36,
            zIndex: 1000,
          }}
          className="absolute flex h-9 items-center justify-center rounded-full border-2 border-white px-2 text-xs font-bold text-white shadow-lg"
        >
          {style.label}
        </button>
      );
    }),
    map.getContainer(),
  );
}

const EMPTY_BACKUPS: LatLng[] = [];

export default function CallMap({
  incident,
  resident,
  responder,
  operator,
  backups = EMPTY_BACKUPS,
  route,
  routeKey,
  className = "h-72 w-full",
  focus = null,
}: {
  incident?: LatLng | null;
  resident: LatLng | null;
  responder: LatLng | null;
  operator?: LatLng | null;
  backups?: LatLng[];
  route?: [number, number][] | null;
  routeKey?: unknown;
  className?: string;
  focus?: Focus | null;
}) {
  const pins = useMemo<Pin[]>(() => {
    const list: Pin[] = [];
    if (incident)
      list.push({ key: "incident", lat: incident.lat, lng: incident.lng });
    if (resident)
      list.push({ key: "resident", lat: resident.lat, lng: resident.lng });
    if (responder)
      list.push({ key: "responder", lat: responder.lat, lng: responder.lng });
    if (operator)
      list.push({ key: "operator", lat: operator.lat, lng: operator.lng });
    backups.forEach((b, i) =>
      list.push({ key: "backup", id: `backup-${i}`, lat: b.lat, lng: b.lng }),
    );
    return list;
  }, [incident, resident, responder, operator, backups]);

  const points = useMemo(
    () => pins.map((p) => [p.lat, p.lng] as [number, number]),
    [pins],
  );
  // With no pins yet, show Greater Lagro instead of the whole world.
  const start: [number, number] = points[0] ?? [
    GREATER_LAGRO_CENTER.lat,
    GREATER_LAGRO_CENTER.lng,
  ];

  return (
    <div className={`relative overflow-hidden rounded-2xl ${className}`}>
      <MapContainer
        attributionControl={false}
        center={start}
        zoom={points.length ? 16 : 15}
        style={{ height: "100%", width: "100%" }}
      >
        <BarangayOutline />
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        {/* White casing first, then the blue line on top, so the route reads on any street color. */}
        {route && route.length > 1 && (
          <>
            <Polyline
              positions={route}
              pathOptions={{
                color: "#ffffff",
                weight: 9,
                opacity: 0.95,
                lineCap: "round",
                lineJoin: "round",
              }}
            />
            <Polyline
              positions={route}
              pathOptions={{
                color: "#2563eb",
                weight: 5,
                opacity: 1,
                lineCap: "round",
                lineJoin: "round",
              }}
            />
          </>
        )}

        {pins.map((p) => (
          <Marker
            key={p.id ?? p.key}
            position={[p.lat, p.lng]}
            icon={PIN_STYLE[p.key].icon}
          />
        ))}

        <FitOnce points={points} />
        <FitRoute route={route ?? null} routeKey={routeKey} />
        <EdgePins pins={pins} />
        <FocusOn focus={focus} />
      </MapContainer>
    </div>
  );
}
