/**
 * EletroRota BR — Camada de Mapa (Leaflet + MarkerCluster + Rotas + GPS)
 * Requisitos: RF-01, RF-02, RNF-04
 */
(function (global) {
  'use strict';

  const { CONFIG, Storage, Stations } = global.EletroRota;

  let map = null;
  let currentTileLayer = null;
  let currentLayerId = 'osm';
  let clusterGroup = null;
  let stationMarkers = new Map();
  let routeLayerGroup = null;
  let corridorLayerGroup = null;
  let userLocationMarker = null;
  let selectedStationId = null;
  let onStationSelectCb = null;
  let onMapClickCb = null;
  let onMoveEndCb = null;

  function init(containerId, options) {
    onStationSelectCb = options && options.onStationSelect;
    onMapClickCb = options && options.onMapClick;
    onMoveEndCb = options && options.onMoveEnd;

    map = L.map(containerId, {
      center: CONFIG.MAP_CENTER,
      zoom: CONFIG.MAP_ZOOM,
      minZoom: CONFIG.MIN_ZOOM,
      maxZoom: CONFIG.MAX_ZOOM,
      zoomControl: true
    });

    currentLayerId = Storage.getMapLayer() || 'osm';
    setBaseLayer(currentLayerId);

    clusterGroup = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 48,
      spiderfyOnMaxZoom: true,
      iconCreateFunction(cluster) {
        const count = cluster.getChildCount();
        return L.divIcon({
          html: `<div>${count}</div>`,
          className: 'marker-cluster-ev',
          iconSize: [42, 42]
        });
      }
    });

    routeLayerGroup = L.layerGroup().addTo(map);
    corridorLayerGroup = L.layerGroup().addTo(map);
    map.addLayer(clusterGroup);

    map.on('click', (ev) => {
      if (typeof onMapClickCb === 'function') {
        onMapClickCb(ev.latlng);
      }
    });

    map.on('moveend', () => {
      if (typeof onMoveEndCb === 'function') {
        onMoveEndCb({
          center: getCenter(),
          radiusKm: getViewportRadiusKm()
        });
      }
    });

    return map;
  }

  function setBaseLayer(layerId) {
    const validId = CONFIG.TILE_LAYERS[layerId] ? layerId : 'osm';
    const def = CONFIG.TILE_LAYERS[validId];
    if (currentTileLayer) {
      map.removeLayer(currentTileLayer);
    }
    const tileOpts = {
      attribution: def.attribution,
      maxZoom: def.maxZoom || 19
    };
    if (def.subdomains) {
      tileOpts.subdomains = def.subdomains;
    }
    currentTileLayer = L.tileLayer(def.url, tileOpts).addTo(map);
    currentLayerId = validId;
    Storage.saveMapLayer(validId);
  }

  function getCurrentLayerId() {
    return currentLayerId;
  }

  function buildPinIcon(station, isSelected, inCorridor) {
    const status = Stations.getStationStatus(station);
    const maxKw = Stations.getStationMaxPower(station);
    const labelKw = maxKw > 0 ? `${Math.round(maxKw)}kW` : 'EV';
    const classes = ['ev-pin', `status-${status}`];
    if (isSelected) classes.push('selected');
    if (inCorridor) classes.push('in-corridor');

    const safeTitle =
      global.EletroRota.UI && typeof global.EletroRota.UI.escapeHtml === 'function'
        ? global.EletroRota.UI.escapeHtml(station.nome)
        : String(station.nome || '').replace(/[<>"&']/g, '');

    return L.divIcon({
      className: 'ev-marker-wrap',
      html: `<div class="${classes.join(' ')}" title="${safeTitle}"><span>${labelKw}</span></div>`,
      iconSize: [48, 36],
      iconAnchor: [24, 34]
    });
  }

  function renderStations(stations, corridorIds) {
    const corridorSet = new Set(corridorIds || []);
    clusterGroup.clearLayers();
    stationMarkers.clear();

    const markers = stations.map((st) => {
      const marker = L.marker([st.lat, st.lng], {
        icon: buildPinIcon(st, st.id === selectedStationId, corridorSet.has(st.id))
      });
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        if (typeof onStationSelectCb === 'function') {
          onStationSelectCb(st);
        }
      });
      stationMarkers.set(st.id, { marker, station: st });
      return marker;
    });

    clusterGroup.addLayers(markers);
  }

  function setSelectedStation(stationId, corridorIds) {
    selectedStationId = stationId;
    const corridorSet = new Set(corridorIds || []);
    stationMarkers.forEach(({ marker, station }, id) => {
      marker.setIcon(buildPinIcon(station, id === selectedStationId, corridorSet.has(id)));
    });
  }

  function flyTo(lat, lng, zoom) {
    if (!map) return;
    map.flyTo([lat, lng], zoom || Math.max(map.getZoom(), 13), { duration: 0.7 });
  }

  function fitStations(stations) {
    if (!map || !stations || stations.length === 0) return;
    const bounds = L.latLngBounds(stations.map((s) => [s.lat, s.lng]));
    map.fitBounds(bounds, { padding: [70, 70], maxZoom: 14 });
  }

  function showUserLocation(lat, lng) {
    if (userLocationMarker) {
      userLocationMarker.setLatLng([lat, lng]);
    } else {
      userLocationMarker = L.marker([lat, lng], {
        icon: L.divIcon({
          className: 'ev-marker-wrap',
          html: '<div class="user-gps-dot" title="Sua localização"></div>',
          iconSize: [16, 16],
          iconAnchor: [8, 8]
        }),
        zIndexOffset: 1000
      }).addTo(map);
    }
    flyTo(lat, lng, 13);
  }

  function drawRoute(coordsLatLng, origin, destination, waypoints, isFallback) {
    routeLayerGroup.clearLayers();
    if (!coordsLatLng || coordsLatLng.length < 2) return;

    const polyline = L.polyline(coordsLatLng, {
      color: isFallback ? '#f59e0b' : '#0284c7',
      weight: 5,
      opacity: 0.88,
      dashArray: isFallback ? '10, 8' : null,
      lineJoin: 'round'
    }).addTo(routeLayerGroup);

    if (origin) {
      L.marker([origin.lat, origin.lng], {
        icon: L.divIcon({
          className: 'ev-marker-wrap',
          html: '<div class="route-point-pin route-point-origin" title="Origem">A</div>',
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        }),
        zIndexOffset: 900
      }).addTo(routeLayerGroup);
    }

    (waypoints || []).forEach((wp, idx) => {
      L.marker([wp.lat, wp.lng], {
        icon: L.divIcon({
          className: 'ev-marker-wrap',
          html: `<div class="route-point-pin route-point-stop" title="${wp.label || 'Parada'}">${idx + 1}</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        }),
        zIndexOffset: 920
      }).addTo(routeLayerGroup);
    });

    if (destination) {
      L.marker([destination.lat, destination.lng], {
        icon: L.divIcon({
          className: 'ev-marker-wrap',
          html: '<div class="route-point-pin route-point-dest" title="Destino">B</div>',
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        }),
        zIndexOffset: 910
      }).addTo(routeLayerGroup);
    }

    map.fitBounds(polyline.getBounds(), { padding: [90, 90] });
  }

  function clearRoute() {
    if (routeLayerGroup) routeLayerGroup.clearLayers();
    if (corridorLayerGroup) corridorLayerGroup.clearLayers();
  }

  function getCenter() {
    if (!map) return { lat: CONFIG.MAP_CENTER[0], lng: CONFIG.MAP_CENTER[1] };
    const c = map.getCenter();
    return { lat: c.lat, lng: c.lng };
  }

  function getViewportRadiusKm() {
    if (!map) return 120;
    const center = map.getCenter();
    const northEast = map.getBounds().getNorthEast();
    const radiusMeters = center.distanceTo(northEast);
    const radiusKm = Math.round(radiusMeters / 1000);
    return Math.max(25, Math.min(250, radiusKm));
  }

  global.EletroRota.MapController = {
    init,
    setBaseLayer,
    getCurrentLayerId,
    renderStations,
    setSelectedStation,
    flyTo,
    fitStations,
    showUserLocation,
    drawRoute,
    clearRoute,
    getCenter,
    getViewportRadiusKm
  };
})(window);
