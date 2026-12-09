export type GeoResult = { label: string; lat: number; lng: number };

export async function searchPlaces(query: string): Promise<GeoResult[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "5");
  url.searchParams.set("countrycodes", "ph");

  // Browsers send a Referer automatically. A custom User-Agent can't be set from the browser.
  const res = await fetch(url.toString(), {
    headers: { "Accept-Language": "en" },
  });
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);

  const data: { display_name: string; lat: string; lon: string }[] = await res.json();
  return data.map((d) => ({
    label: d.display_name,
    lat: Number(d.lat),
    lng: Number(d.lon),
  }));
}