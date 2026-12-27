"use client";

import { useEffect } from "react";
import { divIcon, type Marker as LeafletMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import { ENFORCE_BARANGAY_BOUNDARY, isInsideBarangay } from "@/lib/barangay";
import BarangayOutline from "@/components/map/barangay-outline";

export type LatLng = { lat: number; lng: number };
export type FlyTarget = LatLng & { key: number };

// Minimal red dot pin.
const pinIcon = divIcon({
  className: "",
  html: `<div style="width:22px;height:22px;border-radius:9999px;background:#dc2626;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)"></div>`,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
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