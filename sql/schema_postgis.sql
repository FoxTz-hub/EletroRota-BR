-- EletroRota BR — Esquema PostgreSQL + PostGIS (Referência Fase 2 / Escala Comercial)
-- Alinhado à Seção 7 e RNF-03 da Especificação de Requisitos de Software (ERS).

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS charging_stations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  external_ocm_id TEXT UNIQUE,
  ocpi_location_id TEXT UNIQUE,
  nome TEXT NOT NULL,
  operadora TEXT NOT NULL,
  endereco TEXT NOT NULL,
  cidade_uf TEXT NOT NULL,
  coordenadas GEOGRAPHY(Point, 4326) NOT NULL,
  acesso TEXT NOT NULL DEFAULT 'Público 24h',
  gratuito BOOLEAN NOT NULL DEFAULT FALSE,
  horario_funcionamento TEXT,
  metodo_liberacao TEXT,
  comodidades JSONB NOT NULL DEFAULT '[]'::jsonb,
  tarifa_descricao TEXT,
  tarifa_kwh NUMERIC(8,2) DEFAULT 0,
  taxa_desbloqueio NUMERIC(8,2) DEFAULT 0,
  tarifa_ociosidade TEXT,
  ultimo_heartbeat TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_charging_stations_geo
  ON charging_stations USING GIST (coordenadas);

CREATE INDEX IF NOT EXISTS idx_charging_stations_operadora
  ON charging_stations (operadora);

CREATE TABLE IF NOT EXISTS connectors (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  station_id UUID NOT NULL REFERENCES charging_stations(id) ON DELETE CASCADE,
  ocpi_evse_uid TEXT,
  tipo_plug TEXT NOT NULL CHECK (tipo_plug IN ('CCS2', 'Tipo 2', 'CHAdeMO', 'GB/T')),
  corrente TEXT NOT NULL CHECK (corrente IN ('AC', 'DC')),
  potencia_kw NUMERIC(6,1) NOT NULL CHECK (potencia_kw > 0),
  potencia_compartilhada BOOLEAN NOT NULL DEFAULT FALSE,
  status_atual TEXT NOT NULL DEFAULT 'available'
    CHECK (status_atual IN ('available', 'occupied', 'fault', 'offline')),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_connectors_station_id
  ON connectors (station_id);

CREATE INDEX IF NOT EXISTS idx_connectors_filter
  ON connectors (tipo_plug, status_atual, potencia_kw);

CREATE TABLE IF NOT EXISTS user_checkins (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  station_id UUID NOT NULL REFERENCES charging_stations(id) ON DELETE CASCADE,
  tipo_evento TEXT NOT NULL CHECK (tipo_evento IN ('checkin', 'livre', 'falha')),
  comentario TEXT,
  url_foto TEXT,
  lat_origem DOUBLE PRECISION,
  lng_origem DOUBLE PRECISION,
  moderado BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_checkins_station_created
  ON user_checkins (station_id, criado_em DESC);

CREATE TABLE IF NOT EXISTS vehicle_profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID,
  marca_modelo TEXT NOT NULL,
  capacidade_bateria_kwh NUMERIC(5,1) NOT NULL,
  consumo_medio_kwh_100km NUMERIC(4,1) NOT NULL,
  potencia_max_dc_kw NUMERIC(5,1) NOT NULL,
  conectores_compativeis TEXT[] NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Exemplo de consulta espacial por Bounding Box (RNF-01 / RNF-03):
-- SELECT id, nome, operadora
-- FROM charging_stations
-- WHERE coordenadas && ST_MakeEnvelope(-46.8, -23.7, -46.4, -23.4, 4326)::geography;

-- Exemplo de consulta de raio em metros (RF-12 / RNF-03):
-- SELECT id, nome, ST_Distance(coordenadas, ST_SetSRID(ST_MakePoint(-46.6333, -23.5505), 4326)::geography) AS dist_m
-- FROM charging_stations
-- WHERE ST_DWithin(coordenadas, ST_SetSRID(ST_MakePoint(-46.6333, -23.5505), 4326)::geography, 5000)
-- ORDER BY dist_m ASC;
