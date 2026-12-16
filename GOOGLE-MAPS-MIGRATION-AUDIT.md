# Google Maps Platform Migration Audit & Implementation Plan

> **Implementation status**: Migrated (Option A). Maps JS API via `@vis.gl/react-google-maps`, Places API (New) autocomplete, Routes API v2 (DRIVE), and Maps Static API thumbnails are implemented. Shared primitives live in `src/components/maps/` and `src/lib/maps/`; framework-agnostic geometry lives in `src/features/routes/utils/geoMath.ts`. Set `VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAPS_MAP_ID` (see `.env.example`). Road routing batches are 12 waypoints (10 intermediates) to stay on the lowest Routes SKU tier. The leaked Geoapify key was removed from `.env`/`.env.example` and should be rotated.

> **Audit Scope**: Complete page-by-page, component-by-component, and service-level audit of all map, geocoding, road routing, geometry, and static map snapshot operations in `rms-frontend-refactored`, evaluated against **Google Maps Platform** capabilities, constraints, setup requirements, and migration effort.

---

## 1. Executive Summary

The application currently uses **MapLibre GL (`maplibre-gl` `^6.21.0`) + `react-map-gl/maplibre` (`^8.1.3`)** with **OpenFreeMap** vector tiles (`https://tiles.openfreemap.org/styles/liberty`), paired with **Geoapify** REST APIs for address autocomplete and road routing. (`leaflet` `^1.9.4` and `@types/leaflet` `^1.9.23` exist in `package.json` but have **zero usages** in `src/`.)

### Footprint at a Glance
- **9 active pages** use maps or map-driven modals/widgets (+ **1 orphaned/unmounted component**, `RoutesNetworkMap.tsx`).
- **8 interactive map surfaces** + **1 offscreen static thumbnail renderer** (`mapSnapshotQueue.ts`).
- **2 external REST APIs** (`api.geoapify.com/v1/geocode/autocomplete` and `api.geoapify.com/v1/routing`).
- **2 pure geometry/navigation modules** (`journeyGeometry.ts`, `turnByTurnNavigation.ts`) directly coupled to `maplibre-gl` (`LngLat`, `LngLatBounds`).
- **4 unit test files** testing map/routing/search/snapshot behavior.

### Recommended Migration Strategy & Effort
| Option | Scope | Estimated Effort | Risk |
| :--- | :--- | :--- | :--- |
| **Option A — Full Google Maps Platform** | Maps JS API (`@vis.gl/react-google-maps`) + Places API (New) + Routes API v2 + Maps Static API | **6 – 8 dev days** (~48–64 hrs) | Medium-High |
| **Option B — Phased / Hybrid (Recommended)** | **Phase 1**: Maps JS rendering for all 8 surfaces (keep Geoapify routing & search temporarily)<br>**Phase 2**: Migrate Places Autocomplete, Routes API v2, and Static Snapshots | **Phase 1**: 3.5 – 4.5 days<br>**Phase 2**: 2.5 – 3.5 days | Low-Medium |

> **Important ToS Warning**: Google Maps Platform Terms of Service (§3.2.4) prohibit loading raw Google map tile URLs inside MapLibre or Leaflet. Integrating Google Maps requires using the official **Google Maps JavaScript API** (e.g., via `@vis.gl/react-google-maps`) and **Maps Static API** for image thumbnails.

---

## 2. Current Stack & Shared Infrastructure Inventory

| Layer | Current Implementation | Code Evidence |
| :--- | :--- | :--- |
| **Packages** | `maplibre-gl`, `react-map-gl` (`leaflet` unused) | [package.json](file:///Users/vinaykongari/personal/rms-frontend-refactored/package.json#L45-L52) |
| **Environment Vars** | `VITE_GEOAPIFY_API_KEY`, `VITE_MAP_DEFAULT_LATITUDE`, `VITE_MAP_DEFAULT_LONGITUDE`, `VITE_MAP_DEFAULT_ZOOM`, `VITE_MAP_COUNTRY_CODE` | [env.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/config/env.ts#L34-L63), [.env.example](file:///Users/vinaykongari/personal/rms-frontend-refactored/.env.example#L11-L14) |
| **Base Map Wrapper** | `<OpenFreeMap>` setting MapLibre worker URL and `https://tiles.openfreemap.org/styles/liberty` | [OpenFreeMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/OpenFreeMap.tsx#L1-L11) |
| **Theme Color Bridge** | `resolveCssColorForMap`, `getMapSeriesPalette`, `getMapSemanticColors` | [mapColors.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/lib/theme/mapColors.ts#L1-L45) |
| **Address Autocomplete** | Geoapify `/v1/geocode/autocomplete` (`countrycode` filter, limit 6, 500ms debounce + local cache) | [addressSearchService.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/services/addressSearchService.ts#L28-L89), [StopAddressSearch.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopAddressSearch.tsx#L31-L67) |
| **Road Routing** | Geoapify `/v1/routing` (`mode=bus`, `through_stop` / `pass_through`, `instruction_details`, GeoJSON) | [roadRoutingService.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/services/roadRoutingService.ts#L40-L141), [useJourneyRoadRoute.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/utils/useJourneyRoadRoute.ts#L20-L78) |
| **Geometry & Bounds** | `buildJourneyGeometry` (40-waypoint batching), `assembleRoadJourney`, `measureJourneyLeg`, `positionAlongJourneyLeg` (imports `LngLat`, `LngLatBounds` from `maplibre-gl`) | [journeyGeometry.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/utils/journeyGeometry.ts#L1-L153) |
| **Turn-by-Turn Engine** | `computeBearingDegrees`, `smoothBearingDegrees`, `buildLegNavigationSteps`, `sampleJourneyLegWithSplit`, `computeNavigationSnapshot` (imports `LngLat` from `maplibre-gl`) | [turnByTurnNavigation.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/utils/turnByTurnNavigation.ts#L1-L581) |
| **Static Thumbnails** | Offscreen shared `MapLibreMap` (`preserveDrawingBuffer: true`, `toDataURL("image/png")`, LRU cache up to 500) | [mapSnapshotQueue.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/utils/mapSnapshotQueue.ts#L1-L212) |
| **Shared Bus Pin UI** | Pure HTML/SVG `<BusMapMarker>` (bearing arrow, pulse ring, fault badge, label pill) | [BusMapMarker.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/BusMapMarker.tsx#L37-L141) |
| **Browser Geolocation** | `getCurrentLocation()` using `navigator.geolocation.getCurrentPosition` | [geolocation.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/utils/geolocation.ts#L10-L59) |

---

## 3. Page-by-Page & Component Audit (With Code Evidence)

### Page 1: Transit Stops Page (`/home/stops`)
- **Entry**: [StopsPage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/StopsPage.tsx#L483-L660)
- **Map Components**:
  1. [StopsListDetail.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopsListDetail.tsx#L358-L366) → [StopCoordinatePreview.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopCoordinatePreview.tsx#L67-L185) → [StopCoordinatePreviewDialog.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopCoordinatePreviewDialog.tsx#L62-L146)
  2. [StopDialog.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopDialog.tsx#L39-L44) → [StopLocationPickerDialog.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopLocationPickerDialog.tsx#L63-L291) + [StopAddressSearch.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopAddressSearch.tsx#L31-L153)

#### Map Operations & Code Evidence
| Category | Operation | Code Evidence | Google Maps Platform Equivalent & Feasibility |
| :--- | :--- | :--- | :--- |
| **Static Thumbnails** | Offscreen WebGL `MapLibreMap` renders `320×136` PNG via `map.getCanvas().toDataURL("image/png")` lazily on `IntersectionObserver` (`rootMargin: "150px"`) | [mapSnapshotQueue.ts#L61-L115](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/utils/mapSnapshotQueue.ts#L61-L115), [StopCoordinatePreview.tsx#L78-L103](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopCoordinatePreview.tsx#L78-L103) | **Different Mechanism (Paid SKU)**: Google Maps JS API prohibits `toDataURL()` capture. Use **Maps Static API** (`<img>` URL with `center`, `zoom=16`, `size=320x136`, `scale=2`, `markers=...`) OR switch thumbnails to click-to-open preview to reduce Static API billing. |
| **Read-Only Modal Map** | Interactive modal map centered on stop coordinates (`zoom: 16.5`), `NavigationControl` (`top-right`), primary + opposite direction `<Marker>` pins | [StopCoordinatePreviewDialog.tsx#L81-L131](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopCoordinatePreviewDialog.tsx#L81-L131) | **Full Parity**: `@vis.gl/react-google-maps` `<Map>` + `<AdvancedMarker>` + built-in zoom/pan controls. |
| **Center-Pin Location Picking** | Fixed center overlay pin (`top-1/2 left-1/2`); pans update coordinates on `onMoveEnd` (only when `event.originalEvent` exists); click-on-map selects & centers | [StopLocationPickerDialog.tsx#L174-L190](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopLocationPickerDialog.tsx#L174-L190), [#L237-L241](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopLocationPickerDialog.tsx#L237-L241) | **Full Parity (Minor Refactor)**: Bind `<Map onDragstart onIdle>` (or track user drag state) and read `map.getCenter().toJSON()`, plus `onClick` reading `e.detail.latLng`. |
| **Animated Camera (`flyTo`)** | Smoothly pans/zooms (`zoom: 17`) on address selection, GPS locate, or map click | [StopLocationPickerDialog.tsx#L96-L98](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopLocationPickerDialog.tsx#L96-L98) | **Partial Parity**: `map.panTo()` animates center smoothly; simultaneous smooth zoom+pan uses `panTo()` + `setZoom()` (or a small rAF `moveCamera()` tween). |
| **Address Autocomplete** | Queries Geoapify autocomplete filtered by `VITE_MAP_COUNTRY_CODE`, returns `id`, `label`, `coordinates` | [addressSearchService.ts#L28-L89](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/services/addressSearchService.ts#L28-L89) | **Full Parity (2-Step Session Flow)**: Google **Places API (New)** `AutocompleteSuggestion.fetchAutocompleteSuggestions` (`includedRegionCodes: [env.VITE_MAP_COUNTRY_CODE]`) + `Place.fetchFields({ fields: ["location"] })` using `AutocompleteSessionToken` to avoid per-keystroke billing. |
| **Current GPS Location** | Browser `navigator.geolocation` + pulsed blue dot `<Marker>` + accuracy notice | [geolocation.ts#L10-L59](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/utils/geolocation.ts#L10-L59), [StopLocationPickerDialog.tsx#L100-L206](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopLocationPickerDialog.tsx#L100-L206) | **Full Parity**: Pure browser API; render dot via `<AdvancedMarker>`. |

---

### Page 2 & Page 3: Regions Page (`/home/regions`) & Depots Page (`/home/depots`)
- **Entries**:
  - [RegionsPage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/regions/RegionsPage.tsx#L477-L485) (`viewMode === "map"`)
  - [DepotsPage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/depots/DepotsPage.tsx#L585-L594) (`viewMode === "map"`)
- **Shared Map Component**: [TerritoryCoverageMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/TerritoryCoverageMap.tsx#L44-L502)

#### Map Operations & Code Evidence
| Category | Operation | Code Evidence | Google Maps Platform Equivalent & Feasibility |
| :--- | :--- | :--- | :--- |
| **Bounds & Camera Fitting** | `LngLatBounds` across all depot centroids or focused depot's stop points; `fitBounds(..., { padding, maxZoom, duration })` and single-point `easeTo` | [TerritoryCoverageMap.tsx#L94-L145](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/TerritoryCoverageMap.tsx#L94-L145) | **Full Parity**: `new google.maps.LatLngBounds()` + `map.fitBounds(bounds, padding)` + clamping zoom via `idle` listener if exceeding `maxZoom`. |
| **GeoJSON Spoke Lines** | Dashed straight lines connecting selected depot centroid to each stop (`line-dasharray: [3, 2]`, `line-color: mapColors.primary`) | [TerritoryCoverageMap.tsx#L174-L193](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/TerritoryCoverageMap.tsx#L174-L193), [#L284-L295](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/TerritoryCoverageMap.tsx#L284-L295) | **Full Parity**: `google.maps.Polyline` array with `strokeOpacity: 0` + `icons: [{ icon: dashSymbol, offset: "0", repeat: "12px" }]`. |
| **GeoJSON Stop Dots** | Circle markers colored per region via `seriesPalette` (`["coalesce", ["get", "color"], mapColors.info]`) | [TerritoryCoverageMap.tsx#L147-L172](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/TerritoryCoverageMap.tsx#L147-L172), [#L297-L309](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/TerritoryCoverageMap.tsx#L297-L309) | **Full Parity**: `<AdvancedMarker>` lightweight dot `<span>`s (for typical stop counts) or `google.maps.Data` layer with `data.setStyle()` using `feature.getProperty("color")`. |
| **Interactive Depot Pill Pins** | Custom HTML `<Marker>` buttons showing depot name, bus/route counts, active ring, click-to-focus + floating summary card | [TerritoryCoverageMap.tsx#L311-L365](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/TerritoryCoverageMap.tsx#L311-L365) | **Full Parity**: `<AdvancedMarker onClick={...}>` wrapping the exact existing React button markup. |
| **Theme Colors** | Reads `--primary`, `--info`, `--background`, `--chart-1..5` via `getMapSemanticColors()` & `getMapSeriesPalette()` | [TerritoryCoverageMap.tsx#L91-L92](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/TerritoryCoverageMap.tsx#L91-L92) | **Full Parity**: Same helper works identically for Google Maps `Polyline` / `Data` stroke & fill colors. |

---

### Page 4: Bus Registry Page (`/home/buses`)
- **Entry**: [BusRegistryPage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusRegistryPage.tsx#L583-L593) (`viewMode === "map"`)
- **Shared Map Component**: [BusLiveTelemetryMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/components/BusLiveTelemetryMap.tsx#L77-L580)

#### Map Operations & Code Evidence
| Category | Operation | Code Evidence | Google Maps Platform Equivalent & Feasibility |
| :--- | :--- | :--- | :--- |
| **Fleet Bounds & Focus** | Auto-fits bounds on filter/scope/fleet changes (`fitBounds` / `flyTo`), plus `Fit Fleet` button and roster-click `focusBusOnMap` | [BusLiveTelemetryMap.tsx#L175-L242](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/components/BusLiveTelemetryMap.tsx#L175-L242) | **Full Parity**: `google.maps.LatLngBounds` + `map.fitBounds()` / `map.panTo()` + `map.setZoom()`. |
| **Co-located Marker Jitter** | Pure math radial offset (`offsetRadius = 0.00022`) for buses sharing exact coordinates | [BusLiveTelemetryMap.tsx#L137-L165](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/components/BusLiveTelemetryMap.tsx#L137-L165) | **Full Parity**: Map-agnostic math; keep as-is. |
| **Live Bus Markers** | `<Marker>` rendering `<BusMapMarker>` with per-bus palette color, `heading_deg` bearing indicator, fault badge, pulse animation, click selection | [BusLiveTelemetryMap.tsx#L356-L384](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/components/BusLiveTelemetryMap.tsx#L356-L384) | **Full Parity**: `<AdvancedMarker position={{ lat, lng }} onClick={...}>` rendering `<BusMapMarker>`. |
| **Map Controls & Overlays** | `NavigationControl` (`top-right`), React floating selected-bus telemetry overlay card + roster list | [BusLiveTelemetryMap.tsx#L354](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/components/BusLiveTelemetryMap.tsx#L354), [#L388-L430](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/components/BusLiveTelemetryMap.tsx#L388-L430) | **Full Parity**: Native Google Maps zoom control + existing React overlay JSX. |

---

### Page 5: Bus Live Telemetry Page (`/home/buses/telemetry` & `/home/buses/:busId/telemetry`)
- **Entry**: [BusLiveTelemetryPage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L476-L590), [#L1424-L1478](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L1424-L1478)

#### Map Operations & Code Evidence
| Category | Operation | Code Evidence | Google Maps Platform Equivalent & Feasibility |
| :--- | :--- | :--- | :--- |
| **Live Follow Camera** | On telemetry updates when `followBus` is true, smoothly pans/zooms (`flyTo` `zoom: 14.5`) to active bus coordinate | [BusLiveTelemetryPage.tsx#L484-L491](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L484-L491) | **Full Parity**: `map.panTo({ lat, lng })` (+ `map.setZoom(14.5)` when needed). |
| **Fit Trail Bounds** | Computes min/max lat/lng across historical packets and calls `fitBounds` (`padding: 56, maxZoom: 16`) | [BusLiveTelemetryPage.tsx#L543-L590](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L543-L590) | **Full Parity**: `google.maps.LatLngBounds` + `map.fitBounds()`. |
| **GPS Trail Polyline** | `trailGeoJson` (`LineString` across packets) rendered via `<Source>`/`<Layer>` (`mapColors.primary`, width 4) | [BusLiveTelemetryPage.tsx#L493-L514](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L493-L514), [#L1435-L1447](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L1435-L1447) | **Full Parity**: `<MapPolyline>` wrapping `google.maps.Polyline`. |
| **Packet Waypoint Dots** | `waypointGeoJson` (`Point` circle layer, radius 4, `mapColors.info`, stroke `mapColors.background`) | [BusLiveTelemetryPage.tsx#L516-L539](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L516-L539), [#L1449-L1462](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L1449-L1462) | **Full Parity**: `google.maps.Data` layer or `<AdvancedMarker>` small circle dots (packet list is bounded). |
| **Live Bus Marker** | Single `<Marker>` rendering `<BusMapMarker size="lg">` with `heading_deg`, DTC fault badge, moving pulse | [BusLiveTelemetryPage.tsx#L1464-L1477](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L1464-L1477) | **Full Parity**: `<AdvancedMarker>` rendering `<BusMapMarker>`. |

---

### Page 6 & Page 7: STU Routes Page (`/home/routes`) & Regular Routes Page (`/home/regular-routes`)
- **Entries**:
  - [RoutesPage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/RoutesPage.tsx#L957-L966) (passes `allRoutes` + `catalogStops`)
  - [RegularRoutesPage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/regularRoutes/RegularRoutesPage.tsx#L637-L645) (passes `allRoutes`)
- **Shared Map Dialog**: [RoutePreviewMapDialog.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutePreviewMapDialog.tsx#L52-L540)
- **Orphaned Component Found**: [RoutesNetworkMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutesNetworkMap.tsx#L39-L484) is implemented in `src/pages/routes/components/` (corridor network lines, stop dots, Up/Down dashed comparison, clickable route list) but is **currently not imported by any page**.

#### Map Operations & Code Evidence
| Category | Operation | Code Evidence | Google Maps Platform Equivalent & Feasibility |
| :--- | :--- | :--- | :--- |
| **Road Geometry Resolution** | Calls `useJourneyRoadRoute` (Geoapify `/v1/routing` for both primary & opposite direction); falls back to straight stop-to-stop `buildStopsGeoJson` when unconfigured or partial | [RoutePreviewMapDialog.tsx#L84-L109](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutePreviewMapDialog.tsx#L84-L109) | **Parity with Adapter**: Works with Google **Routes API v2** (`computeRoutes`, `travelMode: "DRIVE"`) once encoded polylines are decoded to coordinates; `buildStopsGeoJson` fallback remains unchanged. |
| **Outbound vs Return Comparison** | Renders primary line (solid, width 5, or dashed if straight-line fallback) + optional opposite-direction line (dashed `mapColors.info`, width 4) | [RoutePreviewMapDialog.tsx#L271-L302](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutePreviewMapDialog.tsx#L271-L302) | **Full Parity**: Two `<MapPolyline>` components (solid and `icons`-dashed). |
| **Bounds Fit & Stop Focus** | `LngLatBounds` across primary + opposite stops (`fitBounds` `padding: 64, maxZoom: 15`) and `focusStopPin` (`easeTo` zoom ≥ 15) | [RoutePreviewMapDialog.tsx#L122-L168](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutePreviewMapDialog.tsx#L122-L168) | **Full Parity**: `google.maps.LatLngBounds` + `fitBounds()` + `panTo()` / `setZoom()`. |
| **Interactive Numbered Pins** | Clickable primary stop pins (`Source`=success, `Destination`=destructive, `Via`=primary) and opposite-direction `U#`/`D#` pills | [RoutePreviewMapDialog.tsx#L305-L390](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutePreviewMapDialog.tsx#L305-L390) | **Full Parity**: `<AdvancedMarker>` wrapping the exact pin buttons. |
| **Orphaned Network Map** | *(If kept/wired later)* Multi-route GeoJSON lines with per-route color/width/opacity + stop circle dots + endpoint badges | [RoutesNetworkMap.tsx#L134-L177](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutesNetworkMap.tsx#L134-L177), [#L387-L454](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutesNetworkMap.tsx#L387-L454) | **Full Parity**: `<MapPolyline>` per route + `google.maps.Data` or `<AdvancedMarker>` dots; or remove if dead code. |

---

### Page 8: V2 Route Editor & Simulation (`/home/routes/create`, `/home/routes/edit/:id`, `/home/regular-routes/...`)
- **Entry**: [CreateRoutePage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/CreateRoutePage.tsx) → [RouteCreationLayout.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/editor/RouteCreationLayout.tsx#L2469) (`RouteSimulation`), [#L3299](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/editor/RouteCreationLayout.tsx#L3299) (`JourneyFlow`)
- **Map Consumers**:
  1. [JourneyFlow.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/editor/components/JourneyFlow.tsx#L152-L160) → `LazyJourneyRouteMap`
  2. [RouteSimulation.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/editor/components/RouteSimulation.tsx#L207), [#L666-L682](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/editor/components/RouteSimulation.tsx#L666-L682) → `LazyJourneyRouteMap` (headless + external `navigationControls` + PAS `announcementMarkers`)
- **Core Map Engine**: [JourneyRouteMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L106-L998) + [NavigationHud.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/NavigationHud.tsx)

#### Map Operations & Code Evidence (Highest-Complexity Surface)
| Category | Operation | Code Evidence | Google Maps Platform Equivalent & Feasibility |
| :--- | :--- | :--- | :--- |
| **Bus Road Routing & Chunking** | `buildJourneyGeometry` batches stops into max **40** waypoints/request; `useJourneyRoadRoute` debounces 350ms, calls Geoapify `/v1/routing` (`mode=bus`, `through_stop`), caches 15m in React Query | [journeyGeometry.ts#L6-L53](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/utils/journeyGeometry.ts#L6-L53), [roadRoutingService.ts#L61-L141](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/services/roadRoutingService.ts#L61-L141), [useJourneyRoadRoute.ts#L44-L59](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/utils/useJourneyRoadRoute.ts#L44-L59) | **Partial / Behavioral Difference**: Google **Routes API v2** has **no `bus` travel mode** (must use `DRIVE`, which ignores bus-only lanes/restrictions). Max **25** intermediates/request (10 recommended per batch to stay on lower Routes Essentials SKU pricing). Returns **encoded polylines** (`polyline.encodedPolyline`), requiring decoding into `[lng, lat][]`. |
| **Interactive Route Shaping** | Clickable leg polylines (`interactiveLayerIds: ["journey-road-legs"]`, dynamic width 7 vs 4 via MapLibre expression) + draggable `RouteGuideMarker` calling `pass_through` routing | [JourneyRouteMap.tsx#L74-L104](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L74-L104), [#L282-L294](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L282-L294), [#L543-L575](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L543-L575) | **Full Parity**: Render one clickable `google.maps.Polyline` per leg (`strokeWeight: isActive ? 7 : 4`, `onClick` selects leg + anchor); draggable guide marker via `<AdvancedMarker gmpDraggable onDragEnd={...}>`; Google Routes API v2 supports `via: true` intermediates for pass-through shaping. |
| **Traveled / Remaining Split Lines** | During navigation mode, splits active leg polyline at `segmentProgress` and renders dim traveled line + cased bright remaining line | [JourneyRouteMap.tsx#L233-L253](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L233-L253), [#L577-L613](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L577-L613) | **Full Parity**: Pure coordinate splitting (`sampleJourneyLegWithSplit`) + 3 `<MapPolyline>` instances (traveled, remaining casing, remaining core). |
| **3D Follow Camera & Bearing Smoothing** | High-frequency `easeTo` on entry (`550ms`) then `jumpTo({ center, bearing, pitch: is3D ? 55 : 0, zoom })` on simulation ticks; pauses follow on user `onDragStart` | [JourneyRouteMap.tsx#L436-L484](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L436-L484), [#L540-L542](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L540-L542) | **Requires Vector `mapId` + Tween Helper**: Google `map.moveCamera({ center, heading, tilt, zoom })` replaces `jumpTo` when a Vector `mapId` is set. Entry `easeTo` animation must be built via a ~500ms `requestAnimationFrame` interpolation around `moveCamera()`, as Google has no single animated `easeTo` for `heading`+`tilt`+`zoom`+`center`. |
| **Turn-by-Turn Maneuvers & Voice** | Maps Geoapify `instruction_details` (or synthesizes geometric turns) into `NavigationSnapshot` + maneuver marker + `NavigationHud` + `window.speechSynthesis` | [turnByTurnNavigation.ts#L181-L581](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/utils/turnByTurnNavigation.ts#L181-L581), [JourneyRouteMap.tsx#L375-L409](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L375-L409), [#L651-L665](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L651-L665) | **Full Parity (Adapter Needed)**: Map Google Routes API v2 `steps[].navigationInstruction.{ maneuver, instructions }`, `distanceMeters`, `staticDuration`, and decoded `steps[].polyline` indices into `RouteManeuverStep`. `NavigationHud` & `speechSynthesis` need zero changes once `LngLat` is replaced. |
| **Simulated Bus & PAS Markers** | Map-aligned rotating `BusMapMarker` + clickable `AnnouncementMarkerButton` + `AnnouncementMarkerCard` overlays + numbered stop pins | [JourneyRouteMap.tsx#L614-L684](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L614-L684) | **Full Parity**: `<AdvancedMarker>` supports arbitrary React JSX; apply `style={{ transform: rotate(${bearing - mapHeading}deg) }}` for map-aligned bus rotation (Google `AdvancedMarker` doesn't have a native `rotationAlignment="map"` prop). |
| **Theme Reactive Route Color** | `useSyncExternalStore` + `MutationObserver` on `[data-theme]` / `class` reading `--primary` | [JourneyRouteMap.tsx#L66-L72](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L66-L72), [#L158](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L158) | **Full Parity**: Pass `routeColor` into `<MapPolyline strokeColor={routeColor} />` and update `colorScheme` (`LIGHT`/`DARK`) on `<Map>`. |

---

### Page 9: Bus Kiosk Simulation Page (`/home/bus-kiosk`)
- **Entry**: [BusKioskPage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/busKiosk/BusKioskPage.tsx#L453-L464), [#L1033-L1048](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/busKiosk/BusKioskPage.tsx#L1033-L1048) (`displayedStage === "map"`)
- **Wrapper Component**: [KioskRouteMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/busKiosk/components/KioskRouteMap.tsx#L24-L99) → `LazyJourneyRouteMap` (headless + `navigationControls` + `liveBus` + `onRoadLegsResolved`)

#### Map Operations & Code Evidence
| Category | Operation | Code Evidence | Google Maps Platform Equivalent & Feasibility |
| :--- | :--- | :--- | :--- |
| **Headless Kiosk Live Navigation** | Renders `JourneyRouteMap` in full-bleed center stage with external 3D/follow/voice/HUD/fit controls, driving leg distance sync (`onRoadLegsResolved`), and live bus progress | [KioskRouteMap.tsx#L81-L96](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/busKiosk/components/KioskRouteMap.tsx#L81-L96), [BusKioskPage.tsx#L1034-L1047](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/busKiosk/BusKioskPage.tsx#L1034-L1047) | **Full Parity**: Automatically inherits Google Maps migration once `JourneyRouteMap.tsx` is migrated. |

---

## 4. Categorized Summary of All Map Operations & Google Platform Parity

| Operation Category | Current Implementation | Google Platform Equivalent | Parity Status |
| :--- | :--- | :--- | :--- |
| **1. Base Map & Dark/Light Mode** | `maplibre-gl` + OpenFreeMap Liberty style | **Maps JavaScript API** (`@vis.gl/react-google-maps` `<APIProvider>` + `<Map mapId colorScheme>`) | **Full** (requires Cloud `mapId` for Vector & `colorScheme`) |
| **2. Camera (`flyTo`, `fitBounds`, `easeTo`, `jumpTo`)** | `MapRef` imperative calls | `map.fitBounds()`, `map.panTo()`, `map.setZoom()`, `map.moveCamera()` | **Full with Helper** (custom rAF tween needed for animated 3D `heading`+`tilt`+`center`) |
| **3. 3D Pitch / Bearing Follow** | `pitch: 55`, `bearing` smoothed in `JourneyRouteMap` | `moveCamera({ tilt: 55, heading })` on Vector Map (`mapId`) | **Full** (Vector `mapId` mandatory) |
| **4. Custom React Markers & Draggable Pins** | `react-map-gl/maplibre` `<Marker>` | `@vis.gl/react-google-maps` `<AdvancedMarker>` (`gmpDraggable`) | **Full** (bus heading rotation computed relative to map `heading`) |
| **5. Polylines (Solid, Dashed, Split, Clickable)** | MapLibre GeoJSON `<Source>` + `<Layer type="line">` | `google.maps.Polyline` wrapper (`icons` repeat for dashes, `click` event per leg) | **Full** (imperative React wrapper component) |
| **6. Point Dot Layers (Stop/Waypoint Dots)** | MapLibre `<Layer type="circle">` | `<AdvancedMarker>` tiny dots or `google.maps.Data` layer | **Full** |
| **7. Address Search / Autocomplete** | Geoapify `/v1/geocode/autocomplete` | **Places API (New)** (`AutocompleteSuggestion` + `Place.fetchFields` + `AutocompleteSessionToken`) | **Full** (requires session token pattern) |
| **8. Road Routing & Shaping** | Geoapify `/v1/routing` (`mode=bus`, 40 waypoints, `pass_through`, GeoJSON) | **Routes API v2** (`computeRoutes`, `travelMode: "DRIVE"`, max 25 intermediates, `via: true`, encoded polyline) | **Partial** (no `bus` mode; 25-waypoint cap; polyline decoder needed) |
| **9. Turn-by-Turn Steps & Voice** | Geoapify `instruction_details` + geometric fallback + `speechSynthesis` | Routes API v2 `steps[].navigationInstruction` + geometric fallback + `speechSynthesis` | **Full** (normalize Google maneuver enum to `RouteManeuverStep`) |
| **10. Static Map Thumbnails** | Offscreen `MapLibreMap` `toDataURL("image/png")` | **Maps Static API** (`<img src=".../staticmap?...">`) | **Different Mechanism** (per-image billing; cannot canvas-capture JS map) |
| **11. Geometry & Haversine Math** | `LngLat`, `LngLatBounds` from `maplibre-gl` | Framework-agnostic `{ lat, lng }` + Haversine & bounds utility | **Full** (decouple from `maplibre-gl`) |
| **12. Browser Geolocation** | `navigator.geolocation.getCurrentPosition` | Same (`navigator.geolocation`) | **Full** (no change) |

---

## 5. Required Google Cloud & App Setup

### Google Cloud Console Prerequisites
1. **Billing-Enabled Google Cloud Project**: Google Maps Platform requires an active billing account (includes a monthly usage credit / free tier per SKU; monitor quotas on Routes API & Static Maps).
2. **Enable Required APIs**:
   - **Maps JavaScript API** (required for all 8 interactive map views + `AdvancedMarker`)
   - **Places API (New)** (required if replacing Geoapify address search in `StopAddressSearch`)
   - **Routes API** (required if replacing Geoapify routing in `roadRoutingService`)
   - **Maps Static API** (required if rendering Google thumbnails in `StopCoordinatePreview`)
3. **Create a Vector Map ID (`VITE_GOOGLE_MAPS_MAP_ID`)**:
   - In *Google Cloud Console → Google Maps Platform → Map Management*, create a **JavaScript → Vector** Map ID (needed for `<AdvancedMarker>`, `tilt`/`heading` 3D navigation, and `colorScheme="DARK" | "LIGHT"`).
4. **API Key Restrictions**:
   - Create a browser API key (`VITE_GOOGLE_MAPS_API_KEY`).
   - Restrict **Application restrictions** to **HTTP referrers** (add `localhost:*` for dev and production domains).
   - Restrict **API restrictions** exclusively to the enabled Maps/Places/Routes/Static APIs above.
   - *(Optional security hardening)*: Route `Routes API` and `Maps Static API` through a lightweight backend proxy if you want keys kept server-side or want shared server caching across users.

### Frontend Environment & Dependencies
- **New `env.ts` keys**:
  - `VITE_GOOGLE_MAPS_API_KEY`: `z.string().trim().optional().default("")`
  - `VITE_GOOGLE_MAPS_MAP_ID`: `z.string().trim().optional().default("")`
- **Packages to install**:
  - `@vis.gl/react-google-maps` (official OpenJS / Google-maintained React bindings)
  - `@googlemaps/polyline-codec` (lightweight encoded polyline decoder for Routes API v2)
- **Packages to remove (once full migration finishes)**:
  - `maplibre-gl`, `react-map-gl`, `leaflet`, `@types/leaflet`

---

## 6. Step-by-Step Implementation Plan

### Phase 0: Cloud Provisioning & Config (~0.5 day)
1. Provision Google Cloud project, billing, restricted `VITE_GOOGLE_MAPS_API_KEY`, and Vector `VITE_GOOGLE_MAPS_MAP_ID`.
2. Add env schemas to [env.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/config/env.ts), `.env`, and `.env.example`.
3. Install `@vis.gl/react-google-maps` (and `@googlemaps/polyline-codec` if migrating Routes API v2).

### Phase 1: Decouple Geometry & Navigation Math from `maplibre-gl` (~0.5 day)
1. Create a dependency-free `src/features/routes/utils/geoMath.ts` providing `GeoPoint` (`{ lng: number; lat: number }`), `GeoBounds` (`extend`, `isEmpty`, `toBoundsLiteral`), and `distanceMeters(a, b)` (Haversine/spherical).
2. Update [journeyGeometry.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/utils/journeyGeometry.ts), [turnByTurnNavigation.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/utils/turnByTurnNavigation.ts), and [turnByTurnNavigation.test.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/__tests__/turnByTurnNavigation.test.ts) to use `geoMath.ts` instead of `maplibre-gl`.

### Phase 2: Build Core Google Maps Primitives (~1 day)
1. Create `<GoogleMapProvider>` (mounts `@vis.gl/react-google-maps` `<APIProvider>` with graceful unconfigured/error handling).
2. Create `<GoogleMapView>` (replacing [OpenFreeMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/OpenFreeMap.tsx)):
   - Integrates `mapId={env.VITE_GOOGLE_MAPS_MAP_ID}`, `colorScheme` synced with `useTheme().activeTheme.mode` (`"DARK"` / `"LIGHT"`), `gestureHandling` (`cooperative` vs `greedy` for nav mode), and clean fallback UI when `VITE_GOOGLE_MAPS_API_KEY` is missing.
3. Create reusable map overlay primitives:
   - `<MapPolyline>`: wraps `google.maps.Polyline` with support for `path`, `strokeColor`, `strokeWeight`, `strokeOpacity`, `dashed`, `clickable`, `zIndex`, and `onClick`.
   - `<MapCircleDot>` / `<MapGeoJsonDots>`: renders stop/waypoint circle dots.
   - `cameraUtils.ts`: `fitMapBounds(map, bounds, padding, maxZoom)` and `animateCamera(map, target, durationMs)` (rAF tween over `map.moveCamera()` for smooth `center` + `zoom` + `heading` + `tilt` transitions).

### Phase 3: Migrate the 8 Map UI Surfaces (~2 – 2.5 days)
1. **Stops Modals**:
   - [StopCoordinatePreviewDialog.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopCoordinatePreviewDialog.tsx): `<GoogleMapView>` + `<AdvancedMarker>`.
   - [StopLocationPickerDialog.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopLocationPickerDialog.tsx): track drag vs programmatic camera moves (`onDragstart` / `onIdle`), `onClick`, `panTo`/`setZoom`.
2. **Fleet & Live Telemetry**:
   - [BusLiveTelemetryMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/components/BusLiveTelemetryMap.tsx): `<GoogleMapView>` + `<AdvancedMarker>` + `fitMapBounds`.
   - [BusLiveTelemetryPage.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/buses/BusLiveTelemetryPage.tsx#L1424-L1478): `<MapPolyline>` trail + waypoint dots + `<AdvancedMarker>` `<BusMapMarker>`.
3. **Territory Coverage & Route Preview**:
   - [TerritoryCoverageMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/components/common/TerritoryCoverageMap.tsx): dashed `<MapPolyline>` spokes + stop dots + `<AdvancedMarker>` depot pills.
   - [RoutePreviewMapDialog.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutePreviewMapDialog.tsx): solid/dashed `<MapPolyline>` comparison + `<AdvancedMarker>` numbered pins.
   - Decide whether to migrate or remove orphaned [RoutesNetworkMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutesNetworkMap.tsx).
4. **Route Editor, Simulation & Bus Kiosk (`JourneyRouteMap.tsx`)**:
   - [JourneyRouteMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx): per-leg clickable `<MapPolyline>`, `<AdvancedMarker gmpDraggable>` for `RouteGuideMarker`, traveled/remaining split `<MapPolyline>`s, PAS announcement `<AdvancedMarker>`s, heading-adjusted `<BusMapMarker>`, and 3D `tilt`/`heading` follow camera via `animateCamera`/`moveCamera`.
   - Verify [JourneyFlow.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/editor/components/JourneyFlow.tsx), [RouteSimulation.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/editor/components/RouteSimulation.tsx), and [KioskRouteMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/busKiosk/components/KioskRouteMap.tsx) end-to-end.

### Phase 4: Migrate Geocoding, Road Routing & Thumbnails (~2 – 2.5 days)
1. **Address Autocomplete**:
   - Refactor [addressSearchService.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/services/addressSearchService.ts) & [StopAddressSearch.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopAddressSearch.tsx) to Google **Places API (New)** with `AutocompleteSessionToken` and `includedRegionCodes: [env.VITE_MAP_COUNTRY_CODE]`.
2. **Road Routing**:
   - Refactor [roadRoutingService.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/services/roadRoutingService.ts) to call `POST https://routes.googleapis.com/directions/v2:computeRoutes` with `travelMode: "DRIVE"`, `routingPreference: "TRAFFIC_UNAWARE"`, `via: true` for `pass_through` guide points, `MAX_WAYPOINTS_PER_REQUEST` lowered from 40 to `<= 12`–`25`, polyline decoding, and maneuver mapping into `RouteManeuverStep`.
   - Update attribution strings in [JourneyRouteMap.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/components/JourneyRouteMap.tsx#L846), [RoutePreviewMapDialog.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/components/RoutePreviewMapDialog.tsx#L419), and [RouteSimulation.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/routes/editor/components/RouteSimulation.tsx#L385).
3. **Static Thumbnails**:
   - Replace [mapSnapshotQueue.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/utils/mapSnapshotQueue.ts) offscreen MapLibre rendering with **Maps Static API** URL builder (with `IntersectionObserver` + URL memoization in [StopCoordinatePreview.tsx](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/pages/stops/components/StopCoordinatePreview.tsx)).

### Phase 5: Cleanup, Unit Tests & Verification (~0.5 – 1 day)
1. Remove `maplibre-gl`, `react-map-gl`, `leaflet`, and `@types/leaflet` from `package.json`.
2. Update mocked tests in [roadRoutingService.test.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/routes/__tests__/roadRoutingService.test.ts), [stopLocationPicker.test.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/__tests__/stopLocationPicker.test.ts), and [mapSnapshotQueue.test.ts](file:///Users/vinaykongari/personal/rms-frontend-refactored/src/features/stops/__tests__/mapSnapshotQueue.test.ts).
3. Run `pnpm typecheck`, `pnpm build`, `pnpm lint`, `pnpm test`, and visually verify all 9 map-enabled routes in both light and dark themes.
