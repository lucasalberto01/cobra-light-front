import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { OverviewPage } from '@/pages/OverviewPage';
import { MapPage } from '@/pages/MapPage';
import { RegionsPage } from '@/pages/RegionsPage';
import { OccurrencesPage } from '@/pages/OccurrencesPage';
import { TeamsPage } from '@/pages/TeamsPage';
import { HistoryPage } from '@/pages/HistoryPage';
import { ComparePage } from '@/pages/ComparePage';
import { TimelinePage } from '@/pages/TimelinePage';
import { SystemPage } from '@/pages/SystemPage';

function ScrollReset() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <>
      <ScrollReset />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<OverviewPage />} />
          <Route path="mapa" element={<MapPage />} />
          <Route path="municipios" element={<RegionsPage level="municipality" />} />
          <Route path="bairros" element={<RegionsPage level="neighborhood" />} />
          <Route path="ocorrencias" element={<OccurrencesPage />} />
          <Route path="equipes" element={<TeamsPage />} />
          <Route path="historico" element={<HistoryPage />} />
          <Route path="comparador" element={<ComparePage />} />
          <Route path="timeline" element={<TimelinePage />} />
          <Route path="sistema" element={<SystemPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </>
  );
}
