'use client';

import { useEffect, useRef } from 'react';
import { divIcon, latLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';

type LatLng = { lat: number; lng: number };

// Custom dot icons. Leaflet's default marker PNGs often break under bundlers,
// and a divIcon avoids that asset problem entirely.
const makeIcon = (color: string, label: string) =>
  divIcon({
    className: '',
    html: `<div style="background:${color};width:28px;height:28px;border-radius:9999px;border:3px solid white;box-shadow:0 0 0 2px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;color:white;font:700 11px system-ui">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });

const RESIDENT_ICON = makeIcon('#dc2626', 'R');
const RESPONDER_ICON = makeIcon('#059669', 'Y');

// Fits the map to the pins once, when they first appear.
// Refitting on every update would fight the user's panning.
function FitOnce({ points }: { points: [number, number][] }) {
  const map = useMap();
  const didFit = useRef(false);

  useEffect(() => {
    if (didFit.current || points.length === 0) return;
    didFit.current = true;
    if (points.length === 1) {
      map.setView(points[0], 17);
    } else {
      map.fitBounds(latLngBounds(points), { padding: [40, 40], maxZoom: 18 });
    }
  }, [map, points]);

  return null;
}

export default function CallMap({
  resident,
  responder,
}: {
  resident: LatLng | null;
  responder: LatLng | null;
}) {
  const points: [number, number][] = [];
  if (resident) points.push([resident.lat, resident.lng]);
  if (responder) points.push([responder.lat, responder.lng]);

  const start: [number, number] = points[0] ?? [0, 0];

  return (
    <div className="h-72 w-full overflow-hidden rounded-2xl">
      <MapContainer center={start} zoom={points.length ? 16 : 2} style={{ height: '100%', width: '100%' }}>
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        {resident && (
          <Marker position={[resident.lat, resident.lng]} icon={RESIDENT_ICON} />
        )}
        {responder && (
          <Marker position={[responder.lat, responder.lng]} icon={RESPONDER_ICON} />
        )}

        <FitOnce points={points} />
      </MapContainer>
    </div>
  );
}