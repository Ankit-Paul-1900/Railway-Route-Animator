export const initialCenter = [22.5, 82.5];
export const selectedRouteColor = "#f59e0b";

export function exportRouteCollection(routes) {
  return {
    type: "FeatureCollection",
    features: routes.filter((route) => route.points.length >= 2).map((route) => ({
      type: "Feature",
      properties: { name: route.name, trainType: route.trainType, color: route.color },
      geometry: {
        type: "LineString",
        coordinates: route.points.map(([lat, lng]) => [lng, lat])
      }
    }))
  };
}

export function readRouteFeature(data) {
  const geometry = data?.type === "Feature" ? data.geometry : data;
  const coordinates = geometry?.coordinates;
  if (geometry?.type !== "LineString" || !Array.isArray(coordinates) || coordinates.length < 2 ||
    coordinates.some((position) => !Array.isArray(position) || !Number.isFinite(position[0]) || !Number.isFinite(position[1]))) {
    throw new Error("Invalid route LineString");
  }

  const color = data.properties?.color;
  return {
    points: coordinates.map(([lng, lat]) => [lat, lng]),
    name: data.properties?.name,
    trainType: data.properties?.trainType,
    color: typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : undefined
  };
}

function haversine(a, b) {
  const rad = Math.PI / 180;
  const lat1 = a[0] * rad, lat2 = b[0] * rad;
  const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function bearingBetween(a, b) {
  const rad = Math.PI / 180;
  const lat1 = a[0] * rad, lat2 = b[0] * rad;
  const dLng = (b[1] - a[1]) * rad;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export function buildSegments(points) {
  let distance = 0;
  return points.slice(0, -1).map((start, index) => {
    const end = points[index + 1];
    const length = haversine(start, end);
    const segment = { start, end, length, startDistance: distance };
    distance += length;
    return segment;
  });
}

export function positionAt(points, segments, distance) {
  if (!points.length) return null;
  if (!segments.length) return { position: points[0], bearing: 0 };
  for (const segment of segments) {
    if (distance <= segment.startDistance + segment.length) {
      const fraction = segment.length ? Math.max(0, Math.min(1, (distance - segment.startDistance) / segment.length)) : 0;
      return {
        position: [
          segment.start[0] + (segment.end[0] - segment.start[0]) * fraction,
          segment.start[1] + (segment.end[1] - segment.start[1]) * fraction
        ],
        bearing: bearingBetween(segment.start, segment.end)
      };
    }
  }
  const last = segments[segments.length - 1];
  return { position: points[points.length - 1], bearing: bearingBetween(last.start, last.end) };
}

export function formatDistance(meters) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
}
