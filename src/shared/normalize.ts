/**
 * Normalização de nomes compartilhada entre servidor, frontend e script de geometria.
 * A API da Light usa nomes como "CENTRO(RJ)", "BOTAFOGO." e "BRAZ DE PINA";
 * o GeoJSON usa "CENTRO", "BOTAFOGO" e "BRAS DE PINA". Sem isso, bairros inteiros
 * ficariam sem polígono no mapa.
 */

const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\bENG\b/g, 'ENGENHEIRO'],
  [/\bCDOR\b/g, 'COMENDADOR'],
  [/\bSTO\b/g, 'SANTO'],
  [/\bSTA\b/g, 'SANTA'],
  [/\bPQ\b/g, 'PARQUE'],
  [/\bPTE\b/g, 'PONTE'],
];

export function normalizeText(input: string | null | undefined): string {
  let value = String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[\u00a0\u2000-\u200b]/g, ' ')
    .replace(/[¿?]/g, '')
    .trim();
  for (const [pattern, replacement] of ABBREVIATIONS) value = value.replace(pattern, replacement);
  return value.replace(/\s+/g, ' ').trim();
}

export function normalizeMunicipality(input: string | null | undefined): string {
  return normalizeText(input)
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/[._\-/]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Base do bairro, no mesmo formato usado pela própria Light (sem o sufixo entre parênteses). */
export function baseNeighborhood(input: string | null | undefined): string {
  return normalizeText(input)
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/[._\-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Aliases conservadores: só apontam para um bairro existente no GeoJSON da Light.
 * Casos sem correspondência confiável permanecem sem polígono (e aparecem em Sistema).
 */
const NEIGHBORHOOD_ALIASES: Record<string, string> = {
  'RIO DE JANEIRO|BRAZ DE PINA': 'BRAS DE PINA',
  'RIO DE JANEIRO|FREGUESIA IG': 'FREGUESIA',
  'RIO DE JANEIRO|RECREIO BANDEIRANTES': 'RECREIO DOS BANDEIRANTES',
  'RIO DE JANEIRO|RICARDO ALBUQUERQUE': 'RICARDO DE ALBUQUERQUE',
  'NOVA IGUACU|DA LUZ': 'BAIRRO DA LUZ',
  'DUQUE DE CAXIAS|MANTIQUEIRA': 'MANTIQUIRA',
  'DUQUE DE CAXIAS|CHAC RIO PETROPOLIS': 'CHACARAS RIO PETROPOLIS',
  'DUQUE DE CAXIAS|VILA LEOPOLDINA IV': 'VILA LEOPOLDINA',
  'BELFORD ROXO|SAO FRANCISCO': 'SAO FRANCISCO DE ASSIS',
  'MESQUITA|PRESIDENTE JUSCELINO': 'PRES JUSCELINO',
  'VOLTA REDONDA|ACUDE I': 'ACUDE',
  'VOLTA REDONDA|ACUDE IV': 'ACUDE',
  'VOLTA REDONDA|JARDIM VILA RICA': 'JARDIM VILA RICA',
};

export function normalizeNeighborhood(
  municipality: string | null | undefined,
  neighborhood: string | null | undefined,
): string {
  const mun = normalizeMunicipality(municipality);
  const base = baseNeighborhood(neighborhood);
  return NEIGHBORHOOD_ALIASES[`${mun}|${base}`] ?? base;
}

/** Identidade da região na API (bairro original normalizado, sem aplicar alias). */
export function neighborhoodKey(municipality: string, neighborhood: string): string {
  return `${normalizeMunicipality(municipality)}|${baseNeighborhood(neighborhood)}`;
}

/** Chave da geometria no GeoJSON: município + bairro (com alias, quando houver). */
export function geoKey(geoMunicipality: string, geoNeighborhood: string): string {
  return `${normalizeMunicipality(geoMunicipality)}|${baseNeighborhood(geoNeighborhood)}`;
}

/** Converte uma região da API para a chave do polígono correspondente. */
export function resolveGeoKey(municipality: string, neighborhood: string): string {
  return `${normalizeMunicipality(municipality)}|${normalizeNeighborhood(municipality, neighborhood)}`;
}

const SITUATION_LABELS: Record<string, string> = {
  EM_PREPARACAO: 'Em preparação',
  EM_DESLOCAMENTO: 'Em deslocamento',
  EM_EXECUCAO: 'Em execução',
  CONCLUIDA: 'Concluída',
  ENCERRADA: 'Encerrada',
  NORMALIZADA: 'Normalizada',
};

export function situationLabel(value: string | null | undefined): string {
  const key = normalizeText(value).replace(/\s+/g, '_');
  return SITUATION_LABELS[key] ?? titleCase(String(value ?? '—').toLowerCase());
}

export function situationKey(value: string | null | undefined): string {
  return normalizeText(value).replace(/\s+/g, '_');
}

const TYPE_LABELS: Record<string, string> = {
  NAO_PROGRAMADA: 'Não programada',
  PROGRAMADA: 'Programada',
};

export function occurrenceTypeLabel(value: string | null | undefined): string {
  const key = normalizeText(value).replace(/\s+/g, '_');
  return TYPE_LABELS[key] ?? titleCase(String(value ?? '—').toLowerCase());
}

export function titleCase(value: string): string {
  const small = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o']);
  return value
    .toLowerCase()
    .replace(/_/g, ' ')
    .split(/(\s+|\(|\)|\/|-)/)
    .map((part, index) => {
      if (!part || /^[\s()/-]+$/.test(part)) return part;
      if (index > 0 && small.has(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join('');
}

/**
 * A API e o GeoJSON trazem nomes sem acento e com sufixos entre parênteses.
 * Este dicionário devolve a grafia correta apenas para palavras inequívocas.
 */
const WORD_ACCENTS: Record<string, string> = {
  SAO: 'São', JOAO: 'João', JOSE: 'José', TRES: 'Três', LUIS: 'Luís', SEBASTIAO: 'Sebastião',
  CONCEICAO: 'Conceição', PETROPOLIS: 'Petrópolis', NITEROI: 'Niterói', NILOPOLIS: 'Nilópolis',
  SEROPEDICA: 'Seropédica', PARAIBA: 'Paraíba', PIRAI: 'Piraí', ITAGUAI: 'Itaguaí', ITABORAI: 'Itaboraí',
  MARICA: 'Maricá', MACAE: 'Macaé', IGUACU: 'Iguaçu', MAGE: 'Magé', PARAISO: 'Paraíso', ROSARIO: 'Rosário',
  CALIFORNIA: 'Califórnia', AMERICA: 'América', FABRICA: 'Fábrica', UNIVERSITARIA: 'Universitária',
  OLIMPIA: 'Olímpia', CORUMBA: 'Corumbá', GAVEA: 'Gávea', CRISTOVAO: 'Cristóvão', PACIENCIA: 'Paciência',
  ESPERANCA: 'Esperança', ALIANCA: 'Aliança', CEU: 'Céu', CHACARAS: 'Chácaras', JURUJUBA: 'Jurujuba',
};

/**
 * "DUQUE DE CAXIAS" -> "Duque de Caxias"; "CENTRO(RJ)" -> "Centro (RJ)";
 * "SAO JOAO DE MERITI" -> "São João de Meriti".
 */
export function prettyName(value: string | null | undefined): string {
  const raw = String(value ?? '').trim().replace(/D¿/gi, "D'");
  if (!raw) return '—';
  const spaced = raw.replace(/\s*\(/g, ' (').replace(/\)\s*/g, ') ').replace(/\s+/g, ' ').trim();
  const parts = spaced.split(/(\s+|\(|\)|\/|-)/);
  let wordIndex = 0;
  const joined = parts
    .map((part) => {
      if (!part || /^[\s()/-]+$/.test(part)) return part;
      const upper = part.toUpperCase();
      wordIndex += 1;
      if (WORD_ACCENTS[upper]) return WORD_ACCENTS[upper];
      const low = part.toLowerCase();
      if (wordIndex > 1 && ['de', 'da', 'do', 'das', 'dos', 'e'].includes(low)) return low;
      return low.charAt(0).toUpperCase() + low.slice(1);
    })
    .join('');
  return joined
    .replace(/\(([^)]+)\)/g, (_match, inner: string) => `(${inner.trim().toUpperCase()})`)
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+/g, ' ')
    .trim();
}
