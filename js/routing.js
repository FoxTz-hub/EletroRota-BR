/**
 * EletroRota BR — Roteirização OSRM, Geocodificação Photon/Nominatim,
 * Simulação de Bateria e Busca no Corredor (RF-10, RF-11, RF-12, RIMP-03, RIMP-04)
 */
(function (global) {
  'use strict';

  const { CONFIG } = global.EletroRota;

  function fetchWithTimeout(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs || CONFIG.SERVICES.REQUEST_TIMEOUT_MS);
    return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
  }

  /**
   * Distância Haversine em km entre dois pontos geográficos
   */
  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * Geocodificação via Photon API (Komoot/OSM) com fallback para Nominatim
   */
  async function geocode(query) {
    const trimmed = String(query || '').trim();
    if (trimmed.length < 3) return [];

    // 1. Tenta Photon (focado no Brasil via bbox/bias)
    try {
      const photonUrl = `${CONFIG.SERVICES.PHOTON_URL}?q=${encodeURIComponent(trimmed)}&limit=6&lang=pt&lat=-23.55&lon=-46.63`;
      const resp = await fetchWithTimeout(photonUrl, 6000);
      if (resp.ok) {
        const json = await resp.json();
        const features = Array.isArray(json.features) ? json.features : [];
        if (features.length > 0) {
          return features.map((f) => {
            const p = f.properties || {};
            const coords = (f.geometry && f.geometry.coordinates) || [0, 0];
            const subtitle = [p.city || p.town || p.village, p.state, p.country].filter(Boolean).join(', ');
            return {
              label: p.name || subtitle || trimmed,
              subtitle: subtitle || 'Brasil',
              lat: Number(coords[1]),
              lng: Number(coords[0]),
              source: 'photon'
            };
          });
        }
      }
    } catch (_) {
      // fallback abaixo
    }

    // 2. Fallback Nominatim
    try {
      const nomUrl = `${CONFIG.SERVICES.NOMINATIM_URL}?format=json&q=${encodeURIComponent(trimmed)}&countrycodes=br&limit=5&accept-language=pt-BR`;
      const resp = await fetchWithTimeout(nomUrl, 7000);
      if (resp.ok) {
        const list = await resp.json();
        if (Array.isArray(list)) {
          return list.map((item) => {
            const parts = String(item.display_name || '').split(',');
            return {
              label: parts[0] || trimmed,
              subtitle: parts.slice(1, 4).join(',').trim(),
              lat: Number(item.lat),
              lng: Number(item.lon),
              source: 'nominatim'
            };
          });
        }
      }
    } catch (_) {
      // sem resultado
    }

    return [];
  }

  /**
   * Calcula rota viária via OSRM público.
   * Trata lentidão/falha com fallback claro (RIMP-04).
   */
  async function calculateRoute(points) {
    if (!points || points.length < 2) {
      throw new Error('Informe origem e destino para calcular a rota.');
    }

    const coordParam = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const url = `${CONFIG.SERVICES.OSRM_ROUTE_URL}/${coordParam}?overview=full&geometries=geojson&steps=false`;

    try {
      const resp = await fetchWithTimeout(url, CONFIG.SERVICES.REQUEST_TIMEOUT_MS);
      if (!resp.ok) throw new Error(`Servidor OSRM retornou HTTP ${resp.status}`);
      const data = await resp.json();
      if (data.code !== 'Ok' || !data.routes || !data.routes[0]) {
        throw new Error('Não foi possível encontrar trajeto viário entre os pontos.');
      }

      const route = data.routes[0];
      const latLngs = route.geometry.coordinates.map((c) => [c[1], c[0]]);
      return {
        coordinates: latLngs,
        distanceKm: route.distance / 1000,
        durationMin: route.duration / 60,
        isFallback: false,
        notice: ''
      };
    } catch (err) {
      // Fallback estimado (linha reta × fator rodoviário 1.25)
      let straightKm = 0;
      for (let i = 0; i < points.length - 1; i++) {
        straightKm += haversineKm(points[i].lat, points[i].lng, points[i + 1].lat, points[i + 1].lng);
      }
      const estimatedKm = straightKm * 1.25;
      return {
        coordinates: points.map((p) => [p.lat, p.lng]),
        distanceKm: estimatedKm,
        durationMin: (estimatedKm / 80) * 60,
        isFallback: true,
        notice: 'Servidor público OSRM indisponível ou lento no momento. Exibindo estimativa aproximada em linha reta.'
      };
    }
  }

  /**
   * Simulação de consumo energético e bateria (RF-11)
   */
  function simulateBattery(params) {
    const distanceKm = Math.max(0, Number(params.distanceKm) || 0);
    const batteryCapacityKwh = Math.max(10, Number(params.batteryCapacityKwh) || 60);
    const consumptionKwhPer100 = Math.max(5, Number(params.consumptionKwhPer100) || 16);
    const initialSocPct = Math.min(100, Math.max(1, Number(params.initialSocPct) || 100));
    const safetyMarginPct = Math.min(50, Math.max(5, Number(params.safetyMarginPct) || CONFIG.DEFAULT_SAFETY_MARGIN_PCT));

    const energyNeededKwh = (distanceKm / 100) * consumptionKwhPer100;
    const initialEnergyKwh = (initialSocPct / 100) * batteryCapacityKwh;
    const remainingEnergyKwh = initialEnergyKwh - energyNeededKwh;
    const arrivalSocPct = (remainingEnergyKwh / batteryCapacityKwh) * 100;
    const rangeAtInitialKwh = (initialEnergyKwh / consumptionKwhPer100) * 100;

    let level = 'ok';
    let message = `Autonomia suficiente! Chegada estimada com ${Math.round(arrivalSocPct)}% de bateria (acima da margem de ${safetyMarginPct}%).`;

    if (arrivalSocPct < 0) {
      level = 'danger';
      message = `Bateria insuficiente! Faltam cerca de ${Math.abs(remainingEnergyKwh).toFixed(1)} kWh para concluir o trajeto. Adicione uma parada de recarga.`;
    } else if (arrivalSocPct < safetyMarginPct) {
      level = 'warn';
      message = `Atenção: chegada estimada com ${Math.round(arrivalSocPct)}%, abaixo da margem de segurança de ${safetyMarginPct}%. Recomenda-se uma parada rápida.`;
    }

    return {
      energyNeededKwh,
      initialEnergyKwh,
      remainingEnergyKwh,
      arrivalSocPct,
      rangeAtInitialKwh,
      safetyMarginPct,
      level,
      message
    };
  }

  /**
   * Busca estações dentro de um raio (km) ao longo da polilinha da rota (RF-12)
   * Calcula também a distância acumulada real da origem até cada posto ao longo do trajeto.
   */
  function findStationsInCorridor(stations, routeCoordsLatLng, radiusKm) {
    if (!routeCoordsLatLng || routeCoordsLatLng.length < 2) return [];
    const maxRadius = Math.max(1, Number(radiusKm) || CONFIG.DEFAULT_CORRIDOR_RADIUS_KM);

    // Amostra pontos ao longo da rota mantendo distância acumulada real em km
    const step = Math.max(1, Math.floor(routeCoordsLatLng.length / 250));
    const sampled = [];
    let cumKm = 0;
    for (let i = 0; i < routeCoordsLatLng.length; i++) {
      if (i > 0) {
        cumKm += haversineKm(
          routeCoordsLatLng[i - 1][0],
          routeCoordsLatLng[i - 1][1],
          routeCoordsLatLng[i][0],
          routeCoordsLatLng[i][1]
        );
      }
      if (i % step === 0 || i === routeCoordsLatLng.length - 1) {
        sampled.push({
          lat: routeCoordsLatLng[i][0],
          lng: routeCoordsLatLng[i][1],
          idx: i,
          cumKm
        });
      }
    }

    const totalPolylineKm = Math.max(cumKm, 0.001);
    const matches = [];
    stations.forEach((st) => {
      let minDist = Infinity;
      let nearestSample = sampled[0];
      for (let i = 0; i < sampled.length; i++) {
        const d = haversineKm(st.lat, st.lng, sampled[i].lat, sampled[i].lng);
        if (d < minDist) {
          minDist = d;
          nearestSample = sampled[i];
        }
      }
      if (minDist <= maxRadius) {
        matches.push({
          station: st,
          distanceFromRouteKm: minDist,
          distanceAlongRouteKm: nearestSample.cumKm,
          progressRatio: nearestSample.cumKm / totalPolylineKm
        });
      }
    });

    return matches.sort((a, b) => a.distanceAlongRouteKm - b.distanceAlongRouteKm);
  }

  /**
   * Seleciona apenas as paradas de recarga NECESSÁRIAS com base na autonomia do veículo (RF-11/RF-13).
   * Parte com a bateria informada (padrão 100%) e recarrega até 80% (faixa mais eficiente DC) em cada parada.
   */
  function selectNecessaryStops(params) {
    const corridorStations = params.corridorStations || [];
    const totalDistanceKm = Math.max(0, Number(params.totalDistanceKm) || 0);
    const batteryCapacityKwh = Math.max(10, Number(params.batteryCapacityKwh) || 60);
    const consumptionKwhPer100 = Math.max(5, Number(params.consumptionKwhPer100) || 16);
    const initialSocPct = Math.min(100, Math.max(1, Number(params.initialSocPct) || 100));
    const safetyMarginPct = Math.min(50, Math.max(5, Number(params.safetyMarginPct) || CONFIG.DEFAULT_SAFETY_MARGIN_PCT));
    const rechargeTargetPct = Math.min(100, Math.max(safetyMarginPct + 20, Number(params.rechargeTargetPct) || 80));

    const kmPerSocPct = (batteryCapacityKwh / consumptionKwhPer100); // km por 1% de bateria
    let currentDistKm = 0;
    let currentSocPct = initialSocPct;

    // Chega direto ao destino com margem de segurança -> nenhuma parada necessária!
    const initialMaxKm = (currentSocPct - safetyMarginPct) * kmPerSocPct;
    if (totalDistanceKm <= initialMaxKm) {
      return {
        stops: [],
        legs: [{
          fromKm: 0,
          toKm: totalDistanceKm,
          startSocPct: currentSocPct,
          arrivalSocPct: currentSocPct - totalDistanceKm / kmPerSocPct
        }],
        finalArrivalSocPct: currentSocPct - totalDistanceKm / kmPerSocPct,
        unreachableGap: false
      };
    }

    // Ordena estações pela distância real percorrida ao longo da rota
    const ordered = corridorStations
      .slice()
      .sort((a, b) => a.distanceAlongRouteKm - b.distanceAlongRouteKm)
      .filter((item) => item.distanceAlongRouteKm > 1 && item.distanceAlongRouteKm < totalDistanceKm - 1);

    const selectedStops = [];
    const legs = [];
    let unreachableGap = false;
    const maxStops = 15;
    const { Stations } = global.EletroRota;

    while (selectedStops.length < maxStops) {
      const maxReachKm = (currentSocPct - safetyMarginPct) * kmPerSocPct;
      const remainingKm = totalDistanceKm - currentDistKm;

      if (remainingKm <= maxReachKm) {
        const arrivalSoc = currentSocPct - remainingKm / kmPerSocPct;
        legs.push({
          fromKm: currentDistKm,
          toKm: totalDistanceKm,
          startSocPct: currentSocPct,
          arrivalSocPct: arrivalSoc
        });
        return { stops: selectedStops, legs, finalArrivalSocPct: arrivalSoc, unreachableGap: false };
      }

      const maxTargetDist = currentDistKm + maxReachKm;
      const reachable = ordered.filter(
        (item) => item.distanceAlongRouteKm > currentDistKm + 5 && item.distanceAlongRouteKm <= maxTargetDist
      );

      if (reachable.length === 0) {
        unreachableGap = true;
        break;
      }

      // Escolhe o posto mais distante viável, dando leve bônus para estações livres e mais potentes (DC rápido)
      let best = reachable[0];
      let bestScore = -Infinity;
      const windowStart = Math.max(currentDistKm, maxTargetDist - 60);

      reachable.forEach((item) => {
        const status = Stations ? Stations.getStationStatus(item.station) : 'available';
        if (status === 'offline') return; // evita paradas offline se houver opção
        const maxKw = Stations ? Stations.getStationMaxPower(item.station) : 50;
        const progressScore = item.distanceAlongRouteKm;
        const statusBonus = status === 'available' ? 18 : status === 'occupied' ? 4 : 0;
        const powerBonus = Math.min(25, maxKw / 8);
        const nearMaxPenalty = item.distanceAlongRouteKm >= windowStart ? 10 : 0;
        const score = progressScore + statusBonus + powerBonus + nearMaxPenalty;
        if (score > bestScore) {
          bestScore = score;
          best = item;
        }
      });

      const legKm = best.distanceAlongRouteKm - currentDistKm;
      const arrivalSoc = currentSocPct - legKm / kmPerSocPct;
      selectedStops.push({
        station: best.station,
        distanceAlongRouteKm: best.distanceAlongRouteKm,
        arrivalSocPct: arrivalSoc,
        departSocPct: rechargeTargetPct
      });
      legs.push({
        fromKm: currentDistKm,
        toKm: best.distanceAlongRouteKm,
        startSocPct: currentSocPct,
        arrivalSocPct: arrivalSoc
      });

      currentDistKm = best.distanceAlongRouteKm;
      currentSocPct = rechargeTargetPct;
    }

    const finalArrival = currentSocPct - (totalDistanceKm - currentDistKm) / kmPerSocPct;
    return { stops: selectedStops, legs, finalArrivalSocPct: finalArrival, unreachableGap };
  }

  function formatDuration(minutes) {
    const total = Math.max(1, Math.round(minutes));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h === 0) return `${m} min`;
    return `${h}h ${m < 10 ? '0' + m : m}min`;
  }

  global.EletroRota.Routing = {
    haversineKm,
    geocode,
    calculateRoute,
    simulateBattery,
    findStationsInCorridor,
    selectNecessaryStops,
    formatDuration
  };
})(window);
