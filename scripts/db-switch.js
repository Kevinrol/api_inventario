const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Client } = require('pg');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');

function loadEnv() {
  if (fs.existsSync(ENV_PATH) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(ENV_PATH);
  }
}

function maskUrl(raw) {
  if (!raw) return '<no-configurada>';
  try {
    const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
    const u = new URL(cleaned);
    const user = u.username || 'desconocido';
    const port = u.port || '5432';
    const db = u.pathname.replace(/^\//, '') || 'postgres';
    return `${user}@${u.hostname}:${port}/${db}`;
  } catch {
    return '<url-invalida>';
  }
}

function parseEnvFile(content) {
  const map = new Map();
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    map.set(key, val);
  }
  return map;
}

function upsertEnvVar(content, key, value) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const regex = new RegExp(`^(${key}\\s*=).*$`, 'm');
  if (regex.test(content)) {
    return content.replace(regex, `${key}=${value}`);
  }
  const suffix = content.endsWith('\n') || content.length === 0 ? '' : eol;
  return `${content}${suffix}${key}=${value}${eol}`;
}

async function checkPg(label, url, timeoutMs = 4000) {
  if (!url) {
    console.log(`  - ${label}: NO CONFIGURADA`);
    return false;
  }

  const start = Date.now();
  const client = new Client({
    connectionString: url.trim().replace(/^['"]|['"]$/g, ''),
    connectionTimeoutMillis: timeoutMs,
  });

  try {
    await Promise.race([
      (async () => {
        await client.connect();
        const res = await client.query(
          'SELECT current_database() AS db, current_user AS usr, version() AS ver',
        );
        const ms = Date.now() - start;
        const row = res.rows[0];
        const pgVer = (row.ver || '').split(' ').slice(0, 2).join(' ');
        console.log(
          `  - ${label}: OK (${ms} ms) | ${row.usr}@${row.db} | ${pgVer} | ${maskUrl(url)}`,
        );
      })(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout (${timeoutMs} ms)`)), timeoutMs),
      ),
    ]);
    return true;
  } catch (err) {
    const ms = Date.now() - start;
    console.log(
      `  - ${label}: ERROR (${ms} ms) | ${maskUrl(url)} -> ${err.message}`,
    );
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function checkMinio() {
  const endpoint = process.env.MINIO_ENDPOINT;
  const port = process.env.MINIO_PORT || '9000';
  const useSsl = (process.env.MINIO_USE_SSL || 'false').toLowerCase() === 'true';
  const bucket = process.env.MINIO_BUCKET || 'comprobantes';

  if (!endpoint) {
    console.log('  - MinIO Storage: NO CONFIGURADO');
    return;
  }

  const proto = useSsl ? 'https' : 'http';
  const healthUrl = `${proto}://${endpoint}:${port}/minio/health/live`;
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);

  try {
    const res = await fetch(healthUrl, { signal: controller.signal });
    const ms = Date.now() - start;
    if (res.ok) {
      console.log(
        `  - MinIO Storage: OK (${ms} ms) | ${proto}://${endpoint}:${port} (bucket: ${bucket})`,
      );
    } else {
      console.log(
        `  - MinIO Storage: HTTP ${res.status} (${ms} ms) | ${healthUrl}`,
      );
    }
  } catch (err) {
    const ms = Date.now() - start;
    console.log(
      `  - MinIO Storage: INACTIVO (${ms} ms) | ${proto}://${endpoint}:${port} -> ${err.message}`,
    );
  } finally {
    clearTimeout(timer);
  }
}

async function cmdStatus() {
  loadEnv();
  const target = (process.env.DB_TARGET || 'supabase').toLowerCase();
  const fallback = process.env.DB_AUTO_FALLBACK ?? 'true';
  console.log(`\n[DB Switch] Configuracion actual (.env):`);
  console.log(`  DB_TARGET        = ${target}`);
  console.log(`  DB_AUTO_FALLBACK = ${fallback}`);
  console.log(`  DATABASE_URL     = ${maskUrl(process.env.DATABASE_URL)}`);
  console.log(`\n[DB Switch] Probando conectividad...`);

  await checkPg('Supabase (app)', process.env.DATABASE_URL_SUPABASE);
  await checkPg('Local mi_base (app)', process.env.DATABASE_URL_LOCAL);
  await checkMinio();
  console.log('');
}

function cmdUse(target) {
  if (target !== 'local' && target !== 'supabase') {
    console.error('Uso: node scripts/db-switch.js use <local|supabase>');
    process.exit(1);
  }
  if (!fs.existsSync(ENV_PATH)) {
    console.error(`No se encontro ${ENV_PATH}`);
    process.exit(1);
  }

  let content = fs.readFileSync(ENV_PATH, 'utf8');
  const vars = parseEnvFile(content);
  const urlKey =
    target === 'local' ? 'DATABASE_URL_LOCAL' : 'DATABASE_URL_SUPABASE';
  const adminKey =
    target === 'local'
      ? 'DATABASE_URL_LOCAL_ADMIN'
      : 'DATABASE_URL_SUPABASE_ADMIN';

  const targetUrl = vars.get(urlKey);
  if (!targetUrl) {
    console.error(`Falta ${urlKey} en ${ENV_PATH}.`);
    process.exit(1);
  }

  content = upsertEnvVar(content, 'DB_TARGET', target);
  content = upsertEnvVar(content, 'DATABASE_URL', targetUrl);
  const adminUrl = vars.get(adminKey);
  if (adminUrl) {
    content = upsertEnvVar(content, 'DATABASE_URL_ADMIN', adminUrl);
  }

  fs.writeFileSync(ENV_PATH, content, 'utf8');
  console.log(`[DB Switch] Destino actualizado en .env -> DB_TARGET=${target}`);
  console.log(`[DB Switch] DATABASE_URL -> ${maskUrl(targetUrl)}`);
  console.log(
    `[DB Switch] Nota: si "npm run start:dev" ya esta corriendo, reinicialo para tomar el nuevo .env.`,
  );
}

function cmdRun(target) {
  if (target !== 'local' && target !== 'supabase') {
    console.error('Uso: node scripts/db-switch.js run <local|supabase>');
    process.exit(1);
  }

  console.log(
    `[DB Switch] Iniciando NestJS en modo watch con DB_TARGET=${target} (sin modificar .env)...`,
  );
  const child = spawn('npx', ['nest', 'start', '--watch'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      DB_TARGET: target,
    },
  });

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

async function main() {
  const [command, arg] = process.argv.slice(2);
  if (command === 'status') {
    await cmdStatus();
    return;
  }
  if (command === 'use') {
    cmdUse((arg || '').toLowerCase());
    return;
  }
  if (command === 'run') {
    cmdRun((arg || '').toLowerCase());
    return;
  }

  console.log(`Uso:
  node scripts/db-switch.js status
  node scripts/db-switch.js use <local|supabase>
  node scripts/db-switch.js run <local|supabase>`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
