# EletroRota BR — Plataforma Web de Eletropostos e Planejamento de Viagens EV

Aplicação web responsiva (com suporte a **Progressive Web App — PWA**) desenvolvida a partir da **Especificação de Requisitos de Software (ERS)** do projeto **EletroRota BR**.

Esta entrega implementa a **Fase 1 (MVP de Custo Zero)**, 100% estática, baseada em ecossistema open-source (Leaflet, OpenStreetMap/CartoDB, OSRM, Photon e Nominatim) e pronta para publicação gratuita no **GitHub Pages**.

## Funcionalidades Implementadas (Fase 1 — MVP)

- **RF-01 — Mapa Interativo e Pins Customizados**: marcadores por estação diferenciados por status (`Verde`: Disponível, `Amarelo`: Ocupado, `Vermelho`: Offline/Falha, `Cinza`: Sem sinal recente >30 min) exibindo a potência máxima (`kW`).
- **RF-02 — Agrupamento Dinâmico (Clusters)**: agrupamento automático em clusters numéricos com expansão suave conforme o zoom (`Leaflet.markercluster`).
- **RF-03 — Filtros Rápidos e Persistentes**: tipo de conector (`CCS2`, `Tipo 2`, `CHAdeMO`, `GB/T`), potência mínima, disponibilidade imediata, tipo de acesso (`Público 24h`, `Restrito`) e tarifa (`Gratuito`/`Pago`), salvos no `LocalStorage`.
- **RF-04 — Perfil do Veículo Salvo**: catálogo com modelos elétricos populares no Brasil (BYD Dolphin/Seal/Yuan Plus, Volvo EX30/XC40, GWM Ora 03, Renault Kwid E-Tech, Nissan Leaf, Porsche Taycan, GB/T) + perfil personalizado, aplicando filtros automaticamente.
- **RF-05 — Status Individual por Conector**: painel lateral com estado por bico (`Livre`, `Em uso` com tempo decorrido, `Em falha`), potência nominal e alerta de potência compartilhada.
- **RF-06 — Indicador de Atualização (Heartbeat)**: exibição relativa (`Atualizado há X min`) e alerta visual quando o sinal ultrapassa 30 minutos.
- **RF-07 — Tarifas, Operadora e Acesso**: R$/kWh, taxa de desbloqueio, tarifa de ociosidade, operadora e método de liberação (App / Tag RFID).
- **RF-08 — Comodidades e Horário Local**: horário de funcionamento e facilidades no entorno (banheiros, café/restaurante, Wi-Fi, cobertura, iluminação, segurança, conveniência, hotel).
- **RF-09 — Check-in e Reporte Colaborativo**: registro rápido (`Carregando aqui`, `Liberar vaga`, `Reportar falha`), comentário e foto com preview local + proteção anti-spam (*rate limiting* local).
- **RF-10 — Busca de Endereços e Waypoints**: autocomplete via Photon API (com fallback Nominatim), GPS do dispositivo, clique direto no mapa e paradas intermediárias reordenáveis.
- **RF-11 — Traçado Viário e Simulação de Bateria**: roteirização via OSRM público (com fallback estimado em caso de indisponibilidade), cálculo de distância, tempo, consumo em kWh, margem mínima de segurança (padrão 15%) e % estimada na chegada.
- **RF-12 — Busca no Corredor da Rota**: localização de eletropostos compatíveis em um raio configurável (2, 5, 10 ou 20 km) ao longo da polilinha da rota com adição em 1 clique.
- **RF-14 — Ingestão Opcional Open Charge Map (OCM)**: sincronização sob demanda de estações públicas na área visível do mapa.
- **RNF-02 — Responsivo & PWA**: layout adaptado para desktop, smartphones e centrais multimídia, com `manifest.json` e `sw.js` para cache offline.
- **RNF-04 — Independência de Fornecedor**: URLs de tiles, roteirização e geocodificação isoladas em `js/config.js`, com seletor de camada de mapa.

## Estrutura do Projeto

```text
├── index.html               # Ponto de entrada estático (raiz para GitHub Pages)
├── manifest.json            # Manifesto PWA
├── sw.js                    # Service Worker (cache offline)
├── icons/
│   └── icon.svg             # Ícone vetorial da aplicação
├── css/
│   └── styles.css           # Estilos responsivos (Desktop + Mobile/Bottom Sheet)
├── data/
│   ├── stations.json        # Base inicial curada de eletropostos no Brasil
│   └── vehicles.js          # Presets de veículos elétricos
├── js/
│   ├── config.js            # Configuração central de provedores (RNF-04)
│   ├── storage.js           # Persistência em LocalStorage
│   ├── stations.js          # Lógica de status, heartbeat e sync OCM
│   ├── filters.js           # Filtros rápidos e avançados
│   ├── map.js               # Controlador Leaflet, clusters e camadas
│   ├── routing.js           # OSRM, Photon/Nominatim, bateria e corredor
│   ├── ui.js                # Painéis laterais, modais e notificações
│   └── app.js               # Orquestração da aplicação
└── sql/
    └── schema_postgis.sql   # Esquema de referência PostgreSQL + PostGIS (Fase 2)
```

## Publicação no GitHub Pages (RIMP-01 a RIMP-04)

Repositório configurado: `https://github.com/FoxTz-hub/EletroRota-BR.git`

1. Envie todos os arquivos para a branch `main` (o `index.html` e o `.nojekyll` estão na raiz).
2. No GitHub, acesse **Settings > Pages**.
3. Em **Build and deployment > Source**, selecione **Deploy from a branch**, escolha a branch `main` e a pasta `/ (root)`, depois clique em **Save**.
4. Acesse a URL HTTPS gerada: `https://foxtz-hub.github.io/EletroRota-BR/`. O HTTPS habilita automaticamente a API de geolocalização (`navigator.geolocation`) e o Service Worker do PWA.

## Execução Local para Desenvolvimento

Como a aplicação usa `fetch('./data/stations.json')` e Service Worker, sirva a pasta por um servidor HTTP local (evitando abrir via `file://`):

```powershell
# Opção 1: Python
python -m http.server 8080

# Opção 2: Node.js
npx serve .
```

Depois acesse `http://localhost:8080`.

## Próximos Passos — Fase 2 (Escala Comercial)

- Banco **PostgreSQL + PostGIS** (Supabase/Neon) utilizando o esquema em `sql/schema_postgis.sql` com índices espaciais `GIST`.
- Cache volátil de status em **Redis Geo**.
- Backend **NestJS / FastAPI** para ingestão contínua e webhooks **OCPI** (`Locations` e `EVSE Status` — RF-15).
- Roteirização com **Valhalla Self-Hosted** considerando altimetria rodoviária e otimização de paradas até 80% DC (RF-13).
