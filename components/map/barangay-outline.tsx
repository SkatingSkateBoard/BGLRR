"use client";

import { Polygon } from "react-leaflet";
import { BARANGAY_BOUNDARY } from "@/lib/barangay";

// The outline is stored as [lng, lat]; Leaflet wants [lat, lng].
const POSITIONS: [number, number][] = BARANGAY_BOUNDARY.map(([lng, lat]) => [lat, lng]);

/** Draws the Greater Lagro boundary on any Leaflet map. Renders nothing if the outline is not set. */
export default function BarangayOutline() {
  if (POSITIONS.length === 0) return null;
  return (
    <Polygon
      positions={POSITIONS}
      pathOptions={{ color: "#4f46e5", weight: 2, fillOpacity: 0.06, interactive: false }}
    />
  );
}