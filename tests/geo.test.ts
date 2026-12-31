import { describe, expect, it } from 'vitest';
import { isValidCoordinate, locateRegion, pointInGeometry, pointInPolygonRings, type GeoPolygonFeature } from '../src/lib/geo';
import type { RegionRow } from '../src/shared/types';

type Ring = Array<[number, number]>;
const outer: Ring = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
  [0, 0],
];
const hole: Ring = [
  [2, 2],
  [8, 2],
  [8, 8],
  [2, 8],
  [2, 2],
];
const feature: GeoPolygonFeature = {
  type: 'Feature',
  properties: { key: 'CIDADE|BAIRRO', mkey: 'CIDADE', name: 'Bairro', municipality: 'Cidade' },
  geometry: { type: 'Polygon', coordinates: [outer, hole] },
};
const collection = { type: 'FeatureCollection', features: [feature] };

function region(overrides: Record<string, unknown> = {}): RegionRow {
  return {
    level: 'neighborhood',
    key: 'CIDADE|BAIRRO',
    name: 'BAIRRO',
    municipality: 'CIDADE',
    municipalityKey: 'CIDADE',
    geoKey: 'CIDADE|BAIRRO',
    matched: true,
    occurrences: 1,
    affected: 10,
    clients: 100,
    pctWithPower: 90,
    pctImpacted: 10,
    chi: 5,
    durationHours: 2,
    teams: 1,
    status: 'Normal',
    impact: 'normal',
    delta: null,
    compare: null,
    ...overrides,
  } as unknown as RegionRow;
}

describe('localização do usuário sobre os polígonos de bairros', () => {
  it('valida coordenadas geográficas', () => {
    expect(isValidCoordinate(-22.9, -43.2)).toBe(true);
    expect(isValidCoordinate(91, 0)).toBe(false);
    expect(isValidCoordinate(0, 181)).toBe(false);
    expect(isValidCoordinate(Number.NaN, 0)).toBe(false);
  });

  it('encontra pontos dentro do polígono e ignora furos', () => {
    expect(pointInPolygonRings(1, 5, [outer, hole])).toBe(true);
    expect(pointInPolygonRings(5, 5, [outer, hole])).toBe(false);
    expect(pointInPolygonRings(10.5, 5, [outer])).toBe(false);
  });

  it('considera a borda como dentro', () => {
    expect(pointInPolygonRings(0, 5, [outer])).toBe(true);
    expect(pointInPolygonRings(10, 10, [outer])).toBe(true);
    expect(pointInPolygonRings(2, 5, [outer, hole])).toBe(true);
  });

  it('suporta MultiPolygon', () => {
    const multi: GeoPolygonFeature['geometry'] = {
      type: 'MultiPolygon',
      coordinates: [
        [outer, hole],
        [
          [
            [20, 20],
            [30, 20],
            [30, 30],
            [20, 30],
            [20, 20],
          ],
        ],
      ],
    };
    expect(pointInGeometry(25, 25, multi)).toBe(true);
    expect(pointInGeometry(5, 5, multi)).toBe(false);
  });

  it('associa o ponto ao bairro e à linha de indicadores da coleta', () => {
    const row = region();
    const found = locateRegion(1, 5, collection, [row]);
    expect(found?.feature).toBe(feature);
    expect(found?.region).toBe(row);
  });

  it('usa a chave do bairro quando o GeoJSON não tem geoKey equivalente', () => {
    const row = region({ geoKey: null });
    expect(locateRegion(1, 5, collection, [row])?.region).toBe(row);
  });

  it('retorna nulo para fora da área ou coordenadas inválidas', () => {
    expect(locateRegion(50, 50, collection, [region()])).toBeNull();
    expect(locateRegion(5, 95, collection, [region()])).toBeNull();
    expect(locateRegion(5, 5, null, [region()])).toBeNull();
  });
});
