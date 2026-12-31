import { describe, expect, it } from 'vitest';
import {
  csvDownload,
  dayKey,
  fmtCompact,
  fmtDec,
  fmtDuration,
  fmtHours,
  fmtInt,
  fmtPct,
  fmtSigned,
  formatCountdown,
  formatDeltaValue,
  formatRelative,
  pluralize,
  toneForDelta,
} from '../src/lib/format';

describe('formatação de números e indicadores', () => {
  it('formata inteiros, decimais e percentuais no padrão pt-BR', () => {
    expect(fmtInt(1_234_567)).toBe('1.234.567');
    expect(fmtInt(0)).toBe('0');
    expect(fmtInt(null)).toBe('—');
    expect(fmtInt(undefined, 'n/d')).toBe('n/d');
    expect(fmtDec(12.345, 2)).toBe('12,35');
    expect(fmtDec(99.5, 1)).toBe('99,5');
    expect(fmtDec(null)).toBe('—');
    expect(fmtPct(99.5192, 2)).toBe('99,52%');
    expect(fmtPct(undefined)).toBe('—');
  });

  it('formata valores com sinal e unidade', () => {
    expect(fmtSigned(42)).toBe('+42');
    expect(fmtSigned(-42)).toBe('−42');
    expect(fmtSigned(0)).toBe('0');
    expect(formatDeltaValue(12.3, 'pp')).toBe('+12,30 pp');
    expect(formatDeltaValue(-0.02, 'pp')).toBe('−0,02 pp');
    expect(formatDeltaValue(-40, 'int')).toBe('−40');
    expect(formatDeltaValue(1500, 'int')).toBe('+1.500');
    expect(formatDeltaValue(-12.5, 'chi')).toBe('−12,5');
    expect(formatDeltaValue(1.5, 'hours')).toBe('+1,5 h');
  });

  it('classifica o tom de uma variação conforme a direção desejada', () => {
    // clientes sem energia: cair é bom
    expect(toneForDelta(-10, false)).toBe('positive');
    expect(toneForDelta(10, false)).toBe('negative');
    expect(toneForDelta(0, false)).toBe('neutral');
    // equipes / % com energia: subir é bom
    expect(toneForDelta(10, true)).toBe('positive');
    expect(toneForDelta(-10, true)).toBe('negative');
    expect(toneForDelta(0, true)).toBe('neutral');
  });

  it('compacta números grandes e formata horas e durações', () => {
    expect(fmtCompact(250)).toBe('250');
    expect(fmtCompact(1500)).toBe('1,5 mil');
    expect(fmtCompact(2_000_000)).toBe('2,0 mi');
    expect(fmtHours(76.04)).toBe('76,0 h');
    expect(fmtHours(120)).toBe('120 h');
    expect(fmtHours(0.5)).toBe('0,5 h');
    expect(fmtHours(null)).toBe('—');
    expect(fmtDuration(45)).toBe('45s');
    expect(fmtDuration(125)).toBe('2min 05s');
    expect(fmtDuration(3661)).toBe('1h 01min');
    expect(fmtDuration(null)).toBe('—');
    expect(pluralize(1, 'evento', 'eventos')).toBe('1 evento');
    expect(pluralize(2, 'evento', 'eventos')).toBe('2 eventos');
    expect(pluralize(1500, 'evento', 'eventos')).toBe('1.500 eventos');
  });
});

describe('datas, fuso e tempo relativo', () => {
  const base = Date.parse('2026-12-31T17:00:00.000Z');

  it('calcula tempo relativo e contagem regressiva', () => {
    expect(formatRelative('2026-12-31T17:00:00.000Z', base + 4_000)).toBe('agora');
    expect(formatRelative('2026-12-31T17:00:00.000Z', base + 30_000)).toBe('há 30s');
    expect(formatRelative('2026-12-31T17:00:00.000Z', base + 125_000)).toBe('há 2 min');
    expect(formatRelative('2026-12-31T17:00:00.000Z', base + 2 * 3600_000)).toBe('há 2 h');
    expect(formatRelative('2026-12-31T17:00:00.000Z', base + 2 * 86400_000)).toBe('há 2 d');
    expect(formatRelative(null)).toBe('—');

    expect(formatCountdown('2026-12-31T17:00:45.000Z', base)).toBe('45s');
    expect(formatCountdown('2026-12-31T17:02:05.000Z', base)).toBe('2min 05s');
    expect(formatCountdown('2026-12-31T16:59:00.000Z', base)).toBe('agora');
    expect(formatCountdown(null, base)).toBe('—');
  });

  it('usa o fuso de São Paulo para o dia e horários', () => {
    // 02:00 UTC do dia 31 ainda é 23:00 do dia 30 em São Paulo
    expect(dayKey('2026-12-31T02:00:00.000Z')).toBe('2026-12-30');
    expect(dayKey('2026-12-31T17:13:55.000Z')).toBe('2026-12-31');
  });

  it('não tenta baixar CSV em ambiente sem DOM', () => {
    // csvDownload só toca no DOM quando chamado; em ambiente Node não deve existir document.
    expect(typeof csvDownload).toBe('function');
    expect(typeof document).toBe('undefined');
  });
});
