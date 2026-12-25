"use client";

import { useEffect } from "react";
import { divIcon, type Marker as LeafletMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, Polygon, TileLayer, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import { BARANGAY_BOUNDARY, ENFORCE_BARANGAY_BOUNDARY, isInsideBarangay } from "@/lib/barangay";

export type LatLng = { lat: number; lng: number };
export type FlyTarget = LatLng & { key: number };

// The outline is stored as [lng, lat]; Leaflet wants [lat, lng].
const OUTLINE: [number, number][] = BARANGAY_BOUNDARY.map(([lng, lat]) => [lat, lng]);

const pinIcon = divIcon({
  className: "",
  html: `
    <style>
      @keyframes emgPulse {
        from { transform: scale(0.3); opacity: 0.8; }
        to   { transform: scale(1.6); opacity: 0; }
      }
    </style>
    <div style="position:relative;width:56px;height:64px">
      <span style="position:absolute;left:8px;top:45px;width:40px;height:16px;border-radius:9999px;background:rgba(220,38,38,.45);animation:emgPulse 1.8s ease-out infinite"></span>
      <svg width="40" height="52" viewBox="0 0 40 52" style="position:absolute;left:8px;top:2px;filter:drop-shadow(0 4px 5px rgba(0,0,0,.35))">
        <defs>
          <linearGradient id="emgPinGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#f26a6a"/>
            <stop offset="1" stop-color="#b52626"/>
          </linearGradient>
        </defs>
        <path d="M20 1C9.5 1 1 9.5 1 20c0 13.5 19 31 19 31s19-17.5 19-31C39 9.5 30.5 1 20 1z" fill="url(#emgPinGrad)" stroke="#fff" stroke-width="2.5"/>
        <path d="M20 11v18M11 20h18" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
      </svg>
    </div>`,
  iconSize: [56, 64],
  iconAnchor: [28, 53],
});

/** Flies the map to a new target when the user picks a search result or taps "Ibalik sa GPS ko". */
function Recenter({ target }: { target: FlyTarget | null }) {
  const map = useMap();

  useEffect(() => {
    if (!target) return;
    map.flyTo([target.lat, target.lng], 17, { duration: 0.8 });
  }, [map, target]);

  return null;
}

/** Tapping anywhere on the map moves the pin there. */
function TapToPin({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({
    click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }),
  });
  return null;
}

export default function ReportMap({
  pin,
  fallbackCenter,
  target,
  onPinChange,
  className = "h-64 rounded-2xl",
}: {
  pin: LatLng | null;
  fallbackCenter: LatLng;
  target: FlyTarget | null;
  onPinChange: (p: LatLng) => void;
  className?: string;
}) {
  const center: [number, number] = pin
    ? [pin.lat, pin.lng]
    : [fallbackCenter.lat, fallbackCenter.lng];

  return (
    <div className={`relative w-full overflow-hidden ${className}`}>
      <MapContainer
        center={center}
        zoom={pin ? 17 : 15}
        zoomControl={false}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        {OUTLINE.length > 0 && (
          <Polygon positions={OUTLINE} pathOptions={{ color: "#4f46e5", weight: 2, fillOpacity: 0.06 }} />
        )}

        {pin && (
          <Marker
            position={[pin.lat, pin.lng]}
            icon={pinIcon}
            draggable
            eventHandlers={{
              dragend: (e) => {
                const marker = e.target as LeafletMarker;
                const ll = marker.getLatLng();
                onPinChange({ lat: ll.lat, lng: ll.lng });
              },
            }}
          />
        )}

        <ZoomControl position="bottomright" />
        <TapToPin onPick={onPinChange} />
        <Recenter target={target} />
      </MapContainer>

      {/* Shows inside/outside once the check is on. Border residents within the buffer count as inside. */}
      {ENFORCE_BARANGAY_BOUNDARY && pin && (
        <div
          className={`pointer-events-none absolute left-3 top-3 z-[500] rounded-full px-3 py-1 text-xs font-semibold text-white shadow ${
            isInsideBarangay(pin.lat, pin.lng) ? "bg-emerald-600" : "bg-red-600"
          }`}
        >
          {isInsideBarangay(pin.lat, pin.lng) ? "Inside Greater Lagro" : "Outside Greater Lagro"}
        </div>
      )}
    </div>
  );
}