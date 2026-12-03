import knex, { Knex } from 'knex';

export type DbTarget = 'supabase' | 'local';

export interface DatabaseRuntimeStatus {
  configuredTarget: DbTarget;
  activeTarget: DbTarget;
  fallbackActive: boolean;
  connection: string;
  fallbackReason?: string;
}

export function resolveDbTarget(raw?: string): DbTarget {
  return raw?.trim().toLowerCase() === 'local' ? 'local' : 'supabase';
}

export function parseBooleanEnv(
  raw: string | undefined,
  defaultValue: boolean,
): boolean {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const normalized = raw.trim().toLowerCase();
  if (['true', '1', 'yes', 'si', 'sí'].includes(normalized)) return true;
  if (['false', '0', 'no'].includes(normalized)) return false;
  return defaultValue;
}

export function maskDatabaseUrl(url?: string): string {
  if (!url) return '<no-configurada>';
  try {
    const parsed = new URL(url.trim().replace(/^['"]|['"]$/g, ''));
    const user = parsed.username || 'desconocido';
    const port = parsed.port || '5432';
    const db = parsed.pathname.replace(/^\//, '') || 'postgres';
    return `${user}@${parsed.hostname}:${port}/${db}`;
  } catch {
    return '<url-invalida>';
  }
}

export function createKnexInstance(
  connectionString: string,
  connectionTimeoutMillis: number,
): Knex {
  return knex({
    client: 'pg',
    connection: {
      connectionString,
      connectionTimeoutMillis,
    },
    pool: {
      min: 0,
      max: 5,
      acquireTimeoutMillis: Math.max(connectionTimeoutMillis + 1500, 10000),
      idleTimeoutMillis: 30000,
    },
  });
}
