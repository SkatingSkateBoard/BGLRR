"use client";

import { useEffect } from "react";
import { divIcon, type Marker as LeafletMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents, ZoomControl } from "react-leaflet";

export type LatLng = { lat: number; lng: number };
export type FlyTarget = LatLng & { key: number };

const pinIcon = divIcon({
  className: "",
  html: `<div style="width:110px;height:30px;display:flex;align-items:center;justify-content:center"><div style="background:#dc2626;color:#fff;font:700 11px system-ui;padding:5px 10px;border-radius:9999px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);white-space:nowrap">Emergency</div></div>`,
  iconSize: [110, 30],
  iconAnchor: [55, 15],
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
    </div>
  );
}