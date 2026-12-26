// Server-only. Turns coordinates into a street and area name using OpenStreetMap's Nominatim.
// Usage policy: identify the app in the User-Agent, keep lookups occasional, and credit OSM.

const NOMINATIM_REVERSE = "https://nominatim.openstreetmap.org/reverse";
const USER_AGENT = "BGLRR-RapidResponse/1.0 (Barangay Greater Lagro emergency system)";

type NominatimAddress = {
  road?: string;
  pedestrian?: string;
  neighbourhood?: string;
  suburb?: string;
  village?: string;
  city_district?: string;
};

export async function reverseLabel(lat: number, lng: number): Promise<string | null> {
  try {
    const url = new URL(NOMINATIM_REVERSE);
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lng));
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("zoom", "17");
    url.searchParams.set("addressdetails", "1");

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;

    const data: { address?: NominatimAddress } = await res.json();
    const a = data.address;
    if (!a) return null;

    const street = a.road ?? a.pedestrian ?? null;
    const area = a.neighbourhood ?? a.suburb ?? a.village ?? a.city_district ?? null;
    const label = [street, area].filter(Boolean).join(", ");
    return label || null;
  } catch {
    // A failed lookup should never block a report.
    return null;
  }
}