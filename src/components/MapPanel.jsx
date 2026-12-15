import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import {
  MapContainer, TileLayer, Polyline, Marker, useMap
} from "react-leaflet";
import { LocateFixed, Video, Square } from "lucide-react";
import { buildSegments, initialCenter, positionAt, selectedRouteColor } from "../utils/route";
import RouteClickLayer from "./RouteClickLayer";

const endpointIcons = Object.fromEntries(["start", "destination"].map((endpoint) => [
  endpoint,
  L.divIcon({
    className: `route-endpoint route-endpoint--${endpoint}`,
    iconSize: [20, 28],
    iconAnchor: [10, 28]
  })
]));

function SyncMapSize() {
  const map = useMap();

  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);

  return null;
}

function FitRoute({ points, fitSignal }) {
  const map = useMap();
  const lastFitSignal = useRef(fitSignal);
  useEffect(() => {
    if (fitSignal === lastFitSignal.current) return;
    lastFitSignal.current = fitSignal;
    if (fitSignal && points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [55, 55], maxZoom: 10 });
    else if (fitSignal && points.length === 1) map.setView(points[0], 9);
  }, [fitSignal, map, points]);
  return null;
}

function makeTrainIcon(trainType = "express", scale = 1) {
  const trainEmoji = { express: "🚄", metro: "🚇", steam: "🚂", freight: "🚃" }[trainType] || "🚄";
  const iconMarkup = trainType === "classic"
    ? `<svg viewBox="0 0 44 44" aria-hidden="true">
        <path d="M13 5 Q22 1 31 5 L35 12 L35 31 Q22 40 9 31 L9 12 Z" fill="#0284c7" stroke="#fff" stroke-width="2"/>
        <path d="M14 11 H30 V20 H14 Z" fill="#bae6fd"/><path d="M14 24 H30" stroke="#fff" stroke-width="2"/>
        <circle cx="14" cy="33" r="2.3" fill="#facc15"/><circle cx="30" cy="33" r="2.3" fill="#facc15"/>
        <path d="M18 5 L22 1 L26 5" fill="#facc15"/>
      </svg>`
    : `<span>${trainEmoji}</span>`;
  return L.divIcon({
    className: "train-marker-shell",
    html: `<div class="train-marker" style="transform:scale(${scale})" aria-hidden="true">${iconMarkup}</div>`,
    iconSize: [44, 44], iconAnchor: [22, 22]
  });
}

function TrainMarkers({ routes, selectedRouteId, travelledByRoute }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());

  useEffect(() => {
    const updateZoom = () => setZoom(map.getZoom());
    map.on("zoomend", updateZoom);
    return () => map.off("zoomend", updateZoom);
  }, [map]);

  // Keep trains legible when zoomed in, and let them recede as the map zooms out.
  const scale = Math.max(0.38, Math.min(1, 0.38 + (zoom - 3) * 0.062));

  return routes.map((route) => {
    if (!route.points.length) return null;
    const path = route.reversed ? [...route.points].reverse() : route.points;
    const trainPosition = positionAt(path, buildSegments(path), travelledByRoute[route.id] || 0);
    if (!trainPosition) return null;
    const selected = route.id === selectedRouteId;
    const icon = makeTrainIcon(route.trainType, scale);
    return <Marker key={`train-${route.id}`} position={trainPosition.position} icon={icon} interactive={false} zIndexOffset={selected ? 1000 : 500}/>;
  });
}

export default function MapPanel({ routes, selectedRouteId, travelledByRoute, mapProvider, railLayer, drawingEnabled, addPoint, fitSignal, onFit, isPlaying, toast, isRecording, startRecording, stopRecording, mapAreaRef, totalDistance, formatDistance }) {
  const selectedRoute = routes.find((route) => route.id === selectedRouteId) || routes[0];
  const points = selectedRoute?.points || [];
  return (
    <section className="map-panel">
      <div className="map-toolbar">
        <div><span className="map-kicker">LIVE MAP</span><strong>Railway route canvas</strong></div>
        <div className="map-hint"><span className="hint-dot"/> {isPlaying ? "Train is in motion" : "Select points to draw your route"}</div>
        <button className={`map-record ${isRecording ? "recording" : ""}`}
          onClick={isRecording ? stopRecording : startRecording}
          onKeyDown={(event) => {
            if (isRecording && event.key === " ") event.preventDefault();
          }}
          title={isRecording ? "Stop recording (Enter)" : "Record the map area"}>
          {isRecording ? <Square size={13} fill="currentColor"/> : <Video size={15}/>} {isRecording ? "Stop" : "Record map"}
        </button>
        <button className="map-locate" onClick={onFit} title="Fit route"><LocateFixed size={16}/></button>
      </div>
      <div className="map-wrap" ref={mapAreaRef}>
        <MapContainer center={initialCenter} zoom={5} zoomControl doubleClickZoom={false} preferCanvas>
          <SyncMapSize/>
          <TileLayer
            key={mapProvider}
            attribution={mapProvider === "carto"
              ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
              : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
            url={mapProvider === "carto" ? "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png" : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"}
            subdomains={mapProvider === "carto" ? "abcd" : "abc"} maxZoom={mapProvider === "carto" ? 20 : 19}
          />
          {railLayer !== "none" && <TileLayer
            key={`rail-${railLayer}`}
            attribution='&copy; <a href="https://www.openrailwaymap.org/">OpenRailwayMap</a> contributors'
            url={`https://tiles.openrailwaymap.org/${railLayer}/{z}/{x}/{y}.png`} maxZoom={19} opacity={0.9}
          />}
          <RouteClickLayer onAddPoint={addPoint} enabled={drawingEnabled}/>
          <FitRoute points={points} fitSignal={fitSignal}/>
          {routes.map((route, routeIndex) => {
            if (!route.points.length) return null;
            const selected = route.id === selectedRouteId;
            const routeColor = route.color ?? (selected ? selectedRouteColor : ["#8b5cf6", "#06b6d4", "#ec4899", "#84cc16"][routeIndex % 4]);
            const destination = route.points.length > 1 ? route.points[route.points.length - 1] : null;
            return (
              <React.Fragment key={route.id}>
                {destination && <Polyline positions={route.points} smoothFactor={0} pathOptions={{ color: routeColor, weight: selected ? 5 : 4, opacity: selected ? 0.98 : 0.7, lineCap: "round", lineJoin: "round" }}/>}
                <Marker position={route.points[0]} icon={endpointIcons.start} interactive={false} keyboard={false}/>
                {destination && <Marker position={destination} icon={endpointIcons.destination} interactive={false} keyboard={false}/>}
              </React.Fragment>
            );
          })}
          <TrainMarkers routes={routes} selectedRouteId={selectedRouteId} travelledByRoute={travelledByRoute}/>
        </MapContainer>
        {toast && <div className="toast-message" role="status">{toast}</div>}
      </div>
      <div className="map-footer"><span><span className="footer-pulse"/> {isPlaying ? "SIMULATION RUNNING" : "MAP READY"}</span><span>{points.length} waypoints <b>·</b> {formatDistance(totalDistance)}</span></div>
    </section>
  );
}
