// Build de produção explícito: alguns PaaS (CobraPloy/Paketo) deixam NODE_ENV=development
// durante o build, o que faria o Vite gerar bundle de desenvolvimento e desligar o PWA.
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const env = { ...process.env, NODE_ENV: 'production' };

function run(label, entry, args) {
  const result = spawnSync(process.execPath, [path.join(root, 'node_modules', entry), ...args], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('typecheck', 'typescript/bin/tsc', ['--noEmit']);
run('vite build', 'vite/bin/vite.js', ['build', '--mode', 'production']);
