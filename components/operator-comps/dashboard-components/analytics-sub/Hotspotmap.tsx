"use client";

import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { Hotspot } from "./types";
import { CATEGORY_META } from "./types";
import { formatManila } from "./utils";
import BarangayOutline from "@/components/map/barangay-outline";

const DEFAULT_CENTER: [number, number] = [14.7333, 121.06]; // Barangay Greater Lagro
const MAX_ZOOM = 19;
const CLUSTER_PX = 48;
const FALLBACK_COLOR = "#94a3b8";

interface Cluster {
  key: string;
  lat: number;
  lng: number;
  items: Hotspot[];
}

function colorOf(category: string) {
  return CATEGORY_META[category]?.color ?? FALLBACK_COLOR;
}

function labelOf(category: string) {
  return CATEGORY_META[category]?.label ?? category;
}

/** Groups hotspots that land within CLUSTER_PX of each other at the given zoom. */
function buildClusters(map: L.Map, items: Hotspot[], zoom: number): Cluster[] {
  const cells = new Map<string, Hotspot[]>();
  for (const h of items) {
    const p = map.project([h.lat, h.lng], zoom);
    const key = `${Math.floor(p.x / CLUSTER_PX)}:${Math.floor(p.y / CLUSTER_PX)}`;
    const list = cells.get(key);
    if (list) list.push(h);
    else cells.set(key, [h]);
  }
  return Array.from(cells, ([key, list]) => ({
    key: list.length === 1 ? `h-${list[0].id}` : `c-${key}`,
    lat: list.reduce((s, h) => s + h.lat, 0) / list.length,
    lng: list.reduce((s, h) => s + h.lng, 0) / list.length,
    items: list,
  }));
}

function dominantColor(items: Hotspot[]) {
  const counts = new Map<string, number>();
  for (const h of items)
    counts.set(h.category, (counts.get(h.category) ?? 0) + 1);
  let best = items[0].category;
  let bestCount = 0;
  counts.forEach((n, cat) => {
    if (n > bestCount) {
      best = cat;
      bestCount = n;
    }
  });
  return colorOf(best);
}

function clusterIcon(count: number, color: string) {
  const size = count < 10 ? 34 : count < 100 ? 42 : 50;
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    html: `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 0 0 5px ${color}40;color:#fff;font-size:13px;font-weight:700;">${count}</div>`,
  });
}

function IncidentDetails({ h }: { h: Hotspot }) {
  return (
    <div className="min-w-[210px] space-y-1 text-[13px]">
      <p className="font-semibold text-gray-900">{h.location_label}</p>
      <p>
        <span className="font-medium" style={{ color: colorOf(h.category) }}>
          {labelOf(h.category)}
        </span>{" "}
        · {h.status}
      </p>
      <p>Resident pinned: {h.is_pinned ? "Yes" : "No"}</p>
      <p className="text-gray-500">{formatManila(h.created_at)}</p>
      {h.summary && <p className="text-gray-600">{h.summary}</p>}
    </div>
  );
}

/** Fits the view to all pins whenever the data changes. */
function FitToHotspots({ hotspots }: { hotspots: Hotspot[] }) {
  const map = useMap();
  useEffect(() => {
    if (hotspots.length === 0) {
      map.setView(DEFAULT_CENTER, 15);
    } else if (hotspots.length === 1) {
      map.setView([hotspots[0].lat, hotspots[0].lng], 16);
    } else {
      map.fitBounds(
        L.latLngBounds(hotspots.map((h) => [h.lat, h.lng] as [number, number])),
        { padding: [40, 40], maxZoom: 17 },
      );
    }
  }, [hotspots, map]);
  return null;
}

/** Keeps tiles correct when the card changes size. */
function KeepSized() {
  const map = useMap();
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

function ClusterLayer({ hotspots }: { hotspots: Hotspot[] }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });

  const clusters = useMemo(
    () => buildClusters(map, hotspots, zoom),
    [map, hotspots, zoom],
  );

  return (
    <>
      {clusters.map((c) => {
        if (c.items.length === 1) {
          const h = c.items[0];
          const color = colorOf(h.category);
          return (
            <CircleMarker
              key={c.key}
              center={[h.lat, h.lng]}
              radius={9}
              pathOptions={{
                color: "#ffffff",
                weight: 2,
                fillColor: color,
                fillOpacity: 0.9,
              }}
            >
              <Popup>
                <IncidentDetails h={h} />
              </Popup>
            </CircleMarker>
          );
        }

        const sameSpot = c.items.every(
          (h) =>
            h.lat.toFixed(6) === c.items[0].lat.toFixed(6) &&
            h.lng.toFixed(6) === c.items[0].lng.toFixed(6),
        );
        const canSplit = zoom < MAX_ZOOM && !sameSpot;
        const icon = clusterIcon(c.items.length, dominantColor(c.items));

        if (canSplit) {
          return (
            <Marker
              key={c.key}
              position={[c.lat, c.lng]}
              icon={icon}
              eventHandlers={{
                click: () =>
                  map.fitBounds(
                    L.latLngBounds(
                      c.items.map((h) => [h.lat, h.lng] as [number, number]),
                    ),
                    { padding: [60, 60], maxZoom: MAX_ZOOM },
                  ),
              }}
            />
          );
        }

        // Pins that can't be separated: list them in a popup.
        return (
          <Marker key={c.key} position={[c.lat, c.lng]} icon={icon}>
            <Popup>
              <div className="min-w-[230px]">
                <p className="mb-2 text-[13px] font-semibold text-gray-900">
                  {c.items.length} incidents here
                </p>
                <ul className="max-h-48 space-y-2 overflow-y-auto pr-1">
                  {c.items.map((h) => (
                    <li
                      key={h.id}
                      className="border-t border-gray-100 pt-2 first:border-0 first:pt-0"
                    >
                      <IncidentDetails h={h} />
                    </li>
                  ))}
                </ul>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}

export default function HotspotMap({ hotspots }: { hotspots: Hotspot[] }) {
  const valid = useMemo(
    () =>
      hotspots
        .map((h) => ({ ...h, lat: Number(h.lat), lng: Number(h.lng) }))
        .filter((h) => Number.isFinite(h.lat) && Number.isFinite(h.lng)),
    [hotspots],
  );

  return (
    <MapContainer
      attributionControl={false}
      center={DEFAULT_CENTER}
      zoom={15}
      maxZoom={MAX_ZOOM}
      className="h-full w-full"
      scrollWheelZoom
    >
      <BarangayOutline />
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={MAX_ZOOM}
      />
      <KeepSized />
      <FitToHotspots hotspots={valid} />
      <ClusterLayer hotspots={valid} />
    </MapContainer>
  );
}
