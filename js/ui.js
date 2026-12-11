/**
 * EletroRota BR — Renderização de painéis laterais, modais e notificações
 * Cobre: RF-04, RF-05, RF-06, RF-07, RF-08, RF-09, RF-10, RF-11, RF-12, RF-14
 */
(function (global) {
  'use strict';

  const { CONFIG, Stations, Routing } = global.EletroRota;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(message, type) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type || ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function openDrawer(title, htmlContent) {
    const drawer = document.getElementById('side-drawer');
    document.getElementById('drawer-title').textContent = title;
    const body = document.getElementById('drawer-body');
    body.innerHTML = htmlContent;
    drawer.classList.remove('hidden');
    return body;
  }

  function closeDrawer() {
    document.getElementById('side-drawer').classList.add('hidden');
  }

  function openModal(title, htmlContent) {
    document.getElementById('modal-title').textContent = title;
    const body = document.getElementById('modal-body');
    body.innerHTML = htmlContent;
    document.getElementById('modal-backdrop').classList.remove('hidden');
    return body;
  }

  function closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
  }

  function renderStationDetails(station, checkins, handlers) {
    const status = Stations.getStationStatus(station);
    const statusMeta = Stations.STATUS_META[status];
    const hbMin = Stations.getHeartbeatMinutesAgo(station);
    const isStale = Stations.isHeartbeatStale(station);
    const hbText = Stations.formatHeartbeatText(hbMin);

    const connectorsHtml = (station.conectores || [])
      .map((c) => {
        const stLabel =
          c.status_atual === 'available'
            ? 'Livre'
            : c.status_atual === 'occupied'
              ? 'Em uso'
              : 'Em falha';
        const elapsed =
          c.status_atual === 'occupied' && c.tempo_uso_min
            ? `<small>${c.tempo_uso_min} min decorridos</small>`
            : c.status_atual === 'available'
              ? '<small>Pronto para uso</small>'
              : '<small>Indisponível</small>';
        const sharedHtml = c.potencia_compartilhada
          ? '<span class="shared-badge" title="Potência dividida se 2 veículos carregarem juntos">Potência compartilhada</span>'
          : '';
        return `
          <div class="connector-card">
            <div class="connector-info">
              <strong>${escapeHtml(c.tipo_plug)} · ${escapeHtml(c.corrente)}</strong>
              <span class="connector-meta">Potência nominal: ${c.potencia_kw} kW</span>
              ${sharedHtml}
            </div>
            <div class="connector-status ${c.status_atual}">
              ${stLabel}
              ${elapsed}
            </div>
          </div>
        `;
      })
      .join('');

    const amenitiesHtml =
      station.comodidades && station.comodidades.length > 0
        ? station.comodidades
            .map((a) => {
              const info = CONFIG.AMENITY_LABELS[a];
              return `<span class="amenity-chip">${escapeHtml(info ? info.label : a)}</span>`;
            })
            .join('')
        : '<span class="tag-pill">Não informado</span>';

    const tariffText = station.gratuito
      ? 'Gratuito'
      : `R$ ${Number(station.tarifa_kwh || 0).toFixed(2).replace('.', ',')}/kWh`;

    const unlockFeeText =
      station.taxa_desbloqueio && station.taxa_desbloqueio > 0
        ? `R$ ${Number(station.taxa_desbloqueio).toFixed(2).replace('.', ',')}`
        : 'Isenta';

    const feedHtml =
      checkins && checkins.length > 0
        ? checkins
            .map((ev) => {
              const badge =
                ev.tipo_evento === 'checkin'
                  ? 'Carregando aqui'
                  : ev.tipo_evento === 'livre'
                    ? 'Vaga liberada'
                    : 'Falha reportada';
              const dt = new Date(ev.criado_em).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
              });
              const safePhoto =
                typeof ev.url_foto === 'string' &&
                (ev.url_foto.startsWith('data:image/') || ev.url_foto.startsWith('https://'))
                  ? escapeHtml(ev.url_foto)
                  : '';
              const photoHtml = safePhoto ? `<img src="${safePhoto}" alt="Foto enviada pela comunidade" loading="lazy" />` : '';
              return `
                <div class="checkin-item">
                  <div class="checkin-item-header">
                    <span>${badge}</span>
                    <small style="color:var(--text-muted);font-weight:500;">${dt}</small>
                  </div>
                  ${ev.comentario ? `<div>${escapeHtml(ev.comentario)}</div>` : ''}
                  ${photoHtml}
                </div>
              `;
            })
            .join('')
        : '<small style="color:var(--text-muted);">Nenhum check-in recente. Seja o primeiro a atualizar o status!</small>';

    const html = `
      <div class="station-hero">
        <div class="station-title">${escapeHtml(station.nome)}</div>
        <div class="station-address">${escapeHtml(station.endereco)} — ${escapeHtml(station.cidade_uf)}</div>
        <div class="status-row">
          <span class="status-pill ${status}">
            <span class="dot dot-${status}"></span>
            ${statusMeta.label}
          </span>
          <span class="tag-pill">${escapeHtml(station.operadora)}</span>
          <span class="tag-pill ${station.gratuito ? 'free' : ''}">${station.gratuito ? 'Gratuito' : 'Pago'}</span>
          <span class="tag-pill">${escapeHtml(station.acesso)}</span>
        </div>
      </div>

      <div class="heartbeat-alert ${isStale ? 'stale' : 'ok'}">
        <span>${isStale ? '⚠️' : '●'}</span>
        <div>
          <strong>${hbText}</strong>
          ${isStale ? '<div>Confiabilidade reduzida: estação sem atualização há mais de 30 minutos.</div>' : '<div>Telemetria recebida recentemente.</div>'}
        </div>
      </div>

      <div class="action-row">
        <button type="button" class="btn btn-primary" id="btn-st-add-stop">+ Parada na rota</button>
        <button type="button" class="btn btn-info" id="btn-st-set-dest">Ir para aqui</button>
      </div>

      <div class="section-block">
        <div class="section-title">Conectores (${station.conectores.length})</div>
        ${connectorsHtml}
      </div>

      <div class="section-block">
        <div class="section-title">Tarifas, Operadora &amp; Acesso</div>
        <div class="info-grid">
          <div class="info-card">
            <small>Valor por kWh</small>
            <strong>${tariffText}</strong>
          </div>
          <div class="info-card">
            <small>Taxa de desbloqueio</small>
            <strong>${unlockFeeText}</strong>
          </div>
          <div class="info-card info-card-full">
            <small>Ociosidade</small>
            <strong>${escapeHtml(station.tarifa_ociosidade || 'Não informado')}</strong>
          </div>
          <div class="info-card info-card-full">
            <small>Liberação</small>
            <strong>${escapeHtml(station.metodo_liberacao || 'App da operadora')}</strong>
          </div>
          <div class="info-card info-card-full">
            <small>Horário de funcionamento</small>
            <strong>${escapeHtml(station.horario_funcionamento || 'Não informado')}</strong>
          </div>
        </div>
      </div>

      <div class="section-block">
        <div class="section-title">Comodidades no entorno</div>
        <div class="amenities-grid">${amenitiesHtml}</div>
      </div>

      <div class="section-block">
        <div class="section-title">Check-in colaborativo (RF-09)</div>
        <div class="action-row-3">
          <button type="button" class="btn btn-sm btn-primary" data-checkin="checkin">Carregando</button>
          <button type="button" class="btn btn-sm btn-warning" data-checkin="livre">Liberar vaga</button>
          <button type="button" class="btn btn-sm btn-danger" data-checkin="falha">Reportar falha</button>
        </div>
        <div class="checkin-feed" style="margin-top:6px;">
          ${feedHtml}
        </div>
      </div>
    `;

    const body = openDrawer('Detalhes da Estação', html);
    body.querySelector('#btn-st-add-stop').addEventListener('click', () => handlers.onAddWaypoint(station));
    body.querySelector('#btn-st-set-dest').addEventListener('click', () => handlers.onSetDestination(station));
    body.querySelectorAll('[data-checkin]').forEach((btn) => {
      btn.addEventListener('click', () => handlers.onOpenCheckin(station, btn.dataset.checkin));
    });
  }

  function renderCheckinModal(station, defaultType, onSubmit) {
    const html = `
      <p style="font-size:13px;color:var(--text-secondary);">
        Atualize a comunidade sobre <strong>${escapeHtml(station.nome)}</strong>.
      </p>
      <div class="form-group">
        <label for="checkin-type">Tipo de evento</label>
        <select id="checkin-type" class="form-control">
          <option value="checkin" ${defaultType === 'checkin' ? 'selected' : ''}>Carregando aqui agora</option>
          <option value="livre" ${defaultType === 'livre' ? 'selected' : ''}>Vaga liberada / livre</option>
          <option value="falha" ${defaultType === 'falha' ? 'selected' : ''}>Reportar falha física / offline</option>
        </select>
      </div>
      <div class="form-group">
        <label for="checkin-comment">Comentário (opcional)</label>
        <textarea id="checkin-comment" class="form-control" placeholder="Ex.: Conector CCS2 esquerdo funcionando a 118 kW."></textarea>
      </div>
      <div class="form-group">
        <label for="checkin-photo">Foto do local (opcional — salva localmente no MVP)</label>
        <input id="checkin-photo" type="file" accept="image/*" class="form-control" style="padding-top:8px;" />
      </div>
      <small style="color:var(--text-muted);font-size:11px;">
        Proteção anti-spam ativa: intervalo mínimo de ${CONFIG.CHECKIN_RATE_LIMIT_SECONDS}s entre envios.
      </small>
      <div class="action-row">
        <button type="button" class="btn" id="btn-checkin-cancel">Cancelar</button>
        <button type="button" class="btn btn-primary" id="btn-checkin-save">Publicar relato</button>
      </div>
    `;

    const body = openModal('Check-in Colaborativo', html);
    body.querySelector('#btn-checkin-cancel').addEventListener('click', closeModal);
    body.querySelector('#btn-checkin-save').addEventListener('click', () => {
      const tipo = body.querySelector('#checkin-type').value;
      const comentario = body.querySelector('#checkin-comment').value.trim();
      const fileInput = body.querySelector('#checkin-photo');
      const file = fileInput.files && fileInput.files[0];

      if (file) {
        const reader = new FileReader();
        reader.onload = () => {
          onSubmit({ tipo_evento: tipo, comentario, url_foto: reader.result });
        };
        reader.readAsDataURL(file);
      } else {
        onSubmit({ tipo_evento: tipo, comentario, url_foto: null });
      }
    });
  }

  function renderVehicleModal(currentVehicle, presets, onSave) {
    const v = currentVehicle || presets[1];
    const presetOptions = presets
      .map((p) => `<option value="${p.id}" ${v && v.id === p.id ? 'selected' : ''}>${escapeHtml(p.marca_modelo)} (${p.capacidade_bateria_kwh} kWh)</option>`)
      .join('');

    const connChecks = CONFIG.CONNECTOR_TYPES.map((ct) => {
      const checked = v && Array.isArray(v.conectores_compativeis) && v.conectores_compativeis.includes(ct);
      return `
        <label class="check-option">
          <input type="checkbox" name="veh-conn" value="${ct}" ${checked ? 'checked' : ''} />
          <span>${ct}</span>
        </label>
      `;
    }).join('');

    const html = `
      <div class="form-group">
        <label for="veh-preset">Selecionar modelo popular (Brasil)</label>
        <select id="veh-preset" class="form-control">
          <option value="">Personalizado</option>
          ${presetOptions}
        </select>
      </div>
      <div class="form-group">
        <label for="veh-name">Nome / Modelo</label>
        <input id="veh-name" class="form-control" value="${escapeHtml(v.marca_modelo)}" />
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label for="veh-battery">Bateria útil (kWh)</label>
          <input id="veh-battery" type="number" step="0.1" min="10" max="200" class="form-control" value="${v.capacidade_bateria_kwh}" />
        </div>
        <div class="form-group">
          <label for="veh-consumption">Consumo (kWh/100km)</label>
          <input id="veh-consumption" type="number" step="0.1" min="5" max="45" class="form-control" value="${v.consumo_medio_kwh_100km}" />
        </div>
      </div>
      <div class="form-group">
        <label for="veh-dc">Potência máxima DC (kW)</label>
        <input id="veh-dc" type="number" step="1" min="7" max="400" class="form-control" value="${v.potencia_max_dc_kw}" />
      </div>
      <div class="form-group">
        <label>Conectores compatíveis</label>
        <div class="checkbox-grid">${connChecks}</div>
      </div>
      <label class="check-option" style="background:var(--primary-soft);border-color:#a7f3d0;">
        <input type="checkbox" id="veh-auto-filter" checked />
        <span>Aplicar filtros de conectores automaticamente no mapa</span>
      </label>
      <div class="action-row">
        <button type="button" class="btn" id="btn-veh-cancel">Cancelar</button>
        <button type="button" class="btn btn-primary" id="btn-veh-save">Salvar veículo</button>
      </div>
    `;

    const body = openModal('Perfil do Veículo (RF-04)', html);
    const presetSel = body.querySelector('#veh-preset');
    presetSel.addEventListener('change', () => {
      const found = presets.find((p) => p.id === presetSel.value);
      if (!found) return;
      body.querySelector('#veh-name').value = found.marca_modelo;
      body.querySelector('#veh-battery').value = found.capacidade_bateria_kwh;
      body.querySelector('#veh-consumption').value = found.consumo_medio_kwh_100km;
      body.querySelector('#veh-dc').value = found.potencia_max_dc_kw;
      body.querySelectorAll('input[name="veh-conn"]').forEach((cb) => {
        cb.checked = found.conectores_compativeis.includes(cb.value);
      });
    });

    body.querySelector('#btn-veh-cancel').addEventListener('click', closeModal);
    body.querySelector('#btn-veh-save').addEventListener('click', () => {
      const selectedConns = Array.from(body.querySelectorAll('input[name="veh-conn"]:checked')).map((el) => el.value);
      const profile = {
        id: presetSel.value || 'custom',
        marca_modelo: body.querySelector('#veh-name').value.trim() || 'Meu Veículo EV',
        capacidade_bateria_kwh: Number(body.querySelector('#veh-battery').value) || 60,
        consumo_medio_kwh_100km: Number(body.querySelector('#veh-consumption').value) || 16,
        potencia_max_dc_kw: Number(body.querySelector('#veh-dc').value) || 80,
        conectores_compativeis: selectedConns.length > 0 ? selectedConns : ['CCS2']
      };
      const autoApply = body.querySelector('#veh-auto-filter').checked;
      onSave(profile, autoApply);
      closeModal();
    });
  }

  function renderFiltersDrawer(filters, handlers) {
    const connHtml = CONFIG.CONNECTOR_TYPES.map((ct) => {
      const checked = filters.connectors.includes(ct);
      return `
        <label class="check-option">
          <input type="checkbox" name="flt-conn" value="${ct}" ${checked ? 'checked' : ''} />
          <span>${ct}</span>
        </label>
      `;
    }).join('');

    const html = `
      <div class="form-group">
        <label>Tipos de conector</label>
        <div class="checkbox-grid">${connHtml}</div>
      </div>

      <div class="form-group">
        <label for="flt-power">Potência mínima</label>
        <select id="flt-power" class="form-control">
          <option value="all" ${filters.powerTier === 'all' ? 'selected' : ''}>Qualquer potência</option>
          <option value="slow" ${filters.powerTier === 'slow' ? 'selected' : ''}>Lenta (até 7,4 kW)</option>
          <option value="semi" ${filters.powerTier === 'semi' ? 'selected' : ''}>Semirrápida (11–22 kW)</option>
          <option value="fast" ${filters.powerTier === 'fast' ? 'selected' : ''}>Rápida (50–150+ kW)</option>
          <option value="ultra" ${filters.powerTier === 'ultra' ? 'selected' : ''}>Ultrarrápida (&gt;150 kW)</option>
        </select>
      </div>

      <div class="form-group">
        <label for="flt-access">Tipo de acesso</label>
        <select id="flt-access" class="form-control">
          <option value="all" ${filters.access === 'all' ? 'selected' : ''}>Todos</option>
          <option value="Público 24h" ${filters.access === 'Público 24h' ? 'selected' : ''}>Público 24h</option>
          <option value="Restrito" ${filters.access === 'Restrito' ? 'selected' : ''}>Restrito / Estabelecimento</option>
        </select>
      </div>

      <div class="form-group">
        <label>Disponibilidade e tarifa</label>
        <div class="checkbox-grid" style="grid-template-columns:1fr;">
          <label class="check-option">
            <input type="checkbox" id="flt-available" ${filters.onlyAvailable ? 'checked' : ''} />
            <span>Apenas com conector disponível agora</span>
          </label>
          <label class="check-option">
            <input type="checkbox" id="flt-free" ${filters.onlyFree ? 'checked' : ''} />
            <span>Somente gratuitos</span>
          </label>
          <label class="check-option">
            <input type="checkbox" id="flt-paid" ${filters.onlyPaid ? 'checked' : ''} />
            <span>Somente pagos</span>
          </label>
        </div>
      </div>

      <div class="action-row">
        <button type="button" class="btn" id="btn-flt-reset">Limpar tudo</button>
        <button type="button" class="btn btn-primary" id="btn-flt-apply">Aplicar filtros</button>
      </div>

      <div class="section-block" style="border-top:1px solid var(--border);padding-top:14px;">
        <div class="section-title">Dados Externos — Open Charge Map (RF-14)</div>
        <p style="font-size:12px;color:var(--text-secondary);">
          ${CONFIG.OCM_OPTIONAL_KEY ? 'API Key já configurada em <code>js/config.js</code>. ' : ''}Importe estações públicas próximas ao centro atual do mapa via API do Open Charge Map.
        </p>
        <input id="ocm-key-input" class="form-control" placeholder="${CONFIG.OCM_OPTIONAL_KEY ? 'Usando chave configurada (ou informe outra)' : 'API Key OCM (opcional)'}" />
        <button type="button" class="btn btn-info" id="btn-sync-ocm">Sincronizar área visível</button>
      </div>
    `;

    const body = openDrawer('Filtros & Dados', html);
    body.querySelector('#btn-flt-reset').addEventListener('click', () => {
      handlers.onReset();
      closeDrawer();
    });
    body.querySelector('#btn-flt-apply').addEventListener('click', () => {
      const next = {
        connectors: Array.from(body.querySelectorAll('input[name="flt-conn"]:checked')).map((el) => el.value),
        powerTier: body.querySelector('#flt-power').value,
        access: body.querySelector('#flt-access').value,
        onlyAvailable: body.querySelector('#flt-available').checked,
        onlyFree: body.querySelector('#flt-free').checked,
        onlyPaid: body.querySelector('#flt-paid').checked
      };
      handlers.onApply(next);
      closeDrawer();
    });
    body.querySelector('#btn-sync-ocm').addEventListener('click', () => {
      const key = body.querySelector('#ocm-key-input').value.trim();
      handlers.onSyncOcm(key);
    });
  }

  function renderRouteDrawer(routeState, vehicle, handlers) {
    const waypointsHtml =
      routeState.waypoints.length > 0
        ? routeState.waypoints
            .map(
              (wp, idx) => {
                const detail =
                  typeof wp.arrivalSocPct === 'number'
                    ? `<small style="display:block;font-weight:500;color:#0369a1;margin-top:2px;">km ${wp.kmFromOrigin || '?'} · Chega com ${wp.arrivalSocPct}% → recarrega até ${wp.departSocPct || 80}%</small>`
                    : '';
                return `
                  <div class="waypoint-item">
                    <div>
                      <span>${idx + 1}. ${escapeHtml(wp.label)}</span>
                      ${detail}
                    </div>
                    <div class="waypoint-actions">
                      ${idx > 0 ? `<button type="button" data-wp-up="${idx}" title="Subir">↑</button>` : ''}
                      ${idx < routeState.waypoints.length - 1 ? `<button type="button" data-wp-down="${idx}" title="Descer">↓</button>` : ''}
                      <button type="button" data-wp-remove="${idx}" title="Remover">×</button>
                    </div>
                  </div>
                `;
              }
            )
            .join('')
        : '<small style="color:var(--text-muted);">Nenhuma parada adicionada. Você pode incluir eletropostos pelo mapa ou pela lista abaixo.</small>';

    let summaryHtml = '';
    if (routeState.result && routeState.simulation) {
      const sim = routeState.simulation;
      const pctBar = Math.max(0, Math.min(100, Math.round(sim.arrivalSocPct)));
      summaryHtml = `
        <div class="route-summary-card">
          ${routeState.result.isFallback ? `<div class="battery-alert warn">${escapeHtml(routeState.result.notice)}</div>` : ''}
          <div class="route-stats">
            <div class="route-stat">
              <strong>${routeState.result.distanceKm.toFixed(0)} km</strong>
              <small>Distância</small>
            </div>
            <div class="route-stat">
              <strong>${Routing.formatDuration(routeState.result.durationMin)}</strong>
              <small>Tempo est.</small>
            </div>
            <div class="route-stat">
              <strong>${sim.energyNeededKwh.toFixed(1)} kWh</strong>
              <small>Consumo est.</small>
            </div>
          </div>
          <div class="battery-bar-wrap">
            <div class="battery-bar-label">
              <span>Chegada estimada</span>
              <span>${Math.round(sim.arrivalSocPct)}%</span>
            </div>
            <div class="battery-bar-track">
              <div class="battery-bar-fill ${sim.level}" style="width:${pctBar}%"></div>
            </div>
          </div>
          <div class="battery-alert ${sim.level}">${escapeHtml(sim.message)}</div>
        </div>
      `;
    }

    const corridorHtml =
      routeState.result
        ? routeState.corridorStations.length > 0
          ? routeState.corridorStations
              .map((item) => {
                const st = item.station;
                const maxKw = Stations.getStationMaxPower(st);
                const status = Stations.getStationStatus(st);
                const alreadyAdded = routeState.waypoints.some((w) => w.stationId === st.id);
                return `
                  <div class="corridor-station-card">
                    <div>
                      <strong><span class="dot dot-${status}" style="margin-right:5px;"></span>${escapeHtml(st.nome)}</strong>
                      <small>${maxKw} kW · ${item.distanceFromRouteKm.toFixed(1)} km da rota · ${escapeHtml(st.operadora)}</small>
                    </div>
                    <button type="button" class="btn btn-sm ${alreadyAdded ? '' : 'btn-primary'}" data-corridor-add="${st.id}" ${alreadyAdded ? 'disabled' : ''}>
                      ${alreadyAdded ? 'Na rota' : '+ Parada'}
                    </button>
                  </div>
                `;
              })
              .join('')
          : `<small style="color:var(--text-muted);">Nenhum eletroposto compatível em um raio de ${routeState.corridorRadiusKm} km da rota. Tente aumentar o raio.</small>`
        : '';

    const html = `
      <div class="form-group">
        <label for="route-origin-input">Origem</label>
        <div class="input-with-actions">
          <input id="route-origin-input" class="form-control" placeholder="Digite cidade ou endereço..." value="${escapeHtml(routeState.origin ? routeState.origin.label : '')}" autocomplete="off" />
          <button type="button" class="mini-icon-btn" id="btn-origin-gps" title="Usar meu GPS">GPS</button>
          <button type="button" class="mini-icon-btn" id="btn-origin-pick" title="Clicar no mapa">📍</button>
        </div>
        <ul id="route-origin-results" class="autocomplete-list hidden"></ul>
      </div>

      <div class="form-group">
        <label for="route-dest-input">Destino</label>
        <div class="input-with-actions">
          <input id="route-dest-input" class="form-control" placeholder="Para onde você vai?" value="${escapeHtml(routeState.destination ? routeState.destination.label : '')}" autocomplete="off" />
          <button type="button" class="mini-icon-btn" id="btn-dest-pick" title="Clicar no mapa">📍</button>
        </div>
        <ul id="route-dest-results" class="autocomplete-list hidden"></ul>
      </div>

      <div class="section-block">
        <div class="section-title">Paradas intermediárias (${routeState.waypoints.length})</div>
        <div class="waypoints-list">${waypointsHtml}</div>
      </div>

      <div class="section-block">
        <div class="section-title">Simulação de bateria (${escapeHtml(vehicle.marca_modelo)})</div>
        <div class="form-grid-2">
          <div class="form-group">
            <label for="sim-soc">Carga inicial (%)</label>
            <input id="sim-soc" type="number" min="10" max="100" class="form-control" value="${routeState.initialSocPct}" />
          </div>
          <div class="form-group">
            <label for="sim-margin">Margem chegada (%)</label>
            <input id="sim-margin" type="number" min="5" max="40" class="form-control" value="${routeState.safetyMarginPct}" />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label for="sim-cap">Bateria (kWh)</label>
            <input id="sim-cap" type="number" step="0.1" min="10" max="200" class="form-control" value="${routeState.batteryCapacityKwh}" />
          </div>
          <div class="form-group">
            <label for="sim-cons">Consumo (kWh/100km)</label>
            <input id="sim-cons" type="number" step="0.1" min="5" max="45" class="form-control" value="${routeState.consumptionKwhPer100}" />
          </div>
        </div>
      </div>

      <div class="action-row">
        <button type="button" class="btn" id="btn-route-clear">Limpar rota</button>
        <button type="button" class="btn btn-primary" id="btn-route-calc">${routeState.loading ? 'Calculando...' : 'Traçar rota'}</button>
      </div>

      ${summaryHtml}

      ${
        routeState.result
          ? `
        <div class="section-block">
          <div class="section-title" style="display:flex;justify-content:space-between;align-items:center;">
            <span>Eletropostos no corredor (RF-12)</span>
            <select id="corridor-radius" class="form-control" style="width:auto;height:30px;padding:0 8px;font-size:12px;">
              <option value="2" ${routeState.corridorRadiusKm === 2 ? 'selected' : ''}>Raio 2 km</option>
              <option value="5" ${routeState.corridorRadiusKm === 5 ? 'selected' : ''}>Raio 5 km</option>
              <option value="10" ${routeState.corridorRadiusKm === 10 ? 'selected' : ''}>Raio 10 km</option>
              <option value="20" ${routeState.corridorRadiusKm === 20 ? 'selected' : ''}>Raio 20 km</option>
            </select>
          </div>
          <div class="corridor-list">${corridorHtml}</div>
        </div>
      `
          : ''
      }
    `;

    const body = openDrawer('Planejador de Viagens', html);

    // Wiring autocomplete Photon/Nominatim
    handlers.bindAutocomplete(
      body.querySelector('#route-origin-input'),
      body.querySelector('#route-origin-results'),
      (item) => handlers.onSelectOrigin(item)
    );
    handlers.bindAutocomplete(
      body.querySelector('#route-dest-input'),
      body.querySelector('#route-dest-results'),
      (item) => handlers.onSelectDestination(item)
    );

    body.querySelector('#btn-origin-gps').addEventListener('click', () => handlers.onUseGpsOrigin());
    body.querySelector('#btn-origin-pick').addEventListener('click', () => handlers.onPickOnMap('origin'));
    body.querySelector('#btn-dest-pick').addEventListener('click', () => handlers.onPickOnMap('destination'));

    body.querySelectorAll('[data-wp-up]').forEach((b) =>
      b.addEventListener('click', () => handlers.onMoveWaypoint(Number(b.dataset.wpUp), -1))
    );
    body.querySelectorAll('[data-wp-down]').forEach((b) =>
      b.addEventListener('click', () => handlers.onMoveWaypoint(Number(b.dataset.wpDown), 1))
    );
    body.querySelectorAll('[data-wp-remove]').forEach((b) =>
      b.addEventListener('click', () => handlers.onRemoveWaypoint(Number(b.dataset.wpRemove)))
    );

    const parseDecimal = (raw, fallback) => {
      const normalized = String(raw || '').trim().replace(',', '.');
      const num = parseFloat(normalized);
      return Number.isFinite(num) ? num : fallback;
    };

    const readSimParams = () => ({
      initialSocPct: Math.min(100, Math.max(1, parseDecimal(body.querySelector('#sim-soc').value, 100))),
      safetyMarginPct: Math.min(50, Math.max(5, parseDecimal(body.querySelector('#sim-margin').value, 15))),
      batteryCapacityKwh: Math.max(10, parseDecimal(body.querySelector('#sim-cap').value, vehicle.capacidade_bateria_kwh)),
      consumptionKwhPer100: Math.max(5, parseDecimal(body.querySelector('#sim-cons').value, vehicle.consumo_medio_kwh_100km))
    });

    ['#sim-soc', '#sim-margin', '#sim-cap', '#sim-cons'].forEach((sel) => {
      const input = body.querySelector(sel);
      if (!input) return;
      input.addEventListener('change', () => {
        handlers.onUpdateSimParams(readSimParams(), true);
      });
    });

    body.querySelector('#btn-route-clear').addEventListener('click', () => handlers.onClearRoute());
    body.querySelector('#btn-route-calc').addEventListener('click', () => {
      handlers.onUpdateSimParams(readSimParams(), false);
      handlers.onCalculateRoute({ autoIncludeCorridor: true, resetAutoStops: true });
    });

    const radiusSel = body.querySelector('#corridor-radius');
    if (radiusSel) {
      radiusSel.addEventListener('change', () => handlers.onChangeCorridorRadius(Number(radiusSel.value)));
    }

    body.querySelectorAll('[data-corridor-add]').forEach((b) => {
      b.addEventListener('click', () => handlers.onAddCorridorStation(b.dataset.corridorAdd));
    });
  }

  global.EletroRota.UI = {
    escapeHtml,
    showToast,
    openDrawer,
    closeDrawer,
    openModal,
    closeModal,
    renderStationDetails,
    renderCheckinModal,
    renderVehicleModal,
    renderFiltersDrawer,
    renderRouteDrawer
  };
})(window);
