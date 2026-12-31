import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock3, MapPin, Navigation, RotateCcw, ShieldCheck } from 'lucide-react';
import { apiGet, QUERY_KEYS } from '@/lib/api';
import { fmtDec, fmtHours, fmtInt, formatDateTime } from '@/lib/format';
import { locateRegion, type GeoCollectionLike } from '@/lib/geo';
import { prettyName } from '@shared/normalize';
import { DeltaChip, ImpactBadge } from './Badges';
import type { RegionsResponse } from '@shared/types';

type LocationStatus = 'idle' | 'locating' | 'located' | 'error';

interface Coords {
  lat: number;
  lon: number;
}

/**
 * Usa a localização do aparelho só quando autorizada e cruza o ponto com os
 * polígonos de bairros que o próprio frontend já baixa para o mapa.
 */
export function NearbyRegionCard() {
  const [status, setStatus] = useState<LocationStatus>('idle');
  const [coords, setCoords] = useState<Coords | null>(null);
  const [geoEnabled, setGeoEnabled] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const autoChecked = useRef(false);

  const locate = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('error');
      setGeoEnabled(true);
      setMessage('Este navegador não oferece localização. Use o mapa para escolher um bairro manualmente.');
      return;
    }
    setGeoEnabled(true);
    setStatus('locating');
    setMessage(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ lat: position.coords.latitude, lon: position.coords.longitude });
        setStatus('located');
      },
      (error) => {
        setStatus('error');
        setMessage(
          error.code === error.PERMISSION_DENIED
            ? 'Permissão de localização não concedida. Libere o acesso nas configurações do navegador e tente novamente.'
            : error.code === error.TIMEOUT
              ? 'A localização demorou para responder. Tente novamente.'
              : 'Não foi possível obter sua localização agora. Tente novamente.',
        );
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 300_000 },
    );
  }, []);

  // Se a permissão já foi concedida em outra visita, mostra o resumo sem pedir clique.
  useEffect(() => {
    if (autoChecked.current || typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    let cancelled = false;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((result) => {
        if (cancelled || autoChecked.current) return;
        autoChecked.current = true;
        if (result.state === 'granted') locate();
      })
      .catch(() => {
        autoChecked.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [locate]);

  const geoQuery = useQuery({
    queryKey: QUERY_KEYS.geojson,
    queryFn: () => apiGet<GeoCollectionLike>('/api/geo/neighborhoods.geojson'),
    enabled: geoEnabled,
    staleTime: Infinity,
  });
  const regionsQuery = useQuery({
    queryKey: QUERY_KEYS.regions('neighborhood'),
    queryFn: () => apiGet<RegionsResponse>('/api/regions', { level: 'neighborhood' }),
    enabled: geoEnabled,
    refetchInterval: geoEnabled ? 30_000 : false,
  });

  const located = useMemo(() => {
    if (!coords || !geoQuery.data) return null;
    return locateRegion(coords.lon, coords.lat, geoQuery.data, regionsQuery.data?.regions ?? []);
  }, [coords, geoQuery.data, regionsQuery.data]);

  const dataLoading = status === 'located' && (geoQuery.isLoading || regionsQuery.isLoading);
  const queryError = status === 'located' && (geoQuery.isError || regionsQuery.isError);

  if (status === 'idle') {
    return (
      <section className="nearby-card panel" aria-label="Resumo da sua região">
        <span className="nearby-prompt-icon" aria-hidden="true"><Navigation size={20} /></span>
        <div className="nearby-prompt-copy">
          <strong>Veja a situação da sua região</strong>
          <span>Use sua localização para ver clientes sem energia, ocorrências, equipes e impacto no seu bairro.</span>
        </div>
        <button type="button" className="btn btn-primary nearby-prompt-btn" onClick={locate}>
          <MapPin size={15} /> Usar minha localização
        </button>
        <span className="nearby-privacy"><ShieldCheck size={12} aria-hidden="true" /> A localização é processada só neste aparelho.</span>
      </section>
    );
  }

  if (status === 'locating' || dataLoading) {
    return (
      <section className="nearby-card panel is-loading" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <span>{status === 'locating' ? 'Localizando e consultando a sua região…' : 'Carregando os dados da sua região…'}</span>
      </section>
    );
  }

  if (status === 'error' || queryError) {
    return (
      <section className="nearby-card panel is-error" role="status">
        <span className="nearby-prompt-icon" aria-hidden="true"><MapPin size={19} /></span>
        <div className="nearby-prompt-copy">
          <strong>Não foi possível mostrar sua região</strong>
          <span>{status === 'error' ? message : 'Não conseguimos carregar o mapa ou os indicadores agora. Verifique sua conexão.'}</span>
        </div>
        <button
          type="button"
          className="btn btn-secondary nearby-prompt-btn"
          onClick={() => {
            if (geoQuery.isError) void geoQuery.refetch();
            if (regionsQuery.isError) void regionsQuery.refetch();
            if (status === 'error') locate();
          }}
        >
          <RotateCcw size={14} /> Tentar novamente
        </button>
      </section>
    );
  }

  if (!located) {
    return (
      <section className="nearby-card panel is-outside" role="status">
        <span className="nearby-prompt-icon" aria-hidden="true"><MapPin size={19} /></span>
        <div className="nearby-prompt-copy">
          <strong>Fora da área de cobertura</strong>
          <span>Sua localização não está dentro de nenhum bairro atendido pela Light nesta base. Você pode explorar a concessão pelo mapa.</span>
        </div>
        <button type="button" className="btn btn-ghost nearby-prompt-btn" onClick={locate}>
          <RotateCcw size={14} /> Atualizar localização
        </button>
        <Link to="/mapa" className="btn btn-secondary nearby-prompt-btn">Abrir o mapa <ArrowRight size={14} /></Link>
      </section>
    );
  }

  const { feature, region } = located;
  const name = region?.name ?? feature.properties.name;
  const municipality = region?.municipality ?? feature.properties.municipality;

  if (!region) {
    return (
      <section className="nearby-card panel is-outside" aria-label="Resumo da sua região">
        <span className="nearby-prompt-icon" aria-hidden="true"><MapPin size={19} /></span>
        <div className="nearby-prompt-copy">
          <strong>{prettyName(name)} · {prettyName(municipality)}</strong>
          <span>Encontramos seu bairro, mas ele não tem indicadores nesta coleta. Veja os detalhes no mapa.</span>
        </div>
        <Link to={`/mapa?level=neighborhood&region=${encodeURIComponent(feature.properties.key)}`} className="btn btn-secondary nearby-prompt-btn">
          Abrir no mapa <ArrowRight size={14} />
        </Link>
      </section>
    );
  }

  const snapshot = regionsQuery.data?.snapshot;
  const compare = regionsQuery.data?.compareSnapshot;
  return (
    <section className="nearby-card panel nearby-ready" aria-label={`Resumo da sua região: ${prettyName(name)}`}>
      <header className="nearby-head">
        <span className="nearby-prompt-icon" aria-hidden="true"><MapPin size={20} /></span>
        <div className="nearby-title">
          <span className="nearby-eyebrow">Sua região</span>
          <h2>{prettyName(name)}</h2>
          <span>{prettyName(municipality)}</span>
        </div>
        <div className="nearby-head-actions">
          <ImpactBadge impact={region.impact} />
          <button type="button" className="icon-btn" onClick={locate} aria-label="Atualizar minha localização" title="Atualizar minha localização">
            <RotateCcw size={15} />
          </button>
        </div>
      </header>

      <div className="nearby-primary">
        <div className="nearby-primary-value">
          <span>Clientes sem energia</span>
          <strong className="mono">{fmtInt(region.affected)}</strong>
        </div>
        <div className="nearby-primary-delta">
          {region.delta ? <DeltaChip value={region.delta.affected} higherIsBetter={false} size="lg" /> : <span className="muted">sem base anterior</span>}
          <span>{compare && region.delta ? `vs. coleta #${compare.id} · ${formatDateTime(compare.collectedAt)}` : 'Aguardando a próxima coleta'}</span>
        </div>
        <div className="nearby-stats">
          <span><small>Ocorrências</small><b className="mono">{fmtInt(region.occurrences)}</b></span>
          <span><small>Equipes</small><b className="mono">{fmtInt(region.teams)}</b></span>
          <span><small>CHI</small><b className="mono">{fmtDec(region.chi, region.chi >= 100 ? 0 : 1)}</b></span>
          <span><small>Duração</small><b className="mono">{fmtHours(region.durationHours)}</b></span>
          <span><small>% impactado</small><b className="mono">{fmtDec(region.pctImpacted, region.pctImpacted < 0.1 ? 3 : 2)}%</b></span>
          <span><small>Status Light</small><b>{region.status}</b></span>
        </div>
      </div>

      <footer className="nearby-foot">
        <span className="nearby-updated"><Clock3 size={12} aria-hidden="true" /> {snapshot ? `Coleta #${snapshot.id} · ${formatDateTime(snapshot.collectedAt)}` : 'Dados da coleta atual'}</span>
        <span className="nearby-privacy"><ShieldCheck size={12} aria-hidden="true" /> Localização processada só neste aparelho</span>
        <Link to={`/mapa?level=neighborhood&region=${encodeURIComponent(region.key)}`} className="btn btn-secondary btn-sm nearby-map-link">
          Abrir no mapa <ArrowRight size={14} />
        </Link>
      </footer>
    </section>
  );
}
