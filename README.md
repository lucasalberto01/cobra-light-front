# Monitor Light · by CobraPloy — Frontend (`cobra-light-front`)

Painel **Monitor Light**, um site independente da **CobraPloy** que mostra em tempo real as ocorrências de falta de energia na área da Light no Rio de Janeiro, usando dados públicos da distribuidora. Não é um site oficial da Light. Este repositório é **somente frontend** e consome a API do repositório separado `cobra-light-back`; o nome do repositório e do projeto no CobraPloy continua `cobra-light-front`.

- **Stack:** React 19, Vite 8, TypeScript, TanStack Query, ECharts, MapLibre GL JS 6, Lucide.
- **Mapa:** estilos vetoriais gratuitos e sem chave do [OpenFreeMap](https://openfreemap.org/) construídos com dados do **OpenStreetMap**; polígonos de bairros carregados do backend (`/api/geo/neighborhoods.geojson`).
- **Mobile + PWA:** layout Mobile First com barra inferior, cartões, filtros e detalhes do mapa em folhas deslizantes; instalável no Android/iPhone com cache dos arquivos estáticos e dos últimos dados da API para consulta offline.
- **Identidade visual:** tema claro inspirado no site da Light (branco, azul, verde-água e laranja), com marca própria e assinatura **by CobraPloy** sempre visível. Inclui **tema escuro** alternável pelo botão de sol/lua no topo.
- **SEO:** título e descrição voltados a “falta de energia na área da Light”, metadados por rota, Open Graph/Twitter, imagem de compartilhamento 1200×630, `robots.txt`, `sitemap.xml` e dados estruturados.
- **Testes:** Vitest — 8 arquivos, 43 testes (formatação, URL da API, geolocalização por polígonos, PWA, SEO, tema claro/escuro, filtro de período do histórico, ordenação de equipes e de ocorrências, e situação de ocorrências finalizadas).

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
| **Mapa operacional** | `/mapa` | Mapa por bairros ou municípios, camadas de impacto/ocorrências/CHI/equipes/duração, viagem no tempo por coleta, busca de regiões, mapa claro (OpenFreeMap/OpenStreetMap), painel de detalhes com histórico e ocorrências da região |
| **Municípios** | `/municipios` | Ranking com clientes sem energia, variação, ocorrências, equipes, CHI, duração, % impactado e selo de impacto; busca, ordenação, filtro e CSV |
| **Bairros** | `/bairros` | Mesmo ranking no nível de bairro, com filtro por município |
| **Ocorrências** | `/ocorrencias` | Explorador com busca, filtros (município, bairro, situação, tipo, equipe, impacto mínimo), ordenação por qualquer coluna — inclusive **situação** (na ordem do fluxo: preparação → deslocamento → execução → finalizadas) e **tipo** (A→Z) —, paginação, resumo do recorte, CSV e drawer com histórico individual |
| **Equipes** | `/equipes` | Carga das equipes de campo: gráfico de equipes ativas ao longo do tempo, lista ordenável por **ocorrências agora**, **clientes sem energia agora** ou **ocorrências no histórico** (nos dois sentidos), gráfico de ocorrências simultâneas da equipe, bairros por onde passou com datas e protocolos, ocorrências ativas e movimentações agrupadas por dia |
| **Histórico** | `/historico` | Página voltada a gráficos: clientes sem energia, ocorrências × equipes e índice CHI. Filtro por período (1h, 6h, 12h, 24h, 7d, 30d, tudo) e por **data/hora personalizada** (horário de Brasília, via `start`/`end` em `/api/series`), com o período efetivamente coberto pelos dados, resumo de mudanças entre coletas e atalho para **Fontes e coleta**, onde fica a lista de coletas registradas e execuções do coletor |
| **Linha do tempo** | `/timeline` | Feed cronológico agrupado por dia, abas por categoria (novas, encerradas, situação, clientes, equipes, regiões, estado), filtro de melhoras/pioras e paginação por cursor |
| **Fontes e coleta** | `/sistema` | Saúde do coletor, banco, cobertura geográfica, latência das fontes, bairros sem polígono, configurações e últimas execuções (com selo **Mudou / Igual à anterior / Linha de base** e tempo médio para mudar) |

Recursos adicionais: atualização ao vivo por SSE, coleta manual (com cooldown), limites de impacto configuráveis, tema claro responsivo inspirado no site da Light, menu lateral no desktop e barra de navegação inferior no mobile.

### Identidade, independência e SEO

O produto se apresenta como **Monitor Light**, com a assinatura **by CobraPloy** no menu lateral, no título do navegador e no rodapé da página inicial. A página inicial usa o título “Falta de energia na área da Light” e explica que é um painel independente, com dados públicos da distribuidora.

- Paleta e clima visual próximos ao site da Light: fundo branco/cinza-claro, faixa em degradê verde-água/azul, cartões claros e ações em laranja. O ícone é próprio (raio branco sobre degradê azul/verde-água), diferente da marca oficial.
- A página inicial reforça a independência: “o Monitor Light é feito pela CobraPloy e não é um site oficial da Light”. Os textos de sistema e histórico também creditam a CobraPloy e a fonte Light.
- `index.html` traz `<title>`, descrição, canônica, Open Graph/Twitter, `theme-color` claro, imagem de compartilhamento (`public/og-image.png`, 1200×630), dados estruturados (`WebSite` + `WebApplication`) e um fallback estático com `<h1>` para quem chega sem JavaScript.
- `src/lib/seo.ts` define título, descrição e URL canônica por rota e os atualiza no `<head>` a cada navegação; `public/robots.txt` e `public/sitemap.xml` listam as páginas públicas.
- O manifest PWA passa a se chamar **Monitor Light · by CobraPloy**, com `short_name` “Monitor Light” e cores claras (`theme_color` `#ffffff`, `background_color` `#f3f6f8`).

### Tema claro e escuro

O tema padrão é o claro; o botão de **sol/lua** no topo (rotulado **Tema escuro / Tema claro** no desktop e só com o ícone em telas menores) alterna entre os temas. O mesmo botão aparece com rótulo completo no rodapé do menu lateral, para ficar sempre à mão. A escolha fica salva em `localStorage` (`monitor-light.theme`). Sem escolha salva, o painel segue a preferência do sistema (`prefers-color-scheme`) e acompanha mudanças em tempo real.

- O tema é aplicado em `<html data-theme="light|dark">` por um script inline no `index.html` antes da primeira pintura (sem piscar o tema errado) e pelo `ThemeProvider` (`src/lib/theme.tsx`).
- O tema escuro sobrescreve os tokens de cor em `[data-theme="dark"]` e troca o mapa para o basemap escuro do OpenFreeMap, com polígonos e contornos adequados ao fundo escuro (`MapView` usa `useTheme`).
- O ícone do botão mostra a ação: lua quando está claro (mudar para escuro), sol quando está escuro (mudar para claro). A cor da barra do navegador (`theme-color`) acompanha o tema.
- O service worker procura atualizações ao voltar a conexão e ao reabrir a aba/app (`visibilitychange`), evitando ficar preso em uma versão antiga sem o botão de tema.

### Sua região pela localização

Na **Visão geral**, o cartão “Sua região” usa a localização do aparelho para mostrar o resumo do bairro onde a pessoa está: clientes sem energia, variação, ocorrências, equipes, CHI, duração, % impactado e status Light, com atalho para abrir o bairro no mapa.

- O ponto é cruzado **no próprio navegador** com o GeoJSON de bairros que o frontend já baixa para o mapa (`src/lib/geo.ts`); nenhuma coordenada é enviada ao backend.
- Se a permissão já tiver sido concedida, o resumo aparece automaticamente; na primeira visita há o botão **Usar minha localização**.
- Fora da área da Light, permissão negada ou falha de rede têm mensagens próprias e o dashboard continua funcionando normalmente.

### Equipes em campo

A tela **Equipes** (`/equipes`) lista todas as equipes encontradas nas coletas, com filtro **Ativas / Todas**, busca pelo código, seleção do time e **ordenação** por:

- **Ocorrências agora** (padrão), **Clientes sem energia agora** ou **Ocorrências no histórico**, com botão para inverter a ordem (**Maior primeiro / Menor primeiro**);
- equipes com ocorrência **em deslocamento ou execução** ficam sempre no topo, depois as demais ativas, em qualquer ordenação ou sentido; a métrica escolhida ordena dentro de cada grupo;
- o número usado na ordenação fica em destaque no cartão da equipe; empates seguem por mais ocorrências agora, mais histórico e código;
- nos bairros e na aba **Ocorrências**, a ordem é: em deslocamento/execução, em preparação, outras ativas e, por último, o histórico;
- a equipe selecionada continua aberta ao mudar a ordem; no ranking histórico dentro de **Ativas** aparece um aviso de que equipes sem ocorrências abertas só entram em **Todas**.

No topo da tela, o painel **Equipes ativas ao longo do tempo** mostra, para cada coleta do período (24h, 7 dias ou tudo), quantas equipes distintas tinham pelo menos uma ocorrência ativa — com mínimo, máximo, média e último valor. Ele segue o mesmo recorte de bairro/município da lista. Os dados vêm de `/api/teams/activity`; quando o histórico ainda é curto, um aviso explica por que períodos maiores mostram o mesmo intervalo de “Tudo”.

O detalhe da equipe fica em um só painel, com cabeçalho de números-chave e abas: **Visão geral** (ativas agora e ocorrências simultâneas), **Bairros**, **Ocorrências** e **Movimentos**. Ao escolher uma equipe, a API (`/api/teams/:team` e `/api/teams/:team/activity`) entrega:

- **Resumo:** ocorrências ativas, clientes sem energia agora, **duração média das ocorrências** (renomeada: o valor vem da Light e se refere à ocorrência inteira, não ao trabalho da equipe), total de ocorrências atendidas, bairros/municípios por onde passou, entradas e saídas.
- **Equipe ao longo do tempo:** gráfico com o número de ocorrências distintas em que a equipe aparecia em cada coleta (zero quando não aparecia em nenhuma), por 24h, 7 dias ou tudo, com máximo simultâneo, média e valor atual.
- **Ativas agora:** ocorrências da coleta atual com a equipe, com atalho para o drawer de detalhes.
- **Filtro por região:** a tela aceita `?municipality=&neighborhood=` (usado pelos links do painel de bairro/município no mapa) e mostra apenas as equipes com atuação atual no recorte, com um chip para limpar o filtro. Os indicadores de cada equipe continuam globais.
- **Lugares por onde passou:** mapa dos bairros visitados colorido pelo número de atuações da equipe no histórico, ao lado de uma lista ordenável (**Por ocorrências** ou **Mais recentes**) com **primeiro e último registro com data e hora**, ocorrências distintas, quantas seguem ativas e o botão **Ver protocolos**, que lista as ocorrências do bairro (com horário de entrada/saída) e abre o drawer individual.
- **Histórico de ocorrências atendidas:** cada ocorrência que a equipe atendeu, com clientes, duração, coletas acompanhadas, número de entradas, hora de entrada, hora de saída e equipe na última coleta. A fonte da Light só publica situações abertas (em preparação, em deslocamento e em execução): quando a ocorrência sai da lista ativa, ela aparece como **Finalizada** (também no drawer da ocorrência) e a última situação gravada fica como observação — assim uma ocorrência encerrada não fica exibida como "Em execução".
- **Entradas e saídas:** linha cronológica agrupada por dia (horário de Brasília) de quando a equipe entrou ou saiu de cada ocorrência. A saída é detectada quando a equipe não aparece na ocorrência na coleta seguinte — inclusive se voltar depois (saída intermediária) — ou quando a ocorrência sai da lista ativa. A duração usa o valor informado pela Light na última coleta em que a equipe estava na ocorrência.

Na **Visão geral**, o painel **Mudanças recentes** fica logo abaixo dos indicadores, antes do mapa e dos rankings, em duas colunas no desktop e uma no celular. Quando a fonte da Light fica um tempo sem publicar atualização, o coletor continua registrando coletas idênticas; os indicadores então comparam com a última coleta em que houve mudança real (`baselineForDelta`), mostrando o rótulo `vs. coleta #N` e um aviso no topo em vez de exibir tudo zerado.

### Mobile First e PWA

- **Barra inferior fixa:** Início, Mapa, Bairros, Histórico e Mais (abre o menu completo).
- **Barra de atualização sempre visível** no topo do conteúdo mobile, com última coleta, próxima coleta e aviso de offline.
- **Toque confortável:** botões e campos com pelo menos 40–44 px, entradas com 16 px (evita zoom automático no iOS), área segura de iPhone (`env(safe-area-inset-bottom)`).
- **Tabelas em cartões:** Municípios/Bairros, Ocorrências e as maiores ocorrências da Visão geral viram cartões compactos com os mesmos dados, ordenação e paginação. Tabelas administrativas da tela Sistema continuam com rolagem horizontal.
- **Filtros de Ocorrências** abrem em folha inferior no celular; **detalhes do bairro no mapa** também viram folha inferior, e o mapa tem botão de tela cheia. No painel da região, os números de **Ocorrências** e **Equipes** são links diretos para `/ocorrencias` e `/equipes` já filtrados pelo bairro/município.
- **PWA instalável:** manifest, ícones 192/512/maskable, `apple-touch-icon`, modo `standalone` e service worker (template em `pwa/` → gerado em `dist/sw.js`).
- **Funciona offline com os últimos dados:** arquivos do app ficam em cache; chamadas `GET /api/*` usam rede primeiro e cache como reserva (o SSE `/api/stream` nunca é cacheado). Um aviso claro indica “Sem conexão · exibindo os últimos dados salvos”. Ao voltar a conexão, os dados são atualizados automaticamente.
- **Atualização do app:** cada build gera um hash de cache; quando uma nova versão é publicada, o service worker é trocado e a aba aberta recarrega uma vez.
- No Android/Chrome aparece **Instalar aplicativo** no menu lateral; no iPhone o menu mostra o caminho **Compartilhar → Adicionar à Tela de Início**.
- O service worker só é registrado no build de produção (`npm run build`); em `npm run dev` não há cache.

**Acesso público somente leitura:** o dashboard funciona aberto para qualquer visitante. Ações administrativas (botão “Coletar agora” no topo, coleta manual e salvar configurações em **Fontes e coleta**) só aparecem/habilitam depois de informar o `ADMIN_TOKEN` do backend no campo de desbloqueio da tela Sistema. O token fica apenas no `sessionStorage` desta aba, nunca é embutido no bundle e é enviado como `Authorization: Bearer` somente às rotas administrativas.

> O selo de impacto do Monitor Light é uma classificação própria baseada em clientes sem energia e não substitui o status oficial da distribuidora.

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
npm test             # Vitest: 8 arquivos, 43 testes
npm run test:watch
npm run typecheck
npm run verify       # typecheck + testes + build de produção
```

| Arquivo | O que cobre |
|---|---|
| `tests/format.test.ts` | Formatação pt-BR de inteiros, decimais, percentuais, valores com sinal/unidade, compactos, horas/durações, tom de variação, tempo relativo, contagem regressiva, dia no fuso de São Paulo e pluralização |
| `tests/api-url.test.ts` | Normalização da URL base, caminho relativo com base vazia (proxy), prefixo da URL pública do backend, query string (omissão de vazios/nulos, codificação, booleanos, caminhos absolutos) |
| `tests/geo.test.ts` | Coordenadas válidas, ponto dentro/fora de polígonos com furos, borda, MultiPolygon e associação do bairro à linha de indicadores da coleta |
| `tests/pwa.test.ts` | Manifest instalável, dimensões reais dos PNGs, metadados no `index.html` e garantias do service worker (versionamento, atualização, fallback offline e exclusão do SSE) |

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
│   │   ├── geo.ts        # ponto em polígono / localização de bairro (testado)
│   │   ├── pwa.ts        # registro do service worker, online/offline e instalação
│   │   ├── hooks.ts
│   │   └── charts.ts     # constantes de gráfico
│   └── shared/           # cópia dos contratos/normalização do backend (impact, normalize, types)
├── tests/                # Vitest (format + api-url + geo + pwa)
├── public/
│   ├── _redirects        # fallback de SPA para hosts estáticos
│   ├── manifest.json     # manifest PWA (extensão .json garante Content-Type application/json)
│   └── icons/            # ícones do app (PNG 192/512/maskable, apple-touch e SVG)
├── pwa/sw.template.js    # template do service worker (placeholders preenchidos no build)
├── scripts/build.mjs     # build explícito com NODE_ENV=production + Vite em modo production
├── index.html
├── vite.config.ts        # alias @ e @shared, proxy /api, chunks manuais e geração de dist/sw.js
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
- **Service worker (`dist/sw.js`):** gerado no `closeBundle` do Vite com a lista exata dos arquivos versionados e um hash de cache (`cobra-light-<hash>`); o escopo da API é fixado a partir de `VITE_API_URL` no momento do build. Como o arquivo não existe no repositório, quem roda `npm run preview` ou publica o `dist/` deve usar sempre o resultado de `npm run build`. O registro do service worker usa a flag de build `__PWA_ENABLED__` (definida em `vite.config.ts`) em vez de `NODE_ENV`, então continua ativo mesmo quando o PaaS compila com `NODE_ENV=development`.
- **Geolocalização:** só funciona em contexto seguro (`https://` ou `localhost`); o navegador exige HTTPS em produção.

---

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento Vite em <http://localhost:5173> |
| `npm run build` | `tsc --noEmit` + build de produção em `dist/` via `scripts/build.mjs` (força `NODE_ENV=production`, gera o bundle otimizado e `dist/sw.js` mesmo em PaaS que define `NODE_ENV=development` no build) |
| `npm run preview` | Serve o build de `dist/` localmente |
| `npm test` | Roda a suíte Vitest |
| `npm run test:watch` | Vitest em modo watch |
| `npm run typecheck` | Checagem de tipos com TypeScript |
| `npm run verify` | `typecheck` + `test` + `build` |

**Atribuições:** dados de ocorrências © Light Serviços de Eletricidade S.A. (públicos, REN 1137) · dados do mapa © colaboradores do OpenStreetMap · tiles/estilos OpenFreeMap / OpenMapTiles · MapLibre GL JS, ECharts, React, Vite e Lucide.
