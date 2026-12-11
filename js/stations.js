/**
 * EletroRota BR — Carregamento de estações, cálculo de status/heartbeat (RF-05, RF-06)
 * e sincronização opcional com Open Charge Map (RF-14).
 */
(function (global) {
  'use strict';

  const { CONFIG, Storage } = global.EletroRota;

  const STATUS_META = {
    available: { label: 'Disponível', color: '#10b981' },
    occupied: { label: 'Ocupado', color: '#f59e0b' },
    offline: { label: 'Offline / Falha', color: '#ef4444' },
    stale: { label: 'Sem sinal recente', color: '#64748b' }
  };

  function normalizeStation(raw, baseTime) {
    const now = baseTime || Date.now();
    const offsetMin = typeof raw.heartbeat_offset_min === 'number' ? raw.heartbeat_offset_min : 5;
    const ultimoHeartbeat = raw.ultimo_heartbeat || new Date(now - offsetMin * 60000).toISOString();

    return Object.assign({}, raw, {
      ultimo_heartbeat: ultimoHeartbeat,
      conectores: Array.isArray(raw.conectores) ? raw.conectores.map((c) => Object.assign({}, c)) : [],
      comodidades: Array.isArray(raw.comodidades) ? raw.comodidades : []
    });
  }

  function applyOverrides(stations) {
    const overrides = Storage.getStationOverrides();
    return stations.map((st) => {
      const ov = overrides[st.id];
      if (!ov) return st;
      const merged = Object.assign({}, st);
      if (ov.ultimo_heartbeat) merged.ultimo_heartbeat = ov.ultimo_heartbeat;
      if (ov.statusOverride && merged.conectores.length > 0) {
        if (ov.statusOverride === 'checkin') {
          const freeIdx = merged.conectores.findIndex((c) => c.status_atual === 'available');
          if (freeIdx >= 0) {
            merged.conectores[freeIdx].status_atual = 'occupied';
            merged.conectores[freeIdx].tempo_uso_min = Math.max(1, Math.round((Date.now() - new Date(ov.ultimo_heartbeat).getTime()) / 60000));
          }
        } else if (ov.statusOverride === 'livre') {
          const occIdx = merged.conectores.findIndex((c) => c.status_atual === 'occupied');
          if (occIdx >= 0) {
            merged.conectores[occIdx].status_atual = 'available';
            merged.conectores[occIdx].tempo_uso_min = 0;
          }
        } else if (ov.statusOverride === 'falha') {
          merged.conectores[0].status_atual = 'fault';
        }
      }
      return merged;
    });
  }

  async function loadInitialStations() {
    const now = Date.now();
    try {
      const resp = await fetch('./data/stations.json', { cache: 'no-cache' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      const normalized = data.map((s) => normalizeStation(s, now));
      Storage.saveCachedStations(normalized);
      return applyOverrides(normalized);
    } catch (_) {
      const cached = Storage.getCachedStations();
      if (cached && cached.length > 0) {
        return applyOverrides(cached);
      }
      return [];
    }
  }

  function getHeartbeatMinutesAgo(station) {
    const ts = new Date(station.ultimo_heartbeat).getTime();
    if (!Number.isFinite(ts)) return 999;
    return Math.max(0, Math.floor((Date.now() - ts) / 60000));
  }

  function isHeartbeatStale(station) {
    return getHeartbeatMinutesAgo(station) > CONFIG.STALE_HEARTBEAT_MINUTES;
  }

  function formatHeartbeatText(minutes) {
    if (minutes <= 0) return 'Atualizado agora mesmo';
    if (minutes === 1) return 'Atualizado há 1 min';
    if (minutes < 60) return `Atualizado há ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Atualizado há ${hours}h ${minutes % 60}min`;
    return `Atualizado há ${Math.floor(hours / 24)} dia(s)`;
  }

  function getStationMaxPower(station) {
    if (!station.conectores || station.conectores.length === 0) return 0;
    return Math.max(...station.conectores.map((c) => Number(c.potencia_kw) || 0));
  }

  /**
   * Determina o status agregado da estação para cor do pin (RF-01):
   * - Cinza (stale): sem sinal recente (>30 min)
   * - Verde (available): ao menos um conector livre
   * - Amarelo (occupied): nenhum livre, mas ao menos um em uso
   * - Vermelho (offline): todos em falha/offline
   */
  function getStationStatus(station) {
    if (isHeartbeatStale(station)) return 'stale';
    const connectors = station.conectores || [];
    if (connectors.length === 0) return 'offline';
    const hasFree = connectors.some((c) => c.status_atual === 'available');
    if (hasFree) return 'available';
    const hasOccupied = connectors.some((c) => c.status_atual === 'occupied');
    if (hasOccupied) return 'occupied';
    return 'offline';
  }

  function getConnectorCounts(station) {
    const res = { free: 0, occupied: 0, fault: 0, total: 0 };
    (station.conectores || []).forEach((c) => {
      res.total++;
      if (c.status_atual === 'available') res.free++;
      else if (c.status_atual === 'occupied') res.occupied++;
      else res.fault++;
    });
    return res;
  }

  /**
   * Sincronização opcional com API aberta do Open Charge Map (RF-14)
   */
  function mapOcmConnectionType(title) {
    const t = String(title || '').toLowerCase();
    if (t.includes('ccs')) return 'CCS2';
    if (t.includes('chademo')) return 'CHAdeMO';
    if (t.includes('gb/t') || t.includes('gbt')) return 'GB/T';
    return 'Tipo 2';
  }

  async function syncFromOpenChargeMap(lat, lng, distanceKm, optionalApiKey) {
    const params = new URLSearchParams({
      output: 'json',
      countrycode: 'BR',
      latitude: String(lat),
      longitude: String(lng),
      distance: String(distanceKm || 100),
      distanceunit: 'KM',
      maxresults: '25',
      compact: 'true',
      verbose: 'false'
    });
    const key = optionalApiKey || CONFIG.OCM_OPTIONAL_KEY;
    if (key) params.set('key', key);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONFIG.SERVICES.REQUEST_TIMEOUT_MS);
    try {
      const resp = await fetch(`${CONFIG.SERVICES.OCM_API_URL}?${params.toString()}`, {
        signal: controller.signal
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const list = await resp.json();
      const mapped = (Array.isArray(list) ? list : [])
        .filter((item) => item.AddressInfo && item.AddressInfo.Latitude && item.AddressInfo.Longitude)
        .map((item) => {
          const info = item.AddressInfo;
          const conns = (item.Connections || []).map((c, idx) => ({
            id: `ocm-${item.ID}-${idx}`,
            tipo_plug: mapOcmConnectionType(c.ConnectionType && c.ConnectionType.Title),
            corrente: Number(c.PowerKW) >= 30 ? 'DC' : 'AC',
            potencia_kw: Number(c.PowerKW) || 22,
            potencia_compartilhada: false,
            status_atual: 'available',
            tempo_uso_min: 0
          }));
          return {
            id: `ocm-${item.ID}`,
            nome: info.Title || 'Eletroposto (Open Charge Map)',
            operadora: (item.OperatorInfo && item.OperatorInfo.Title) || 'Operadora Independente',
            endereco: info.AddressLine1 || 'Endereço não informado',
            cidade_uf: [info.Town, info.StateOrProvince].filter(Boolean).join(', ') || 'Brasil',
            lat: Number(info.Latitude),
            lng: Number(info.Longitude),
            acesso: 'Público 24h',
            gratuito: Boolean(item.UsageCost && String(item.UsageCost).toLowerCase().includes('free')),
            horario_funcionamento: 'Consulte no local',
            metodo_liberacao: 'App da operadora',
            tarifa_kwh: 0,
            taxa_desbloqueio: 0,
            tarifa_ociosidade: item.UsageCost || 'Informação não informada (OCM)',
            comodidades: [],
            ultimo_heartbeat: item.DateLastStatusUpdate || new Date().toISOString(),
            conectores: conns.length > 0 ? conns : [{
              id: `ocm-${item.ID}-0`,
              tipo_plug: 'Tipo 2',
              corrente: 'AC',
              potencia_kw: 22,
              potencia_compartilhada: false,
              status_atual: 'available',
              tempo_uso_min: 0
            }],
            source: 'ocm'
          };
        });
      return mapped;
    } finally {
      clearTimeout(timer);
    }
  }

  global.EletroRota.Stations = {
    STATUS_META,
    loadInitialStations,
    getHeartbeatMinutesAgo,
    isHeartbeatStale,
    formatHeartbeatText,
    getStationMaxPower,
    getStationStatus,
    getConnectorCounts,
    syncFromOpenChargeMap
  };
})(window);
