# Railway Route Animator (React + Vite)

A React conversion of the supplied Railway Route Animator HTML. Draw a route by clicking map locations, animate a train marker along the route, adjust speed, and import/export routes as GeoJSON.

## 🚀 Live Demo

[Railway Route Animator](https://railway-route-animator.vercel.app/)

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## Build for production

```bash
npm run build
npm run preview
```

## Features

- Click the Leaflet map to add route waypoints.
- Undo the last point or clear the route.
- Animated train marker follows the route and rotates to match its direction.
- Play, pause, reset, and speed controls (100–2,000 km/h).
- Live route distance, journey progress, and status.
- Download and load GeoJSON `LineString` routes.
- Responsive sidebar and map layout.

Map tiles are provided by CARTO and use OpenStreetMap data. An internet connection is required for map tiles.
