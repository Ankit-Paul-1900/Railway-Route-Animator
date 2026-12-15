import React from "react";
import {
  Undo2, Trash2, Play, Pause, RotateCcw, Download, Upload, Route,
  Gauge, MapPin, Activity, Plus, ArrowLeftRight
} from "lucide-react";

export default function Sidebar({
  hidden,
  routes, selectedRouteId, selectRoute, addRoute, deleteRoute, routeColor, setRouteColor,
  points, selectedTrainType, setTrainType, mapProvider, setMapProvider, railLayer, setRailLayer,
  undo, clear, play, playAll, pause, reset, isPlaying, speed, setSpeed,
  reverseDirection, reversed,
  totalDistance, progress, travelled, formatDistance, status,
  saveRoutes, fileInputRef, loadRoute
}) {
  return (
    <aside id="route-sidebar" className="sidebar" hidden={hidden}>
      <div className="sidebar-intro"><span className="eyebrow">CONTROL PANEL</span><h2>Plan your journey</h2><p>Draw a railway path on the map, then bring it to life.</p></div>
      <section className="panel-section map-library-section">
        <div className="section-heading"><span className="step">00</span><div><h3>Map library</h3><p>Choose the background and railway data.</p></div></div>
        <label className="map-select-label" htmlFor="map-provider">Background map</label>
        <select id="map-provider" className="map-select" value={mapProvider} onChange={(event) => setMapProvider(event.target.value)}>
          <option value="osm">OpenStreetMap</option><option value="carto">CARTO Light</option>
        </select>
        <label className="map-select-label" htmlFor="rail-layer">Railway overlay</label>
        <select id="rail-layer" className="map-select" value={railLayer} onChange={(event) => setRailLayer(event.target.value)}>
          <option value="standard">OpenRailwayMap: Tracks &amp; stations</option><option value="maxspeed">OpenRailwayMap: Speed limits</option><option value="signals">OpenRailwayMap: Signals</option><option value="none">No railway overlay</option>
        </select>
      </section>
      <section className="panel-section routes-section">
        <div className="section-heading"><span className="step">R</span><div><h3>Routes</h3><p>Draw and manage separate paths.</p></div></div>
        <label className="map-select-label" htmlFor="route-select">Active route</label>
        <select id="route-select" className="map-select" value={selectedRouteId} onChange={(event) => selectRoute(event.target.value)}>
          {routes.map((route) => <option key={route.id} value={route.id}>{route.name} · {route.points.length} points</option>)}
        </select>
        <div className="button-row route-actions">
          <button className="btn btn-secondary" onClick={addRoute}><Plus size={15}/> New route</button>
          <button className="btn btn-danger" onClick={deleteRoute} disabled={routes.length === 1 && !points.length}>{routes.length === 1 ? "Clear route" : "Delete route"}</button>
        </div>
        <label className="map-select-label" htmlFor="route-color">Route line color</label>
        <input id="route-color" className="route-color-picker" type="color" value={routeColor} onChange={(event) => setRouteColor(event.target.value)}/>
        <label className="map-select-label" htmlFor="train-type">Train icon for this route</label>
        <select id="train-type" className="map-select" value={selectedTrainType || "express"} onChange={(event) => setTrainType(event.target.value)}>
          <option value="classic">Original blue train</option><option value="express">🚄 Express train</option><option value="metro">🚇 Metro train</option><option value="steam">🚂 Steam train</option><option value="freight">🚃 Freight train</option>
        </select>
      </section>
      <section className="panel-section">
        <div className="section-heading"><span className="step">01</span><div><h3>Draw your route</h3><p>Click anywhere on the map to add a point.</p></div></div>
        <div className="button-row">
          <button className="btn btn-secondary" onClick={undo} disabled={isPlaying || !points.length}><Undo2 size={15}/> Undo</button>
          <button className="btn btn-danger" onClick={clear} disabled={!points.length}><Trash2 size={15}/> Clear</button>
        </div>
        <div className="route-count"><MapPin size={14}/><span>Route points</span><strong>{points.length}</strong></div>
      </section>
      <section className="panel-section">
        <div className="section-heading"><span className="step">02</span><div><h3>Animation controls</h3><p>{reversed ? "Destination → Source" : "Source → Destination"}</p></div></div>
        <div className="button-row playback">
          <button className="btn btn-play" onClick={play} disabled={isPlaying} aria-keyshortcuts="P">
            <Play size={15} fill="currentColor"/> Play <kbd aria-hidden="true">P</kbd>
          </button>
          <button className="btn btn-secondary" onClick={pause} disabled={!isPlaying} aria-keyshortcuts="P">
            <Pause size={15} fill="currentColor"/> Pause all <kbd aria-hidden="true">P</kbd>
          </button>
          <button className="btn btn-secondary icon-only" onClick={reset} disabled={!points.length} title="Reset journey"><RotateCcw size={16}/></button>
        </div>
        <button className="btn btn-secondary play-all-button" onClick={reverseDirection} disabled={!totalDistance} aria-keyshortcuts="R"
          title={reversed ? "Run toward the destination" : "Run toward the source"}>
          <ArrowLeftRight size={15}/> Reverse direction <kbd aria-hidden="true">R</kbd>
        </button>
        <button className="btn btn-secondary play-all-button" onClick={playAll} disabled={isPlaying || routes.length < 2} aria-keyshortcuts="Shift+P">
          <Play size={14} fill="currentColor"/> Start all routes together <kbd aria-hidden="true">Shift + P</kbd>
        </button>
      </section>
      <section className="panel-section">
        <div className="section-heading"><span className="step">03</span><div><h3>Train speed</h3><p>Slower <kbd>-</kbd> or &middot; Faster <kbd>+</kbd></p></div></div>
        <div className="speed-value"><Gauge size={16}/><strong>{speed}</strong><span>km/h</span></div>
        <input className="speed-slider" type="range" aria-label="Train speed in km/h" aria-keyshortcuts="- Plus [ ]" min="100" max="5000" step="100" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}/>
        <div className="range-labels"><span>100 km/h</span><span>5,000 km/h</span></div>
      </section>
      <section className="panel-section journey-section">
        <div className="section-heading"><span className="step">04</span><div><h3>Journey information</h3><p>Live route and playback details.</p></div></div>
        <div className="metric-card"><div className="metric-top"><span>ROUTE DISTANCE</span><Route size={15}/></div><strong>{formatDistance(totalDistance)}</strong><small>Total drawn path</small></div>
        <div className="metric-card"><div className="metric-top"><span>JOURNEY PROGRESS</span><Activity size={15}/></div><div className="progress-line"><strong>{progress.toFixed(1)}%</strong><span>{formatDistance(travelled)} travelled</span></div><div className="progress-track"><div className="progress-fill" style={{ width: `${progress}%` }}/></div></div>
        <div className="status-card"><span className={`status-indicator ${isPlaying ? "moving" : ""}`}/><div><small>ANIMATION STATUS</small><strong>{status}</strong></div></div>
      </section>
      <section className="panel-section files-section">
        <div className="section-heading"><span className="step">05</span><div><h3>Route files</h3><p>Save or load routes as GeoJSON.</p></div></div>
        <button className="btn btn-secondary file-button" onClick={saveRoutes}><Download size={16}/> Download all routes</button>
        <button className="btn btn-secondary file-button" onClick={() => fileInputRef.current?.click()}><Upload size={16}/> Load route file</button>
        <input ref={fileInputRef} type="file" accept=".json,.geojson,application/geo+json,application/json" hidden onChange={loadRoute}/>
      </section>
      <div className="sidebar-foot">Map data © OpenStreetMap contributors · OpenRailwayMap</div>
    </aside>
  );
}
