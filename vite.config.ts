import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Gera dist/sw.js depois do build com a lista exata dos arquivos versionados.
 * O service worker fica em cache próprio e é trocado sozinho quando o hash muda.
 */
function pwaServiceWorker(apiOrigin: string): Plugin {
  let outDir = '';
  return {
    name: 'cobra-light-pwa-sw',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string, base = '') => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const rel = `${base}${entry.name}`;
          if (entry.isDirectory()) walk(path.join(dir, entry.name), `${rel}/`);
          else if (entry.name !== 'sw.js' && entry.name !== '_redirects') files.push(rel);
        }
      };
      walk(outDir);
      files.sort();

      const hash = crypto.createHash('sha256');
      for (const file of files) {
        hash.update(file);
        hash.update(fs.readFileSync(path.join(outDir, file)));
      }
      const version = hash.digest('hex').slice(0, 12);
      const precache = ['/', ...files.map((file) => `/${file}`)];
      const template = fs.readFileSync(path.resolve(import.meta.dirname, 'pwa/sw.template.js'), 'utf8');
      const worker = template
        .replace('__PRECACHE__', JSON.stringify(precache))
        .replace('__CACHE_NAME__', JSON.stringify(`cobra-light-${version}`))
        .replace('__API_ORIGIN__', JSON.stringify(apiOrigin));
      fs.writeFileSync(path.join(outDir, 'sw.js'), worker);
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiUrl = (env.VITE_API_URL || process.env.VITE_API_URL || '').trim();
  let apiOrigin = '';
  if (apiUrl) {
    try {
      apiOrigin = new URL(apiUrl).origin;
    } catch {
      apiOrigin = '';
    }
  }

  return {
    define: {
      // Vale para o build mesmo que o PaaS imponha NODE_ENV=development; no dev server fica false.
      __PWA_ENABLED__: JSON.stringify(command === 'build'),
    },
    plugins: [react(), pwaServiceWorker(apiOrigin)],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
        '@shared': path.resolve(import.meta.dirname, 'src/shared'),
      },
    },
    server: {
      port: 5173,
      proxy: {
        // Em desenvolvimento, com VITE_API_URL vazio, o frontend chama /api e o Vite repassa para o backend local.
        '/api': {
          target: env.VITE_DEV_API_TARGET || process.env.VITE_DEV_API_TARGET || 'http://localhost:8787',
          changeOrigin: true,
        },
      },
    },
    build: {
      chunkSizeWarningLimit: 1800,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/maplibre-gl') || id.includes('node_modules/@maplibre')) return 'maplibre';
            if (id.includes('node_modules/echarts') || id.includes('node_modules/zrender')) return 'echarts';
            return undefined;
          },
        },
      },
    },
  };
});
