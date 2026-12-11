/**
 * EletroRota BR — Perfis de veículos elétricos populares no Brasil (RF-04)
 */
(function (global) {
  'use strict';

  const VEHICLE_PRESETS = [
    {
      id: 'byd-dolphin',
      marca_modelo: 'BYD Dolphin GS',
      capacidade_bateria_kwh: 44.9,
      consumo_medio_kwh_100km: 14.5,
      potencia_max_dc_kw: 60,
      conectores_compativeis: ['CCS2', 'Tipo 2']
    },
    {
      id: 'byd-dolphin-plus',
      marca_modelo: 'BYD Dolphin Plus',
      capacidade_bateria_kwh: 60.5,
      consumo_medio_kwh_100km: 15.2,
      potencia_max_dc_kw: 80,
      conectores_compativeis: ['CCS2', 'Tipo 2']
    },
    {
      id: 'byd-seal',
      marca_modelo: 'BYD Seal AWD',
      capacidade_bateria_kwh: 82.5,
      consumo_medio_kwh_100km: 17.5,
      potencia_max_dc_kw: 150,
      conectores_compativeis: ['CCS2', 'Tipo 2']
    },
    {
      id: 'byd-yuan-plus',
      marca_modelo: 'BYD Yuan Plus EV',
      capacidade_bateria_kwh: 60.5,
      consumo_medio_kwh_100km: 16.0,
      potencia_max_dc_kw: 80,
      conectores_compativeis: ['CCS2', 'Tipo 2']
    },
    {
      id: 'volvo-ex30-er',
      marca_modelo: 'Volvo EX30 Extended Range',
      capacidade_bateria_kwh: 69.0,
      consumo_medio_kwh_100km: 16.5,
      potencia_max_dc_kw: 153,
      conectores_compativeis: ['CCS2', 'Tipo 2']
    },
    {
      id: 'volvo-xc40',
      marca_modelo: 'Volvo XC40 Recharge',
      capacidade_bateria_kwh: 78.0,
      consumo_medio_kwh_100km: 19.5,
      potencia_max_dc_kw: 150,
      conectores_compativeis: ['CCS2', 'Tipo 2']
    },
    {
      id: 'gwm-ora-03',
      marca_modelo: 'GWM Ora 03 GT',
      capacidade_bateria_kwh: 63.0,
      consumo_medio_kwh_100km: 16.2,
      potencia_max_dc_kw: 67,
      conectores_compativeis: ['CCS2', 'Tipo 2']
    },
    {
      id: 'kwid-etech',
      marca_modelo: 'Renault Kwid E-Tech',
      capacidade_bateria_kwh: 26.8,
      consumo_medio_kwh_100km: 12.8,
      potencia_max_dc_kw: 30,
      conectores_compativeis: ['CCS2', 'Tipo 2']
    },
    {
      id: 'nissan-leaf',
      marca_modelo: 'Nissan Leaf',
      capacidade_bateria_kwh: 40.0,
      consumo_medio_kwh_100km: 16.4,
      potencia_max_dc_kw: 50,
      conectores_compativeis: ['CHAdeMO', 'Tipo 2']
    },
    {
      id: 'porsche-taycan',
      marca_modelo: 'Porsche Taycan 4S',
      capacidade_bateria_kwh: 93.4,
      consumo_medio_kwh_100km: 21.5,
      potencia_max_dc_kw: 270,
      conectores_compativeis: ['CCS2', 'Tipo 2']
    },
    {
      id: 'gbt-importado',
      marca_modelo: 'Elétrico Padrão GB/T',
      capacidade_bateria_kwh: 64.0,
      consumo_medio_kwh_100km: 16.8,
      potencia_max_dc_kw: 120,
      conectores_compativeis: ['GB/T']
    }
  ];

  global.EletroRota = global.EletroRota || {};
  global.EletroRota.VEHICLE_PRESETS = VEHICLE_PRESETS;
})(window);
