/**
 * EletroRota BR — Configuração central e desacoplamento de provedores (RNF-04)
 * Permite alternar tiles, roteirização e geocodificação sem reescrever a lógica de negócio.
 */
(function (global) {
  'use strict';

  const CONFIG = {
    APP_NAME: 'EletroRota BR',
    VERSION: '1.0.0-mvp',
    MAP_CENTER: [-23.5505, -46.6333], // São Paulo, BR
    MAP_ZOOM: 7,
    MIN_ZOOM: 4,
    MAX_ZOOM: 19,

    // Limite de tempo (minutos) para considerar o sinal da estação desatualizado (RF-06)
    STALE_HEARTBEAT_MINUTES: 30,

    // Raio padrão de busca no corredor da rota em km (RF-12)
    DEFAULT_CORRIDOR_RADIUS_KM: 5,

    // Margem mínima de segurança da bateria na chegada (%) (RF-11)
    DEFAULT_SAFETY_MARGIN_PCT: 15,

    // Rate limit local para check-ins colaborativos em segundos (RNF-05)
    CHECKIN_RATE_LIMIT_SECONDS: 20,

    // Camadas de mapa open-source gratuitas sem API Key (RNF-04, RIMP-03)
    TILE_LAYERS: {
      osm: {
        name: 'Padrão (OpenStreetMap)',
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
        maxZoom: 19
      },
      esri_street: {
        name: 'Ruas (Esri World)',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, USGS, NOAA',
        maxZoom: 19
      },
      esri_light: {
        name: 'Claro (Esri Canvas)',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
        maxZoom: 16
      },
      esri_sat: {
        name: 'Satélite (Esri Imagery)',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
        maxZoom: 18
      },
      opentopo: {
        name: 'Relevo (OpenTopoMap)',
        url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
        attribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap',
        subdomains: 'abc',
        maxZoom: 17
      }
    },

    // Provedores de roteirização e geocodificação (Fase 1 aberta via CORS)
    SERVICES: {
      OSRM_ROUTE_URL: 'https://router.project-osrm.org/route/v1/driving',
      PHOTON_URL: 'https://photon.komoot.io/api/',
      NOMINATIM_URL: 'https://nominatim.openstreetmap.org/search',
      OCM_API_URL: 'https://eletrorota-br.pages.dev/api/ocm',
      REQUEST_TIMEOUT_MS: 9000
    },

    // Chave privada removida do frontend — gerenciada via secret OCM_API_KEY no Cloudflare Pages (RNF-06)
    OCM_OPTIONAL_KEY: '',

    // Referência visual das categorias de potência (RF-03)
    POWER_TIERS: [
      { id: 'all', label: 'Qualquer', min: 0 },
      { id: 'slow', label: 'Até 7,4 kW', min: 0, max: 7.4 },
      { id: 'semi', label: '11–22 kW', min: 11 },
      { id: 'fast', label: '50–150 kW', min: 50 },
      { id: 'ultra', label: '>150 kW', min: 150 }
    ],

    CONNECTOR_TYPES: ['CCS2', 'Tipo 2', 'CHAdeMO', 'GB/T'],

    AMENITY_LABELS: {
      banheiro: { label: 'Banheiros', icon: 'wc' },
      cafe: { label: 'Café / Restaurante', icon: 'coffee' },
      wifi: { label: 'Wi-Fi', icon: 'wifi' },
      cobertura: { label: 'Cobertura', icon: 'roof' },
      iluminacao: { label: 'Iluminação 24h', icon: 'light' },
      seguranca: { label: 'Segurança / Câmeras', icon: 'shield' },
      mercado: { label: 'Conveniência', icon: 'store' },
      hotel: { label: 'Hotel próximo', icon: 'hotel' }
    }
  };

  global.EletroRota = global.EletroRota || {};
  global.EletroRota.CONFIG = CONFIG;
})(window);
