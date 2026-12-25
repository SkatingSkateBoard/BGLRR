'use client';

// components/responder/team-map.tsx
// Map of the incident team: one labeled pin per person, plus the resident pin.

import { useEffect, useMemo } from 'react';
import { divIcon, latLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import BarangayOutline from '@/components/map/barangay-outline';
import { GREATER_LAGRO_CENTER } from '@/lib/barangay';

export type MapPin = { key: string; label: string; color: string; lat: number; lng: number };

const makeIcon = (color: string, label: string) =>
  divIcon({
    className: '',
    html: `<div style="background:${color};height:28px;min-width:28px;padding:0 6px;border-radius:9999px;border:3px solid white;box-shadow:0 0 0 2px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;color:white;font:700 11px system-ui;white-space:nowrap">${label}</div>`,
    iconSize: [36, 28],
    iconAnchor: [18, 14],
  });

// Fits the map when the number of pins grows. Position updates don't refit,
// so the map isn't pulled away while someone is panning.
function FitToPins({ pins }: { pins: MapPin[] }) {
  const map = useMap();
  const count = pins.length;

  useEffect(() => {
    if (count === 0) return;
    const pts = pins.map((p) => [p.lat, p.lng] as [number, number]);
    if (pts.length === 1) {
      map.setView(pts[0], 17);
    } else {
      map.fitBounds(latLngBounds(pts), { padding: [40, 40], maxZoom: 18 });
    }
    // Only refit when the number of pins changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, count]);

  return null;
}

export default function TeamMap({ pins, className = 'h-80 w-full' }: { pins: MapPin[]; className?: string }) {
  const icons = useMemo(() => pins.map((p) => makeIcon(p.color, p.label)), [pins]);
  const start: [number, number] = pins[0]
    ? [pins[0].lat, pins[0].lng]
    : [GREATER_LAGRO_CENTER.lat, GREATER_LAGRO_CENTER.lng];

  return (
    <div className={`relative overflow-hidden rounded-2xl ${className}`}>
      <MapContainer center={start} zoom={pins.length ? 16 : 15} style={{ height: '100%', width: '100%' }}>
        <BarangayOutline />
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        {pins.map((p, i) => (
          <Marker key={p.key} position={[p.lat, p.lng]} icon={icons[i]} />
        ))}
        <FitToPins pins={pins} />
      </MapContainer>
    </div>
  );
}