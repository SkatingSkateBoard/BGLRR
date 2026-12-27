"use client";

import { useEffect } from "react";
import { divIcon, type Marker as LeafletMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import { ENFORCE_BARANGAY_BOUNDARY, isInsideBarangay } from "@/lib/barangay";
import BarangayOutline from "@/components/map/barangay-outline";

export type LatLng = { lat: number; lng: number };
export type FlyTarget = LatLng & { key: number };

// Red map pin with a soft ground shadow, a pulse under the tip, and a drop-in animation.
// The tip of the pin sits exactly on the location.
const pinIcon = divIcon({
  className: "",
  html: `
    <style>
      @keyframes emgPulse {
        from { transform: scale(0.4); opacity: 0.7; }
        to   { transform: scale(2); opacity: 0; }
      }
      @keyframes emgDrop {
        0%   { transform: translateY(-16px); opacity: 0; }
        60%  { transform: translateY(2px);   opacity: 1; }
        100% { transform: translateY(0); }
      }
    </style>
    <div style="position:relative;width:56px;height:64px">
      <span style="position:absolute;left:14px;top:46px;width:28px;height:10px;border-radius:9999px;background:rgba(220,38,38,.4);animation:emgPulse 1.8s ease-out infinite"></span>
      <span style="position:absolute;left:17px;top:47px;width:22px;height:8px;border-radius:9999px;background:rgba(0,0,0,.28);filter:blur(2px)"></span>
      <div style="position:absolute;left:8px;top:0;width:40px;height:52px;animation:emgDrop .4s ease-out">
        <svg width="40" height="52" viewBox="0 0 40 52" style="display:block;filter:drop-shadow(0 3px 4px rgba(0,0,0,.3))">
          <defs>
            <linearGradient id="emgPinGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#f26a6a"/>
              <stop offset="1" stop-color="#b52626"/>
            </linearGradient>
          </defs>
          <path d="M20 1C9.5 1 1 9.5 1 20c0 13.5 19 31 19 31s19-17.5 19-31C39 9.5 30.5 1 20 1z" fill="url(#emgPinGrad)" stroke="#fff" stroke-width="2.5"/>
          <circle cx="20" cy="20" r="8" fill="#fff"/>
          <path d="M20 15.5v9M15.5 20h9" stroke="#b52626" stroke-width="3.2" stroke-linecap="round"/>
        </svg>
      </div>
    </div>`,
  iconSize: [56, 64],
  iconAnchor: [28, 51],
});

// True when a point may be used as the pin. Always true while the boundary check is off.
function allowed(p: LatLng) {
  return !ENFORCE_BARANGAY_BOUNDARY || isInsideBarangay(p.lat, p.lng);
}

/** Flies the map to a new target when the user picks a search result or taps "Kunin lokasyon ko". */
function Recenter({ target }: { target: FlyTarget | null }) {
  const map = useMap();

  useEffect(() => {
    if (!target) return;
    map.flyTo([target.lat, target.lng], 17, { duration: 0.8 });
  }, [map, target]);

  return null;
}

/** Tapping the map moves the pin there, unless the spot is outside the barangay. */
function TapToPin({
  onPick,
  onOutside,
}: {
  onPick: (p: LatLng) => void;
  onOutside: () => void;
}) {
  useMapEvents({
    click: (e) => {
      const p = { lat: e.latlng.lat, lng: e.latlng.lng };
      if (allowed(p)) onPick(p);
      else onOutside();
    },
  });
  return null;
}

export default function ReportMap({
  pin,
  fallbackCenter,
  target,
  onPinChange,
  onOutside,
  notice = null,
  className = "h-64 rounded-2xl",
}: {
  pin: LatLng | null;
  fallbackCenter: LatLng;
  target: FlyTarget | null;
  onPinChange: (p: LatLng) => void;
  onOutside: () => void;
  notice?: string | null;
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

        <BarangayOutline />

        {pin && (
          <Marker
            position={[pin.lat, pin.lng]}
            icon={pinIcon}
            draggable
            eventHandlers={{
              dragend: (e) => {
                const marker = e.target as LeafletMarker;
                const ll = marker.getLatLng();
                const next = { lat: ll.lat, lng: ll.lng };
                if (allowed(next)) {
                  onPinChange(next);
                } else {
                  // Snap back to the last allowed spot.
                  marker.setLatLng([pin.lat, pin.lng]);
                  onOutside();
                }
              },
            }}
          />
        )}

        <ZoomControl position="bottomright" />
        <TapToPin onPick={onPinChange} onOutside={onOutside} />
        <Recenter target={target} />
      </MapContainer>

      {/* Short notice that disappears by itself */}
      {notice && (
        <div
          role="status"
          className="pointer-events-none absolute left-1/2 top-20 z-[700] w-[85%] -translate-x-1/2 rounded-xl bg-zinc-900/90 px-3 py-2 text-center text-xs font-medium text-white shadow"
        >
          {notice}
        </div>
      )}
    </div>
  );
}