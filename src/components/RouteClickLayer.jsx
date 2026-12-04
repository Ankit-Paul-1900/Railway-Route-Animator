import { useMapEvents } from "react-leaflet";

export default function RouteClickLayer({ onAddPoint, enabled }) {
  useMapEvents({
    click(event) {
      if (enabled) onAddPoint([event.latlng.lat, event.latlng.lng]);
    }
  });
  return null;
}
