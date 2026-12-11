/**
 * EletroRota BR — Persistência local (LocalStorage) para MVP sem backend (RNF-06)
 */
(function (global) {
  'use strict';

  const KEYS = {
    FILTERS: 'eletro_rota_filters_v1',
    VEHICLE: 'eletro_rota_vehicle_v1',
    CHECKINS: 'eletro_rota_checkins_v1',
    LAST_CHECKIN_TS: 'eletro_rota_last_checkin_ts_v1',
    ACTIVE_ROUTE: 'eletro_rota_active_route_v1',
    MAP_LAYER: 'eletro_rota_map_layer_v1',
    STATION_OVERRIDES: 'eletro_rota_station_overrides_v1',
    CACHED_STATIONS: 'eletro_rota_cached_stations_v1'
  };

  function safeRead(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  const Storage = {
    KEYS,
    getFilters() {
      return safeRead(KEYS.FILTERS, null);
    },
    saveFilters(filters) {
      return safeWrite(KEYS.FILTERS, filters);
    },
    getVehicle() {
      return safeRead(KEYS.VEHICLE, null);
    },
    saveVehicle(vehicle) {
      return safeWrite(KEYS.VEHICLE, vehicle);
    },
    getCheckins() {
      return safeRead(KEYS.CHECKINS, {});
    },
    addCheckin(stationId, entry) {
      const all = this.getCheckins();
      all[stationId] = all[stationId] || [];
      all[stationId].unshift(entry);
      // Mantém os últimos 20 eventos por estação
      all[stationId] = all[stationId].slice(0, 20);
      safeWrite(KEYS.CHECKINS, all);
      return all[stationId];
    },
    getLastCheckinTs() {
      return Number(safeRead(KEYS.LAST_CHECKIN_TS, 0));
    },
    setLastCheckinTs(ts) {
      safeWrite(KEYS.LAST_CHECKIN_TS, ts);
    },
    getStationOverrides() {
      return safeRead(KEYS.STATION_OVERRIDES, {});
    },
    saveStationOverride(stationId, patch) {
      const all = this.getStationOverrides();
      all[stationId] = Object.assign({}, all[stationId], patch);
      safeWrite(KEYS.STATION_OVERRIDES, all);
    },
    getActiveRoute() {
      return safeRead(KEYS.ACTIVE_ROUTE, null);
    },
    saveActiveRoute(routeData) {
      return safeWrite(KEYS.ACTIVE_ROUTE, routeData);
    },
    clearActiveRoute() {
      try {
        global.localStorage.removeItem(KEYS.ACTIVE_ROUTE);
      } catch (_) {
        // noop
      }
    },
    getMapLayer() {
      const saved = safeRead(KEYS.MAP_LAYER, 'osm');
      // Migra camadas antigas do CartoDB (agora exigem API Key) para OpenStreetMap gratuito
      if (!saved || saved === 'voyager' || saved === 'positron' || saved === 'dark') {
        return 'osm';
      }
      return saved;
    },
    saveMapLayer(layerId) {
      safeWrite(KEYS.MAP_LAYER, layerId);
    },
    getCachedStations() {
      return safeRead(KEYS.CACHED_STATIONS, null);
    },
    saveCachedStations(list) {
      safeWrite(KEYS.CACHED_STATIONS, list);
    }
  };

  global.EletroRota = global.EletroRota || {};
  global.EletroRota.Storage = Storage;
})(window);
