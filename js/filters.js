/**
 * EletroRota BR — Filtros rápidos e persistentes (RF-03) + compatibilidade do veículo (RF-04)
 */
(function (global) {
  'use strict';

  const { Storage, Stations } = global.EletroRota;

  const DEFAULT_FILTERS = {
    connectors: [],       // ['CCS2', 'Tipo 2', 'CHAdeMO', 'GB/T']
    powerTier: 'all',     // 'all' | 'slow' | 'semi' | 'fast' | 'ultra'
    onlyAvailable: false,
    onlyFree: false,
    onlyPaid: false,
    access: 'all'         // 'all' | 'Público 24h' | 'Restrito'
  };

  function getSavedFilters() {
    const saved = Storage.getFilters();
    return Object.assign({}, DEFAULT_FILTERS, saved || {});
  }

  function saveFilters(filters) {
    Storage.saveFilters(filters);
  }

  function matchesPowerTier(maxPowerKw, tier) {
    if (!tier || tier === 'all') return true;
    if (tier === 'slow') return maxPowerKw <= 7.4;
    if (tier === 'semi') return maxPowerKw >= 11 && maxPowerKw <= 22;
    if (tier === 'fast') return maxPowerKw >= 50;
    if (tier === 'ultra') return maxPowerKw > 150;
    return true;
  }

  function applyFilters(stations, filters) {
    return stations.filter((st) => {
      if (filters.onlyAvailable && Stations.getStationStatus(st) !== 'available') {
        return false;
      }
      if (filters.onlyFree && !st.gratuito) {
        return false;
      }
      if (filters.onlyPaid && st.gratuito) {
        return false;
      }
      if (filters.access && filters.access !== 'all' && st.acesso !== filters.access) {
        return false;
      }
      if (filters.connectors && filters.connectors.length > 0) {
        const hasCompatible = (st.conectores || []).some((c) => filters.connectors.includes(c.tipo_plug));
        if (!hasCompatible) return false;
      }
      const maxPower = Stations.getStationMaxPower(st);
      if (!matchesPowerTier(maxPower, filters.powerTier)) {
        return false;
      }
      return true;
    });
  }

  function countActiveFilters(filters) {
    let count = 0;
    if (filters.connectors && filters.connectors.length > 0) count += filters.connectors.length;
    if (filters.powerTier && filters.powerTier !== 'all') count += 1;
    if (filters.onlyAvailable) count += 1;
    if (filters.onlyFree) count += 1;
    if (filters.onlyPaid) count += 1;
    if (filters.access && filters.access !== 'all') count += 1;
    return count;
  }

  global.EletroRota.Filters = {
    DEFAULT_FILTERS,
    getSavedFilters,
    saveFilters,
    applyFilters,
    countActiveFilters
  };
})(window);
