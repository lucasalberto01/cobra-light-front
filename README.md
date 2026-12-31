# Cobra Light · Frontend (`cobra-light-front`)

Dashboard do **Cobra Light**, o centro de monitoramento das ocorrências emergenciais de energia da Light no Rio de Janeiro. Este repositório é **somente frontend** e consome a API do repositório separado `cobra-light-back`.

- **Stack:** React 19, Vite 8, TypeScript, TanStack Query, ECharts, MapLibre GL JS 6, Lucide.
- **Mapa:** estilos vetoriais gratuitos e sem chave do [OpenFreeMap](https://openfreemap.org/) construídos com dados do **OpenStreetMap**; polígonos de bairros carregados do backend (`/api/geo/neighborhoods.geojson`).
- **Testes:** Vitest — 2 arquivos, 11 testes (formatação e montagem de URL da API).

---

## Sumário

- [Telas](#telas)
- [Rodando localmente](#rodando-localmente)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Testes](#testes)
- [Deploy no CobraPloy](#deploy-no-cobraploy)
- [Estrutura](#estrutura)
- [Scripts](#scripts)

---

## Telas

| Tela | Rota | O que entrega |
|---|---|---|
| **Visão geral** | `/` | 5 KPIs com variação e sparkline, mapa de impacto, ranking de bairros, evolução dos indicadores, composição das ocorrências por estágio e duração, maiores ocorrências e mudanças recentes |
| **Mapa operacional** | `/mapa` | Mapa por bairros ou municípios, camadas de impacto/ocorrências/CHI/equipes/duração, viagem no tempo por coleta, busca de regiões, basemap escuro ou claro, painel de detalhes com histórico e ocorrências da região |
| **Municípios** | `/municipios` | Ranking com clientes sem energia, variação, ocorrências, equipes, CHI, duração, % impactado e selo de impacto; busca, ordenação, filtro e CSV |
| **Bairros** | `/bairros` | Mesmo ranking no nível de bairro, com filtro por município |
| **Ocorrências** | `/ocorrencias` | Explorador com busca, filtros (município, bairro, situação, tipo, equipe, impacto mínimo), ordenação, paginação, resumo do recorte, CSV e drawer com histórico individual |
| **Histórico** | `/historico` | Séries temporais por período (1h → tudo), dois gráficos (clientes sem energia; ocorrências × equipes), estatísticas e tabela de coletas |
| **Comparador** | `/comparador` | Diff entre duas coletas: 5 indicadores do estado, regiões que melhoraram/pioraram e ocorrências novas, encerradas ou alteradas |
| **Linha do tempo** | `/timeline` | Feed cronológico agrupado por dia, abas por categoria (novas, encerradas, situação, clientes, equipes, regiões, estado), filtro de melhoras/pioras e paginação por cursor |
| **Fontes e coleta** | `/sistema` | Saúde do coletor, banco, cobertura geográfica, latência das fontes, bairros sem polígono, configurações e últimas execuções |

Recursos adicionais: atualização ao vivo por SSE, coleta manual (com cooldown), limites de impacto configuráveis, tema escuro responsivo, menu lateral no desktop e menu deslizante no mobile.

**Acesso público somente leitura:** o dashboard funciona aberto para qualquer visitante. Ações administrativas (botão “Coletar agora” no topo, coleta manual e salvar configurações em **Fontes e coleta**) só aparecem/habilitam depois de informar o `ADMIN_TOKEN` do backend no campo de desbloqueio da tela Sistema. O token fica apenas no `sessionStorage` desta aba, nunca é embutido no bundle e é enviado como `Authorization: Bearer` somente às rotas administrativas.

> O selo de impacto do Cobra Light é uma classificação própria baseada em clientes sem energia e não substitui o status oficial da distribuidora.

---

## Rodando localmente

Requisitos: Node.js ≥ 22 (recomendado 24) e npm. O backend precisa estar rodando em `http://localhost:8787` (veja o README do `cobra-light-back`).

```bash
cd C:\PROJECT\cobra-light-front
npm install
npm run dev
```

- Frontend: <http://localhost:5173>
- Com `VITE_API_URL` vazio, o Vite faz proxy de `/api` (incluindo o SSE) para `http://localhost:8787`.
- Para produção local, compile com a URL do backend e use `npm run preview`:

```powershell
# PowerShell
$env:VITE_API_URL='http://localhost:8787'; npm run build
npm run preview
```

```bash
# bash
VITE_API_URL=http://localhost:8787 npm run build
npm run preview
```

Também é possível rodar o frontend em desenvolvimento apontando direto para outra URL de backend (sem proxy), definindo `VITE_API_URL` antes de `npm run dev`.

---

## Variáveis de ambiente

As variáveis `VITE_*` são **incorporadas ao bundle em tempo de build**. Copie `.env.example` para `.env` local se quiser sobrescrever os padrões.

| Variável | Padrão | Descrição |
|---|---|---|
| `VITE_API_URL` | vazio | URL pública do backend (`cobra-light-back`), sem barra no final. Vazio = mesma origem (proxy do Vite em dev). Em produção no CobraPloy, defina com a URL do serviço backend |
| `VITE_DEV_API_TARGET` | `http://localhost:8787` | Apenas desenvolvimento: alvo do proxy `/api` quando `VITE_API_URL` está vazio |

Com `VITE_API_URL=https://cobra-light-back.exemplo.com`, todas as chamadas HTTP, o `EventSource` do SSE, o link de health check e o download do GeoJSON passam a usar essa origem. O backend precisa permitir a origem do frontend em `CORS_ORIGINS`.

---

## Testes

```bash
npm test             # Vitest: 2 arquivos, 11 testes
npm run test:watch
npm run typecheck
npm run verify       # typecheck + testes + build de produção
```

| Arquivo | O que cobre |
|---|---|
| `tests/format.test.ts` | Formatação pt-BR de inteiros, decimais, percentuais, valores com sinal/unidade, compactos, horas/durações, tom de variação, tempo relativo, contagem regressiva, dia no fuso de São Paulo e pluralização |
| `tests/api-url.test.ts` | Normalização da URL base, caminho relativo com base vazia (proxy), prefixo da URL pública do backend, query string (omissão de vazios/nulos, codificação, booleanos, caminhos absolutos) |

Não há Selenium, Playwright, Puppeteer ou automação de navegador nas dependências.

---

## Deploy no CobraPloy

O frontend é um serviço **Static Site** (buildpack web-servers), separado do backend.

1. Suba este repositório no GitHub como `cobra-light-front` (branch `main`).
2. No projeto **light** do CobraPloy, crie um serviço **Static Site** apontando para o repositório.
3. Configuração do serviço:
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
   - **Variável de ambiente (build-time):** `VITE_API_URL=https://URL-PÚBLICA-DO-BACKEND` (sem barra no final)
4. No backend (`cobra-light-back`), configure `CORS_ORIGINS=https://URL-PÚBLICA-DESTE-FRONTEND`.
5. O fallback de SPA (rotas como `/mapa` e `/ocorrencias`) é habilitado automaticamente pelo CobraPloy nesse tipo de serviço. O arquivo `public/_redirects` também cobre Netlify/Cloudflare Pages; em outros hosts estáticos, configure fallback para `index.html`.

Sempre que a URL do backend mudar, é necessário **reconstruir** o frontend (a URL é embutida no bundle). Alterar apenas a variável de ambiente sem redeploy não atualiza o bundle já gerado.

---

## Estrutura

```text
cobra-light-front/
├── src/
│   ├── main.tsx / App.tsx
│   ├── styles.css        # design system completo
│   ├── components/       # Layout, MapView, RegionTable, Chart, KpiCard, EventRow, OccurrenceDrawer, etc.
│   ├── pages/            # Overview, Map, Regions, Occurrences, History, Compare, Timeline, System
│   ├── lib/
│   │   ├── api.ts        # cliente HTTP (apiGet/apiSend) usando VITE_API_URL
│   │   ├── url.ts        # montagem/normalização de URL (testado)
│   │   ├── format.ts     # formatação pt-BR e datas (testado)
│   │   ├── hooks.ts
│   │   └── charts.ts     # constantes de gráfico
│   └── shared/           # cópia dos contratos/normalização do backend (impact, normalize, types)
├── tests/                # Vitest (format + api-url)
├── public/_redirects     # fallback de SPA para hosts estáticos
├── index.html
├── vite.config.ts        # alias @ e @shared, proxy /api e chunks manuais
├── vitest.config.ts
├── .env.example
└── package.json
```

### Observações técnicas

- **MapLibre GL 6 + Vite:** o worker é importado com `?worker&url` e registrado com `setWorkerUrl(maplibreWorkerUrl)`, garantindo que o worker seja emitido corretamente no build. Os estilos vetoriais (`dark` e `positron`) vêm do OpenFreeMap.
- **Geometria:** o mapa busca `/api/geo/neighborhoods.geojson` no backend (≈1,2 MB, cache de 1 hora). Não há cópia local do GeoJSON neste repositório.
- **Contratos compartilhados:** `src/shared/impact.ts`, `src/shared/normalize.ts` e `src/shared/types.ts` são cópias de `shared/` do backend. Ao alterar um contrato da API, atualize os dois repositórios.
- **SSE:** a atualização ao vivo usa `new EventSource(apiUrl('/api/stream'))`; quando um snapshot chega, as consultas ativas do TanStack Query são invalidadas.
- **Fallback de WebGL:** o mapa é envolvido por uma barreira de erro; se o WebGL não estiver disponível, os demais painéis continuam funcionando.

---

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento Vite em <http://localhost:5173> |
| `npm run build` | `tsc --noEmit` + build de produção em `dist/` |
| `npm run preview` | Serve o build de `dist/` localmente |
| `npm test` | Roda a suíte Vitest |
| `npm run test:watch` | Vitest em modo watch |
| `npm run typecheck` | Checagem de tipos com TypeScript |
| `npm run verify` | `typecheck` + `test` + `build` |

**Atribuições:** dados de ocorrências © Light Serviços de Eletricidade S.A. (públicos, REN 1137) · dados do mapa © colaboradores do OpenStreetMap · tiles/estilos OpenFreeMap / OpenMapTiles · MapLibre GL JS, ECharts, React, Vite e Lucide.
