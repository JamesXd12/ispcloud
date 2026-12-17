/**
 * Desarrollo local: Worker real con una D1 local (en `.wrangler/`) y el panel con Vite.
 * No usa la cuenta de Cloudflare ni toca los datos publicados.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const wrangler = ['node_modules/wrangler/bin/wrangler.js'];
const CONFIG = ['--config', 'apps/api/wrangler.jsonc'];
const API = 'http://127.0.0.1:8787';
/** Cuenta que solo existe en la base local. */
const LOCAL = { email: 'admin@local.test', password: 'isp-cloud-local', setupToken: 'configuracion-solo-para-desarrollo-local' };
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };

function wranglerSync(...args) {
  const result = spawnSync(process.execPath, [...wrangler, ...args, ...CONFIG], { cwd: root, env, encoding: 'utf8' });
  if (result.status !== 0) { console.error(result.stdout, result.stderr); process.exit(1); }
}

async function ensureFree(port) {
  await new Promise((resolve, reject) => {
    const probe = createServer().once('error', reject).once('listening', () => probe.close(resolve));
    probe.listen(port, '127.0.0.1');
  }).catch(() => { console.error(`El puerto ${port} está ocupado. Cierra el programa que lo usa (quizá otra copia de ISP Cloud) y vuelve a intentar.`); process.exit(1); });
}

/** La primera vez crea una empresa de prueba por el mismo camino que la instalación real. */
async function createLocalAccount() {
  const { setupRequired } = await (await fetch(`${API}/api/auth/setup`)).json();
  if (!setupRequired) return;
  const hash = createHash('sha256').update(LOCAL.setupToken).digest('hex');
  wranglerSync('d1', 'execute', 'ispcloud', '--local', '--command', `INSERT OR REPLACE INTO setup_tokens (id, token_hash, expires_at, created_at) VALUES ('local', '${hash}', 4000000000, 0)`);
  const response = await fetch(`${API}/api/auth/setup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: API }, body: JSON.stringify({ ...LOCAL, name: 'Administrador local', companyName: 'ISP de prueba' }),
  });
  if (!response.ok) throw new Error(`No se pudo crear la cuenta local: ${await response.text()}`);
}

await ensureFree(8787);
await ensureFree(5173);
mkdirSync(new URL('../apps/web/dist', import.meta.url), { recursive: true }); // Wrangler exige que exista la carpeta publicada.
console.log('Preparando la base local…');
wranglerSync('d1', 'migrations', 'apply', 'ispcloud', '--local');

const children = [spawn(process.execPath, [...wrangler, 'dev', ...CONFIG, '--local', '--ip', '127.0.0.1', '--port', '8787', '--show-interactive-dev-session=false'], { cwd: root, env, stdio: ['ignore', 'inherit', 'inherit'] })];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    // En Windows Wrangler deja procesos hijos: hay que cerrar el árbol completo.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f']); else child.kill();
  }
  process.exit(code);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
children[0].on('exit', code => stop(code ?? 1));

for (let attempt = 0; ; attempt += 1) {
  if (await fetch(`${API}/api/health`).then(response => response.ok, () => false)) break;
  if (attempt > 120) { console.error('La API local no respondió.'); stop(1); }
  await new Promise(resolve => setTimeout(resolve, 500));
}
try { await createLocalAccount(); } catch (error) { console.error(error); stop(1); }

children.push(spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'apps/web', '--config', 'apps/web/vite.config.ts', '--port', '5173', '--strictPort'], { cwd: root, env: process.env, stdio: ['ignore', 'inherit', 'inherit'] }));
children[1].on('exit', code => stop(code ?? 1));
console.log(`\nPanel: http://localhost:5173/admin\nCuenta local de prueba: ${LOCAL.email} / ${LOCAL.password}\n`);
