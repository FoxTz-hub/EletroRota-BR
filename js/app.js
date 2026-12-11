/**
 * EletroRota BR — Orquestrador principal da aplicação
 */
(function (global) {
  'use strict';

  const {
    CONFIG,
    VEHICLE_PRESETS,
    Storage,
    Stations,
    Filters,
    MapController,
    Routing,
    UI
  } = global.EletroRota;

  const state = {
    allStations: [],
    filteredStations: [],
    filters: Filters.getSavedFilters(),
    vehicle: Storage.getVehicle() || VEHICLE_PRESETS[1], // BYD Dolphin Plus padrão
    selectedStationId: null,
    pickingTarget: null, // 'origin' | 'destination' | null
    ocmSync: {
      inFlight: false,
      lastCenter: null,
      lastRadiusKm: 0,
      debounceTimer: null
    },
    route: {
      origin: null,
      destination: null,
      waypoints: [],
      initialSocPct: 100,
      safetyMarginPct: CONFIG.DEFAULT_SAFETY_MARGIN_PCT,
      batteryCapacityKwh: 60.5,
      consumptionKwhPer100: 15.2,
      corridorRadiusKm: CONFIG.DEFAULT_CORRIDOR_RADIUS_KM,
      corridorStations: [],
      result: null,
      simulation: null,
      loading: false
    }
  };

  function syncVehicleToRoute() {
    state.route.batteryCapacityKwh = state.vehicle.capacidade_bateria_kwh;
    state.route.consumptionKwhPer100 = state.vehicle.consumo_medio_kwh_100km;
    const label = document.getElementById('vehicle-btn-label');
    if (label) {
      const shortName = state.vehicle.marca_modelo.split(' ').slice(0, 2).join(' ');
      label.textContent = shortName;
    }
  }

  function refreshStationsOnMap() {
    state.filteredStations = Filters.applyFilters(state.allStations, state.filters);
    const corridorIds = state.route.corridorStations.map((c) => c.station.id);
    MapController.renderStations(state.filteredStations, corridorIds);
    document.getElementById('visible-stations-count').textContent = state.filteredStations.length;
    updateFilterUI();
  }

  function updateFilterUI() {
    const activeCount = Filters.countActiveFilters(state.filters);
    const badge = document.getElementById('filter-badge');
    const clearChip = document.getElementById('chip-clear-all');
    if (activeCount > 0) {
      badge.textContent = activeCount;
      badge.classList.remove('hidden');
      clearChip.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
      clearChip.classList.add('hidden');
    }

    document.querySelectorAll('#quick-chips .chip[data-filter-type]').forEach((chip) => {
      const type = chip.dataset.filterType;
      const val = chip.dataset.value;
      let active = false;
      if (type === 'onlyAvailable') active = state.filters.onlyAvailable;
      else if (type === 'onlyFree') active = state.filters.onlyFree;
      else if (type === 'connector') active = state.filters.connectors.includes(val);
      else if (type === 'powerTier') active = state.filters.powerTier === val;
      else if (type === 'access') active = state.filters.access === val;
      chip.classList.toggle('active', active);
    });
  }

  function bindAutocomplete(inputEl, listEl, onSelect) {
    let debounceTimer = null;

    inputEl.addEventListener('input', () => {
      const q = inputEl.value.trim();
      clearTimeout(debounceTimer);
      if (q.length < 3) {
        listEl.classList.add('hidden');
        listEl.innerHTML = '';
        return;
      }

      debounceTimer = setTimeout(async () => {
        // Primeiro busca estações locais com o termo
        const lower = q.toLowerCase();
        const localMatches = state.allStations
          .filter(
            (s) =>
              s.nome.toLowerCase().includes(lower) ||
              s.cidade_uf.toLowerCase().includes(lower) ||
              s.operadora.toLowerCase().includes(lower)
          )
          .slice(0, 3)
          .map((s) => ({
            label: s.nome,
            subtitle: `${s.cidade_uf} · ${s.operadora}`,
            lat: s.lat,
            lng: s.lng,
            stationId: s.id,
            source: 'local'
          }));

        const geoMatches = await Routing.geocode(q);
        const combined = [...localMatches, ...geoMatches];

        if (combined.length === 0) {
          listEl.innerHTML = '<li class="autocomplete-item"><small>Nenhum resultado encontrado.</small></li>';
          listEl.classList.remove('hidden');
          return;
        }

        listEl.innerHTML = combined
          .map(
            (item, idx) => `
            <li class="autocomplete-item" data-idx="${idx}" role="option">
              <strong>
                ${item.source === 'local' ? '<span class="autocomplete-tag">Eletroposto</span>' : ''}
                ${UI.escapeHtml(item.label)}
              </strong>
              <small>${UI.escapeHtml(item.subtitle || '')}</small>
            </li>
          `
          )
          .join('');
        listEl.classList.remove('hidden');

        listEl.querySelectorAll('.autocomplete-item[data-idx]').forEach((li) => {
          li.addEventListener('click', () => {
            const chosen = combined[Number(li.dataset.idx)];
            inputEl.value = chosen.label;
            listEl.classList.add('hidden');
            onSelect(chosen);
          });
        });
      }, 320);
    });

    document.addEventListener('click', (ev) => {
      if (!inputEl.contains(ev.target) && !listEl.contains(ev.target)) {
        listEl.classList.add('hidden');
      }
    });
  }

  function openStationPanel(station) {
    state.selectedStationId = station.id;
    const corridorIds = state.route.corridorStations.map((c) => c.station.id);
    MapController.setSelectedStation(station.id, corridorIds);

    const checkins = Storage.getCheckins()[station.id] || [];
    UI.renderStationDetails(station, checkins, {
      onAddWaypoint(st) {
        if (state.route.waypoints.some((w) => w.stationId === st.id)) {
          UI.showToast('Esta estação já está na lista de paradas.', 'warning');
          return;
        }
        state.route.waypoints.push({
          label: st.nome,
          lat: st.lat,
          lng: st.lng,
          stationId: st.id
        });
        UI.showToast(`Parada adicionada: ${st.nome}`, 'success');
        openRoutePanel();
        if (state.route.origin && state.route.destination) {
          runRouteCalculation();
        }
      },
      onSetDestination(st) {
        state.route.destination = { label: st.nome, lat: st.lat, lng: st.lng };
        openRoutePanel();
        UI.showToast('Destino definido! Informe a origem ou clique em GPS.', 'success');
      },
      onOpenCheckin(st, defaultType) {
        const lastTs = Storage.getLastCheckinTs();
        const elapsedSec = (Date.now() - lastTs) / 1000;
        if (elapsedSec < CONFIG.CHECKIN_RATE_LIMIT_SECONDS) {
          const wait = Math.ceil(CONFIG.CHECKIN_RATE_LIMIT_SECONDS - elapsedSec);
          UI.showToast(`Aguarde ${wait}s antes de enviar outro relato.`, 'warning');
          return;
        }
        UI.renderCheckinModal(st, defaultType, (payload) => {
          const entry = {
            id: 'ev-' + Date.now(),
            tipo_evento: payload.tipo_evento,
            comentario: payload.comentario,
            url_foto: payload.url_foto,
            criado_em: new Date().toISOString()
          };
          Storage.addCheckin(st.id, entry);
          Storage.setLastCheckinTs(Date.now());
          Storage.saveStationOverride(st.id, {
            ultimo_heartbeat: entry.criado_em,
            statusOverride: entry.tipo_evento
          });

          // Atualiza estado em memória imediatamente (RNF-01)
          st.ultimo_heartbeat = entry.criado_em;
          if (entry.tipo_evento === 'checkin') {
            const idx = st.conectores.findIndex((c) => c.status_atual === 'available');
            if (idx >= 0) {
              st.conectores[idx].status_atual = 'occupied';
              st.conectores[idx].tempo_uso_min = 1;
            }
          } else if (entry.tipo_evento === 'livre') {
            const idx = st.conectores.findIndex((c) => c.status_atual === 'occupied');
            if (idx >= 0) {
              st.conectores[idx].status_atual = 'available';
              st.conectores[idx].tempo_uso_min = 0;
            }
          } else if (entry.tipo_evento === 'falha' && st.conectores[0]) {
            st.conectores[0].status_atual = 'fault';
          }

          UI.closeModal();
          refreshStationsOnMap();
          openStationPanel(st);
          UI.showToast('Obrigado! Status atualizado na plataforma.', 'success');
        });
      }
    });
  }

  function startPickOnMap(target) {
    state.pickingTarget = target;
    const banner = document.getElementById('map-pick-banner');
    document.getElementById('map-pick-text').textContent =
      target === 'origin'
        ? 'Clique no mapa para definir a ORIGEM.'
        : 'Clique no mapa para definir o DESTINO.';
    banner.classList.remove('hidden');
  }

  function cancelPickOnMap() {
    state.pickingTarget = null;
    document.getElementById('map-pick-banner').classList.add('hidden');
  }

  async function runRouteCalculation(options) {
    const opts = options || {};
    const autoInclude = opts.autoIncludeCorridor !== false;
    const resetAutoStops = opts.resetAutoStops !== false;

    if (!state.route.origin || !state.route.destination) {
      UI.showToast('Informe a origem e o destino para traçar a rota.', 'warning');
      return;
    }

    // Ao recalcular com novos parâmetros de bateria, remove paradas automáticas antigas
    // para que o planejamento reflita exatamente os valores atuais da simulação.
    if (autoInclude && resetAutoStops) {
      state.route.waypoints = state.route.waypoints.filter((wp) => !wp.isAuto);
    }

    state.route.loading = true;
    openRoutePanel();

    const availableStations = state.filteredStations.length > 0 ? state.filteredStations : state.allStations;

    try {
      let orderedPoints = [state.route.origin, ...state.route.waypoints, state.route.destination];
      let result = await Routing.calculateRoute(orderedPoints);

      let corridorStations = Routing.findStationsInCorridor(
        availableStations,
        result.coordinates,
        state.route.corridorRadiusKm
      );

      let autoAddedCount = 0;
      let plan = null;
      if (autoInclude) {
        plan = Routing.selectNecessaryStops({
          corridorStations,
          totalDistanceKm: result.distanceKm,
          batteryCapacityKwh: state.route.batteryCapacityKwh,
          consumptionKwhPer100: state.route.consumptionKwhPer100,
          initialSocPct: state.route.initialSocPct,
          safetyMarginPct: state.route.safetyMarginPct,
          rechargeTargetPct: 80
        });

        const existingIds = new Set(state.route.waypoints.map((w) => w.stationId).filter(Boolean));
        const toAdd = plan.stops.filter((s) => !existingIds.has(s.station.id));

        if (toAdd.length > 0) {
          toAdd.forEach((item) => {
            state.route.waypoints.push({
              label: item.station.nome,
              lat: item.station.lat,
              lng: item.station.lng,
              stationId: item.station.id,
              isAuto: true,
              kmFromOrigin: Math.round(item.distanceAlongRouteKm),
              arrivalSocPct: Math.max(0, Math.round(item.arrivalSocPct)),
              departSocPct: Math.round(item.departSocPct)
            });
          });
          autoAddedCount = toAdd.length;

          // Recalcula a rota passando apenas pelas paradas realmente necessárias
          orderedPoints = [state.route.origin, ...state.route.waypoints, state.route.destination];
          result = await Routing.calculateRoute(orderedPoints);
        }
      }

      state.route.result = result;
      state.route.corridorStations = corridorStations;
      const baseSimulation = Routing.simulateBattery({
        distanceKm: result.distanceKm,
        batteryCapacityKwh: state.route.batteryCapacityKwh,
        consumptionKwhPer100: state.route.consumptionKwhPer100,
        initialSocPct: state.route.initialSocPct,
        safetyMarginPct: state.route.safetyMarginPct
      });

      if (plan && plan.stops.length > 0) {
        const finalSoc = Math.max(0, Math.round(plan.finalArrivalSocPct));
        state.route.simulation = Object.assign({}, baseSimulation, {
          arrivalSocPct: plan.finalArrivalSocPct,
          level: plan.unreachableGap ? 'danger' : finalSoc < state.route.safetyMarginPct ? 'warn' : 'ok',
          message: plan.unreachableGap
            ? `Atenção: mesmo com ${plan.stops.length} parada(s) planejada(s), há um trecho sem eletroposto alcançável. Aumente o raio do corredor ou verifique a carga.`
            : `Com ${plan.stops.length} parada(s) necessária(s) (recarga até 80%), chegada estimada com ${finalSoc}% de bateria.`
        });
      } else {
        state.route.simulation = baseSimulation;
      }

      MapController.drawRoute(
        result.coordinates,
        state.route.origin,
        state.route.destination,
        state.route.waypoints,
        result.isFallback
      );
      refreshStationsOnMap();

      // Cache da rota ativa para uso offline (RNF-02)
      Storage.saveActiveRoute({
        origin: state.route.origin,
        destination: state.route.destination,
        waypoints: state.route.waypoints,
        result,
        simulation: state.route.simulation,
        corridorRadiusKm: state.route.corridorRadiusKm
      });

      if (result.isFallback) {
        UI.showToast('OSRM indisponível: exibindo estimativa aproximada.', 'warning');
      } else if (autoAddedCount > 0) {
        UI.showToast(
          `Rota traçada: ${result.distanceKm.toFixed(0)} km · ${autoAddedCount} parada(s) necessária(s) adicionada(s).`,
          'success'
        );
      } else if (autoInclude && state.route.waypoints.length === 0 && state.route.simulation.level === 'ok') {
        UI.showToast(
          `Rota traçada: ${result.distanceKm.toFixed(0)} km · Sem paradas necessárias!`,
          'success'
        );
      } else {
        UI.showToast(`Rota traçada: ${result.distanceKm.toFixed(0)} km`, 'success');
      }
    } catch (err) {
      UI.showToast(err.message || 'Erro ao calcular rota.', 'error');
    } finally {
      state.route.loading = false;
      openRoutePanel();
    }
  }

  function openRoutePanel() {
    UI.renderRouteDrawer(state.route, state.vehicle, {
      bindAutocomplete,
      onSelectOrigin(item) {
        state.route.origin = { label: item.label, lat: item.lat, lng: item.lng };
        MapController.flyTo(item.lat, item.lng, 11);
      },
      onSelectDestination(item) {
        state.route.destination = { label: item.label, lat: item.lat, lng: item.lng };
        MapController.flyTo(item.lat, item.lng, 11);
      },
      onUseGpsOrigin() {
        requestGps((lat, lng) => {
          state.route.origin = { label: `Minha localização (${lat.toFixed(3)}, ${lng.toFixed(3)})`, lat, lng };
          openRoutePanel();
          UI.showToast('Origem definida pelo GPS!', 'success');
        });
      },
      onPickOnMap(target) {
        startPickOnMap(target);
      },
      onMoveWaypoint(idx, delta) {
        const nextIdx = idx + delta;
        if (nextIdx < 0 || nextIdx >= state.route.waypoints.length) return;
        const arr = state.route.waypoints;
        const tmp = arr[idx];
        arr[idx] = arr[nextIdx];
        arr[nextIdx] = tmp;
        openRoutePanel();
        if (state.route.origin && state.route.destination) runRouteCalculation({ autoIncludeCorridor: false });
      },
      onRemoveWaypoint(idx) {
        state.route.waypoints.splice(idx, 1);
        openRoutePanel();
        if (state.route.origin && state.route.destination) runRouteCalculation({ autoIncludeCorridor: false });
      },
      onUpdateSimParams(params, shouldRecalc) {
        Object.assign(state.route, params);
        if (shouldRecalc && state.route.origin && state.route.destination && state.route.result) {
          runRouteCalculation({ autoIncludeCorridor: true, resetAutoStops: true });
        }
      },
      onCalculateRoute: runRouteCalculation,
      onClearRoute() {
        state.route.origin = null;
        state.route.destination = null;
        state.route.waypoints = [];
        state.route.result = null;
        state.route.simulation = null;
        state.route.corridorStations = [];
        MapController.clearRoute();
        Storage.clearActiveRoute();
        refreshStationsOnMap();
        openRoutePanel();
        UI.showToast('Rota limpa.');
      },
      onChangeCorridorRadius(radiusKm) {
        state.route.corridorRadiusKm = radiusKm;
        if (state.route.result) {
          state.route.corridorStations = Routing.findStationsInCorridor(
            state.filteredStations.length > 0 ? state.filteredStations : state.allStations,
            state.route.result.coordinates,
            radiusKm
          );
          refreshStationsOnMap();
          openRoutePanel();
        }
      },
      onAddCorridorStation(stationId) {
        const st = state.allStations.find((s) => s.id === stationId);
        if (!st) return;
        if (!state.route.waypoints.some((w) => w.stationId === st.id)) {
          state.route.waypoints.push({ label: st.nome, lat: st.lat, lng: st.lng, stationId: st.id });
          UI.showToast(`Parada adicionada: ${st.nome}`, 'success');
          runRouteCalculation({ autoIncludeCorridor: false });
        }
      }
    });
  }

  function requestGps(callback) {
    if (!navigator.geolocation) {
      UI.showToast('Geolocalização não suportada neste navegador.', 'error');
      return;
    }
    UI.showToast('Obtendo sua localização GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        MapController.showUserLocation(latitude, longitude);
        if (typeof callback === 'function') callback(latitude, longitude);
      },
      (err) => {
        const msg =
          err.code === 1
            ? 'Permissão de localização negada. Ative o GPS no navegador (HTTPS obrigatório).'
            : 'Não foi possível obter sua localização agora.';
        UI.showToast(msg, 'warning');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function setupLayerSwitcher() {
    const popover = document.getElementById('layer-popover');
    const renderOptions = () => {
      const current = MapController.getCurrentLayerId();
      popover.innerHTML = Object.entries(CONFIG.TILE_LAYERS)
        .map(
          ([id, cfg]) =>
            `<button type="button" class="layer-option ${id === current ? 'active' : ''}" data-layer-id="${id}">${cfg.name}</button>`
        )
        .join('');
      popover.querySelectorAll('[data-layer-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          MapController.setBaseLayer(btn.dataset.layerId);
          renderOptions();
          popover.classList.add('hidden');
        });
      });
    };
    renderOptions();

    document.getElementById('btn-layer-toggle').addEventListener('click', (ev) => {
      ev.stopPropagation();
      popover.classList.toggle('hidden');
    });

    document.addEventListener('click', (ev) => {
      if (!popover.contains(ev.target)) popover.classList.add('hidden');
    });
  }

  function bindGlobalEvents() {
    // Chips rápidos de filtro
    document.querySelectorAll('#quick-chips .chip[data-filter-type]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const type = chip.dataset.filterType;
        const val = chip.dataset.value;
        if (type === 'onlyAvailable') {
          state.filters.onlyAvailable = !state.filters.onlyAvailable;
        } else if (type === 'onlyFree') {
          state.filters.onlyFree = !state.filters.onlyFree;
          if (state.filters.onlyFree) state.filters.onlyPaid = false;
        } else if (type === 'connector') {
          const i = state.filters.connectors.indexOf(val);
          if (i >= 0) state.filters.connectors.splice(i, 1);
          else state.filters.connectors.push(val);
        } else if (type === 'powerTier') {
          state.filters.powerTier = state.filters.powerTier === val ? 'all' : val;
        } else if (type === 'access') {
          state.filters.access = state.filters.access === val ? 'all' : val;
        }
        Filters.saveFilters(state.filters);
        refreshStationsOnMap();
      });
    });

    document.getElementById('chip-clear-all').addEventListener('click', () => {
      state.filters = Object.assign({}, Filters.DEFAULT_FILTERS);
      Filters.saveFilters(state.filters);
      refreshStationsOnMap();
      UI.showToast('Filtros limpos.');
    });

    // Busca rápida superior
    const searchInput = document.getElementById('quick-search-input');
    const searchClear = document.getElementById('quick-search-clear');
    const searchResults = document.getElementById('quick-search-results');

    searchInput.addEventListener('input', () => {
      searchClear.classList.toggle('hidden', searchInput.value.length === 0);
    });
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      searchClear.classList.add('hidden');
      searchResults.classList.add('hidden');
    });
    bindAutocomplete(searchInput, searchResults, (item) => {
      MapController.flyTo(item.lat, item.lng, item.stationId ? 15 : 12);
      if (item.stationId) {
        const st = state.allStations.find((s) => s.id === item.stationId);
        if (st) openStationPanel(st);
      }
    });

    // Botões principais
    document.getElementById('btn-open-route').addEventListener('click', openRoutePanel);
    document.getElementById('btn-open-filters').addEventListener('click', () => {
      UI.renderFiltersDrawer(state.filters, {
        onApply(next) {
          state.filters = next;
          Filters.saveFilters(state.filters);
          refreshStationsOnMap();
          UI.showToast('Filtros aplicados!', 'success');
        },
        onReset() {
          state.filters = Object.assign({}, Filters.DEFAULT_FILTERS);
          Filters.saveFilters(state.filters);
          refreshStationsOnMap();
          UI.showToast('Filtros resetados.');
        },
        async onSyncOcm(apiKey) {
          UI.showToast('Consultando Open Charge Map...');
          await syncOcmArea({ apiKey, force: true, notify: true });
        }
      });
    });

    document.getElementById('btn-open-vehicle').addEventListener('click', () => {
      UI.renderVehicleModal(state.vehicle, VEHICLE_PRESETS, (profile, autoApply) => {
        state.vehicle = profile;
        Storage.saveVehicle(profile);
        syncVehicleToRoute();
        if (autoApply) {
          state.filters.connectors = [...profile.conectores_compativeis];
          Filters.saveFilters(state.filters);
          refreshStationsOnMap();
        }
        UI.showToast(`Veículo salvo: ${profile.marca_modelo}`, 'success');
      });
    });

    document.getElementById('btn-locate-me').addEventListener('click', () => requestGps());
    document.getElementById('btn-cancel-pick').addEventListener('click', cancelPickOnMap);
    document.getElementById('drawer-close').addEventListener('click', () => {
      UI.closeDrawer();
      state.selectedStationId = null;
      MapController.setSelectedStation(null, state.route.corridorStations.map((c) => c.station.id));
    });
    document.getElementById('modal-close').addEventListener('click', UI.closeModal);
    document.getElementById('modal-backdrop').addEventListener('click', (ev) => {
      if (ev.target.id === 'modal-backdrop') UI.closeModal();
    });

    // Status online/offline PWA
    const offlineBanner = document.getElementById('offline-banner');
    const syncOnlineStatus = () => offlineBanner.classList.toggle('hidden', navigator.onLine);
    window.addEventListener('online', syncOnlineStatus);
    window.addEventListener('offline', syncOnlineStatus);
    syncOnlineStatus();
  }

  function mergeExternalStations(imported) {
    const existingIds = new Set(state.allStations.map((s) => s.id));
    let added = 0;
    imported.forEach((st) => {
      if (!existingIds.has(st.id)) {
        state.allStations.push(st);
        existingIds.add(st.id);
        added++;
      }
    });
    return added;
  }

  async function syncOcmArea(options) {
    const opts = options || {};
    const apiKey = opts.apiKey || CONFIG.OCM_OPTIONAL_KEY;
    if (!CONFIG.SERVICES.OCM_API_URL || !navigator.onLine) return 0;
    if (state.ocmSync.inFlight && !opts.force) return 0;

    const center = opts.center || MapController.getCenter();
    const radiusKm = opts.radiusKm || MapController.getViewportRadiusKm();

    if (!opts.force && state.ocmSync.lastCenter) {
      const movedKm = Routing.haversineKm(
        state.ocmSync.lastCenter.lat,
        state.ocmSync.lastCenter.lng,
        center.lat,
        center.lng
      );
      if (movedKm < 20 && radiusKm <= state.ocmSync.lastRadiusKm * 1.25) {
        return 0;
      }
    }

    state.ocmSync.inFlight = true;
    try {
      const imported = await Stations.syncFromOpenChargeMap(center.lat, center.lng, radiusKm, apiKey);
      state.ocmSync.lastCenter = { lat: center.lat, lng: center.lng };
      state.ocmSync.lastRadiusKm = radiusKm;

      if (imported.length === 0) {
        if (opts.notify) UI.showToast('Nenhuma nova estação retornada nesta área.', 'warning');
        return 0;
      }

      const added = mergeExternalStations(imported);
      if (added > 0) {
        if (state.route.result) {
          state.route.corridorStations = Routing.findStationsInCorridor(
            Filters.applyFilters(state.allStations, state.filters),
            state.route.result.coordinates,
            state.route.corridorRadiusKm
          );
        }
        refreshStationsOnMap();
        UI.showToast(`${added} nova(s) estação(ões) do Open Charge Map adicionada(s).`, 'success');
      } else if (opts.notify) {
        UI.showToast('Área já sincronizada com o Open Charge Map.');
      }
      return added;
    } catch (_) {
      if (opts.notify) {
        UI.showToast('Falha ao conectar no Open Charge Map (verifique rede ou API Key).', 'warning');
      }
      return 0;
    } finally {
      state.ocmSync.inFlight = false;
    }
  }

  function scheduleAutoSyncOcm(viewInfo) {
    if (!CONFIG.SERVICES.OCM_API_URL || !navigator.onLine) return;
    clearTimeout(state.ocmSync.debounceTimer);
    state.ocmSync.debounceTimer = setTimeout(() => {
      syncOcmArea({
        center: viewInfo && viewInfo.center,
        radiusKm: viewInfo && viewInfo.radiusKm,
        force: false,
        notify: false
      });
    }, 1200);
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Silencioso no ambiente de desenvolvimento local
      });
    }
  }

  async function bootstrap() {
    syncVehicleToRoute();

    MapController.init('map', {
      onStationSelect: openStationPanel,
      onMoveEnd: scheduleAutoSyncOcm,
      onMapClick(latlng) {
        if (!state.pickingTarget) return;
        const point = {
          label: `Ponto no mapa (${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)})`,
          lat: latlng.lat,
          lng: latlng.lng
        };
        if (state.pickingTarget === 'origin') state.route.origin = point;
        else state.route.destination = point;
        cancelPickOnMap();
        openRoutePanel();
        UI.showToast('Ponto definido no mapa!', 'success');
      }
    });

    setupLayerSwitcher();
    bindGlobalEvents();

    state.allStations = await Stations.loadInitialStations();
    refreshStationsOnMap();

    // Restaura rota ativa em cache se existir (RNF-02)
    const cachedRoute = Storage.getActiveRoute();
    if (cachedRoute && cachedRoute.origin && cachedRoute.destination && cachedRoute.result) {
      state.route.origin = cachedRoute.origin;
      state.route.destination = cachedRoute.destination;
      state.route.waypoints = cachedRoute.waypoints || [];
      state.route.result = cachedRoute.result;
      state.route.simulation = cachedRoute.simulation;
      state.route.corridorRadiusKm = cachedRoute.corridorRadiusKm || CONFIG.DEFAULT_CORRIDOR_RADIUS_KM;
      state.route.corridorStations = Routing.findStationsInCorridor(
        state.filteredStations,
        cachedRoute.result.coordinates,
        state.route.corridorRadiusKm
      );
      MapController.drawRoute(
        cachedRoute.result.coordinates,
        cachedRoute.origin,
        cachedRoute.destination,
        cachedRoute.waypoints,
        cachedRoute.result.isFallback
      );
      refreshStationsOnMap();
    } else if (state.filteredStations.length > 0) {
      // Enquadra eixo principal Sudeste/Sul no carregamento inicial para visualização imediata
      MapController.flyTo(-23.45, -46.45, 7);
    }

    // Sincronização automática inicial com o Open Charge Map (RF-14)
    syncOcmArea({ force: true, notify: false });

    registerServiceWorker();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
