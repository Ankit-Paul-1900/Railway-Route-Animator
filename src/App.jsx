import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, TrainFront } from "lucide-react";
import { recordMap } from "./utils/recording";
import Sidebar from "./components/Sidebar";
import MapPanel from "./components/MapPanel";
import { buildSegments, exportRouteCollection, formatDistance, readRouteFeature, selectedRouteColor } from "./utils/route";

const compactSidebarQuery = "(max-width: 1366px)";

function App() {
  const [compactSidebar, setCompactSidebar] = useState(() => window.matchMedia(compactSidebarQuery).matches);
  const [sidebarPreference, setSidebarPreference] = useState(null);
  const sidebarOpen = sidebarPreference ?? !compactSidebar;

  useEffect(() => {
    const media = window.matchMedia(compactSidebarQuery);
    const updateLayout = () => setCompactSidebar(media.matches);
    media.addEventListener("change", updateLayout);
    updateLayout();
    return () => media.removeEventListener("change", updateLayout);
  }, []);
  const [routes, setRoutes] = useState([{ id: "route-1", name: "Route 1", points: [], trainType: "express" }]);
  const [selectedRouteId, setSelectedRouteId] = useState("route-1");
  const [mapProvider, setMapProvider] = useState("osm");
  const [railLayer, setRailLayer] = useState("standard");
  const [speed, setSpeed] = useState(600);
  const [travelledByRoute, setTravelledByRoute] = useState({});
  const [isPlaying, setIsPlaying] = useState(false);
  const [status, setStatus] = useState("Drawing route");
  const [fitSignal, setFitSignal] = useState(0);
  const [toast, setToast] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const fileInputRef = useRef(null);
  const animationRef = useRef(null);
  const lastTimeRef = useRef(null);
  const travelledByRouteRef = useRef({});
  const activeRouteIdsRef = useRef(new Set());
  const routeStatsRef = useRef({});
  const playingRef = useRef(false);
  const speedRef = useRef(speed);
  const recordingSessionRef = useRef(null);
  const toastTimerRef = useRef(null);
  const mapAreaRef = useRef(null);
  speedRef.current = speed;

  const selectedRoute = routes.find((route) => route.id === selectedRouteId) || routes[0];
  const points = selectedRoute?.points || [];
  const routeStats = useMemo(() => Object.fromEntries(routes.map((route) => {
    const segments = buildSegments(route.points);
    return [route.id, { segments, reversed: route.reversed, totalDistance: segments.reduce((sum, segment) => sum + segment.length, 0) }];
  })), [routes]);
  routeStatsRef.current = routeStats;
  travelledByRouteRef.current = travelledByRoute;
  const totalDistance = routeStats[selectedRoute.id]?.totalDistance || 0;
  const travelled = travelledByRoute[selectedRoute.id] || 0;
  const progress = totalDistance ? Math.min(100, travelled / totalDistance * 100) : 0;
  const drawingEnabled = !isPlaying;

  const updateSelectedPoints = (update) => {
    setRoutes((current) => current.map((route) => route.id === selectedRouteId
      ? { ...route, points: typeof update === "function" ? update(route.points) : update }
      : route));
  };

  const notify = (message) => {
    setToast(message);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(""), 2600);
  };

  const stopAnimation = useCallback((nextStatus = "Paused") => {
    playingRef.current = false;
    activeRouteIdsRef.current.clear();
    setIsPlaying(false);
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    animationRef.current = null;
    lastTimeRef.current = null;
    setStatus(nextStatus);
  }, []);

  const animate = useCallback((timestamp) => {
    if (!playingRef.current) return;
    if (lastTimeRef.current == null) lastTimeRef.current = timestamp;
    const delta = Math.min((timestamp - lastTimeRef.current) / 1000, 0.1);
    lastTimeRef.current = timestamp;
    const nextDistances = { ...travelledByRouteRef.current };
    const remaining = new Set();
    const active = activeRouteIdsRef.current;
    active.forEach((routeId) => {
      const distance = routeStatsRef.current[routeId]?.totalDistance || 0;
      if (!distance) return;
      const nextDistance = (nextDistances[routeId] || 0) + (speedRef.current * 3 / 3600) * 1000 * delta;
      nextDistances[routeId] = Math.min(nextDistance, distance);
      if (nextDistance < distance) remaining.add(routeId);
    });
    activeRouteIdsRef.current = remaining;
    travelledByRouteRef.current = nextDistances;
    setTravelledByRoute(nextDistances);
    if (!remaining.size) {
      playingRef.current = false;
      animationRef.current = null;
      lastTimeRef.current = null;
      setIsPlaying(false);
      const [lastRoute] = active;
      const arrival = routeStatsRef.current[lastRoute]?.reversed ? "Source reached" : "Destination reached";
      setStatus(active.size === 1 ? arrival : "Journeys complete");
      return;
    }
    animationRef.current = requestAnimationFrame(animate);
  }, []);

  useEffect(() => () => {
    playingRef.current = false;
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    window.clearTimeout(toastTimerRef.current);
    recordingSessionRef.current?.dispose();
  }, []);

  const stopRecording = () => recordingSessionRef.current?.stop();
  const startRecording = () => recordMap(recordingSessionRef, mapAreaRef, setIsRecording, notify);

  const startPlayback = (routeIds, restart = false) => {
    if (playingRef.current) return;
    const validRouteIds = routeIds.filter((routeId) => {
      const route = routes.find((item) => item.id === routeId);
      return route?.points.length >= 2 && routeStats[routeId]?.totalDistance > 0;
    });
    if (!validRouteIds.length) {
      notify(routeIds.length > 1 ? "Draw at least two points on a route before playing." : "Add at least two route points to start the train.");
      return;
    }
    const nextDistances = { ...travelledByRouteRef.current };
    validRouteIds.forEach((routeId) => {
      const end = routeStats[routeId].totalDistance;
      if (restart || (nextDistances[routeId] || 0) >= end) nextDistances[routeId] = 0;
    });
    travelledByRouteRef.current = nextDistances;
    setTravelledByRoute(nextDistances);
    activeRouteIdsRef.current = new Set(validRouteIds);
    playingRef.current = true;
    setIsPlaying(true);
    setStatus(validRouteIds.length > 1 ? "Trains moving" : "Train moving");
    lastTimeRef.current = null;
    animationRef.current = requestAnimationFrame(animate);
  };

  const play = () => startPlayback([selectedRouteId]);
  const playAll = () => startPlayback(routes.map((route) => route.id), true);

  const pause = () => stopAnimation("Paused");

  const reverseDirection = () => {
    if (!totalDistance) return notify("Draw a route before reversing the train.");
    const current = travelledByRouteRef.current[selectedRouteId] || 0;
    // Distances are measured from the departure end of the current journey.
    const distance = current > 0 ? Math.max(0, totalDistance - current) : 0;
    const next = { ...travelledByRouteRef.current, [selectedRouteId]: distance };
    travelledByRouteRef.current = next;
    setRoutes(routes => routes.map(route => route.id === selectedRouteId
      ? { ...route, reversed: !route.reversed } : route));
    if (playingRef.current) {
      setTravelledByRoute(next);
      activeRouteIdsRef.current.add(selectedRouteId);
      if (activeRouteIdsRef.current.size > 1) setStatus("Trains moving");
    } else {
      play();
    }
  };

  useEffect(() => {
    const handleSpeedKey = (event) => {
      if (event.defaultPrevented || event.isComposing ||
          event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      if (target.isContentEditable || target.closest?.("input:not(.speed-slider), textarea, select")) return;

      const faster = event.key === "+" || event.key === "]";
      if (!faster && event.key !== "-" && event.key !== "[") return;
      event.preventDefault();
      // Intercept speed shortcuts before Leaflet handles map zoom.
      event.stopPropagation();
      const change = faster ? 100 : -100;
      setSpeed(current => Math.max(100, Math.min(5000, current + change)));
    };
    window.addEventListener("keydown", handleSpeedKey, true);
    return () => window.removeEventListener("keydown", handleSpeedKey, true);
  }, []);

  useEffect(() => {
    const handlePlaybackKey = (event) => {
      const reverse = event.key === "r" || event.key === "R";
      if ((!reverse && event.key !== "p" && event.key !== "P") || event.defaultPrevented || event.isComposing ||
          event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      if (target.isContentEditable || target.closest?.("input:not(.speed-slider), textarea, select")) return;

      event.preventDefault();
      if (event.repeat) return;
      if (reverse) reverseDirection();
      else if (event.shiftKey) {
        if (!playingRef.current && routes.length >= 2) playAll();
      } else if (playingRef.current) pause();
      else play();
    };
    window.addEventListener("keydown", handlePlaybackKey);
    return () => window.removeEventListener("keydown", handlePlaybackKey);
  }, [play, pause, playAll, reverseDirection, routes.length]);

  const reset = () => {
    stopAnimation("Ready");
    const next = { ...travelledByRouteRef.current, [selectedRouteId]: 0 };
    travelledByRouteRef.current = next;
    setTravelledByRoute(next);
  };

  const addPoint = (point) => {
    updateSelectedPoints((current) => [...current, point]);
    setStatus("Drawing route");
  };

  const undo = () => {
    if (isPlaying || !points.length) return;
    updateSelectedPoints((current) => current.slice(0, -1));
    const next = { ...travelledByRouteRef.current, [selectedRouteId]: 0 };
    travelledByRouteRef.current = next;
    setTravelledByRoute(next);
    setStatus("Drawing route");
  };

  const clear = () => {
    stopAnimation("Drawing route");
    updateSelectedPoints([]);
    const next = { ...travelledByRouteRef.current, [selectedRouteId]: 0 };
    travelledByRouteRef.current = next;
    setTravelledByRoute(next);
    setStatus("Drawing route");
  };

  const addRoute = () => {
    stopAnimation("Drawing route");
    const route = { id: `route-${Date.now()}`, name: `Route ${routes.length + 1}`, points: [], trainType: "express" };
    setRoutes((current) => [...current, route]);
    setSelectedRouteId(route.id);
    const next = { ...travelledByRouteRef.current, [route.id]: 0 };
    travelledByRouteRef.current = next;
    setTravelledByRoute(next);
    setStatus("Drawing route");
  };

  const selectRoute = (routeId) => {
    if (routeId === selectedRouteId) return;
    setSelectedRouteId(routeId);
    if (!isPlaying) setStatus("Drawing route");
  };

  const deleteRoute = () => {
    if (routes.length === 1) {
      clear();
      return;
    }
    stopAnimation("Drawing route");
    const remaining = routes.filter((route) => route.id !== selectedRouteId);
    const nextDistances = { ...travelledByRouteRef.current };
    delete nextDistances[selectedRouteId];
    travelledByRouteRef.current = nextDistances;
    setTravelledByRoute(nextDistances);
    setRoutes(remaining);
    setSelectedRouteId(remaining[0].id);
    setStatus("Drawing route");
    setFitSignal((value) => value + 1);
  };

  const setTrainType = (trainType) => {
    setRoutes((current) => current.map((route) => route.id === selectedRouteId ? { ...route, trainType } : route));
  };

  const setRouteColor = (color) => {
    setRoutes((current) => current.map((route) => route.id === selectedRouteId ? { ...route, color } : route));
  };

  const saveRoutes = () => {
    const data = exportRouteCollection(routes);
    if (!data.features.length) return notify("Draw at least two points on a route before downloading.");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/geo+json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "railway-routes.geojson";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Exported ${data.features.length} of ${routes.length} routes as GeoJSON.`);
  };

  const loadRoute = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data?.type === "FeatureCollection") {
        if (!Array.isArray(data.features) || !data.features.length) throw new Error("Empty route collection");
        const importId = Date.now();
        const loadedRoutes = data.features.map((feature, index) => {
          const route = readRouteFeature(feature);
          return {
            id: `import-${importId}-${index}`,
            name: typeof route.name === "string" && route.name.trim() ? route.name : `Route ${index + 1}`,
            points: route.points,
            color: route.color,
            trainType: ["classic", "express", "metro", "steam", "freight"].includes(route.trainType) ? route.trainType : "express"
          };
        });
        stopAnimation("Routes loaded");
        setRoutes((current) => current.length === 1 && !current[0].points.length ? loadedRoutes : [...current, ...loadedRoutes]);
        setSelectedRouteId(loadedRoutes[0].id);
        setFitSignal((value) => value + 1);
        notify(`Loaded ${loadedRoutes.length} routes from GeoJSON.`);
        return;
      }
      const { points: loadedPoints, color } = readRouteFeature(data);
      stopAnimation("Route loaded");
      const next = { ...travelledByRouteRef.current, [selectedRouteId]: 0 };
      travelledByRouteRef.current = next;
      setTravelledByRoute(next);
      updateSelectedPoints(loadedPoints);
      if (color) setRouteColor(color);
      setFitSignal((value) => value + 1);
      setStatus("Route loaded");
      notify("Railway route loaded.");
    } catch {
      notify("Could not load this file. Choose a GeoJSON file with valid route lines.");
    } finally {
      event.target.value = "";
    }
  };

  return (
    <div className={sidebarOpen ? "app-shell" : "app-shell sidebar-collapsed"}>
      <header className="topbar">
        <div className="topbar-start">
          <button type="button" className="sidebar-toggle" aria-label="Route controls" aria-controls="route-sidebar"
            aria-expanded={sidebarOpen} title={sidebarOpen ? "Hide route controls" : "Show route controls"}
            onClick={() => setSidebarPreference(!sidebarOpen)}>
            {sidebarOpen ? <PanelLeftClose size={20} aria-hidden="true"/> : <PanelLeftOpen size={20} aria-hidden="true"/>}
          </button>
          <div className="brand"><div className="brand-icon"><TrainFront size={21}/></div><div><h1>Railway Route Animator</h1><p>ROUTE CREATION STUDIO</p></div></div>
        </div>
        <div className="topbar-right"><span className="live-dot"/> Interactive map <span className="top-divider"/> India view</div>
      </header>
      <main className="workspace">
        <Sidebar
          hidden={!sidebarOpen}
          routes={routes} selectedRouteId={selectedRouteId} selectRoute={selectRoute}
          routeColor={selectedRoute.color ?? selectedRouteColor} setRouteColor={setRouteColor}
          addRoute={addRoute} deleteRoute={deleteRoute} points={points} selectedTrainType={selectedRoute.trainType} setTrainType={setTrainType} mapProvider={mapProvider} setMapProvider={setMapProvider}
          railLayer={railLayer} setRailLayer={setRailLayer} undo={undo} clear={clear}
          play={play} playAll={playAll} pause={pause} reset={reset} isPlaying={isPlaying} speed={speed} setSpeed={setSpeed}
          reverseDirection={reverseDirection} reversed={!!selectedRoute.reversed}
          totalDistance={totalDistance} progress={progress} travelled={travelled} formatDistance={formatDistance}
          status={status} saveRoutes={saveRoutes} fileInputRef={fileInputRef} loadRoute={loadRoute}
        />
        <MapPanel
          routes={routes} selectedRouteId={selectedRouteId} travelledByRoute={travelledByRoute} mapProvider={mapProvider} railLayer={railLayer}
          drawingEnabled={drawingEnabled} addPoint={addPoint} fitSignal={fitSignal}
          onFit={() => setFitSignal((value) => value + 1)} isPlaying={isPlaying} toast={toast}
          isRecording={isRecording} startRecording={startRecording} stopRecording={stopRecording} mapAreaRef={mapAreaRef}
          totalDistance={totalDistance} formatDistance={formatDistance}
        />
      </main>
    </div>
  );
}

export default App;
