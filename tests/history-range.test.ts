import { describe, expect, it } from 'vitest';
import { brtInputToIso, buildCustomWindow, isLongWindow, toBrtInputValue } from '../src/lib/historyRange';

describe('filtro de período do Histórico', () => {
  it('converte datas entre o input (horário de Brasília) e ISO UTC', () => {
    expect(toBrtInputValue('2026-12-31T17:30:00.000Z')).toBe('2026-12-31T14:30');
    expect(toBrtInputValue('2027-01-01T02:05:00.000Z')).toBe('2026-12-31T23:05');
    expect(toBrtInputValue(null)).toBe('');
    expect(brtInputToIso('2026-12-31T14:30')).toBe('2026-12-31T17:30:00.000Z');
    expect(brtInputToIso('2026-12-31T23:59')).toBe('2027-01-01T02:59:00.000Z');
    expect(brtInputToIso('31/12/2026 14:30')).toBeNull();
  });

  it('monta a janela personalizada e recusa períodos inválidos', () => {
    expect(buildCustomWindow('2026-12-31T14:30', '2026-12-31T15:00')).toEqual({
      window: { start: '2026-12-31T17:30:00.000Z', end: '2026-12-31T18:00:00.000Z' },
      error: null,
    });
    expect(buildCustomWindow('2026-12-31T15:00', '2026-12-31T15:00').window?.start).toBe('2026-12-31T18:00:00.000Z');
    expect(buildCustomWindow('', '2026-12-31T15:00').error).toContain('Informe');
    expect(buildCustomWindow('2026-12-31T16:00', '2026-12-31T15:00').error).toContain('anterior');
    expect(buildCustomWindow('ontem', '2026-12-31T15:00').error).toContain('Data inválida');
  });

  it('decide o formato do eixo pela duração real da janela', () => {
    expect(isLongWindow('2026-12-31T14:00:00.000Z', '2026-12-31T17:00:00.000Z')).toBe(false);
    expect(isLongWindow('2026-12-30T14:00:00.000Z', '2026-12-31T17:00:00.000Z')).toBe(true);
    expect(isLongWindow(null, '2026-12-31T17:00:00.000Z')).toBe(false);
  });
});
