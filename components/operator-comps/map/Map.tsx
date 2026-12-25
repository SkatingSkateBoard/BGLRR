"use client";

import { useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import BarangayOutline from "@/components/map/barangay-outline";
import L, { type LatLngTuple } from "leaflet";
import "leaflet/dist/leaflet.css";

import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

const toUrl = (img: string | { src: string }) =>
  typeof img === "string" ? img : img.src;

const defaultIcon = L.icon({
  iconUrl: toUrl(markerIcon),
  iconRetinaUrl: toUrl(markerIcon2x),
  shadowUrl: toUrl(markerShadow),
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
});

// Assumed shape of summary.pinned / summary.reporter / responder. Adjust if different.
export type MapPoint = { lat: number; lng: number } | null | undefined;

type MapProps = {
  center?: [number, number];
  zoom?: number;
  incident?: MapPoint;
  resident?: MapPoint;
  responder?: MapPoint;
};

// Fits the view to the visible markers whenever they change.
function FitToPoints({ points }: { points: LatLngTuple[] }) {
  const map = useMap();
  const key = points.map((p) => p.join(",")).join("|");

  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 18);
      return;
    }
    map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 18 });
    // `points` is represented by `key`, so the array identity doesn't retrigger the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);

  return null;
}

export default function Map({
  center = [14.727383204246985, 121.06898310048751],
  zoom = 18,
  incident,
  resident,
  responder,
}: MapProps) {
  const markers = [
    { key: "incident", point: incident, label: "Emergency location" },
    { key: "resident", point: resident, label: "Resident" },
    { key: "responder", point: responder, label: "Responder" },
  ].filter(
    (
      m,
    ): m is {
      key: string;
      point: { lat: number; lng: number };
      label: string;
    } => !!m.point,
  );

  const points: LatLngTuple[] = markers.map((m) => [m.point.lat, m.point.lng]);

  return (
    <div
      style={{
        height: "100%",
        width: "100%",
        minHeight: "500px",
        position: "relative",
      }}
    >
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom
        className="h-full w-full absolute inset-0 rounded-xl"
        attributionControl={false}
      >
        <BarangayOutline />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {markers.map((m) => (
          <Marker
            key={m.key}
            position={[m.point.lat, m.point.lng]}
            icon={defaultIcon}
          >
            <Popup>{m.label}</Popup>
          </Marker>
        ))}

        <FitToPoints points={points} />
      </MapContainer>
    </div>
  );
}
