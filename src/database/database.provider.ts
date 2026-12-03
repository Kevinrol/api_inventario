import { Logger, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Knex } from 'knex';
import {
  createKnexInstance,
  DatabaseRuntimeStatus,
  maskDatabaseUrl,
  parseBooleanEnv,
  resolveDbTarget,
} from './db-config';

export const KNEX_CONNECTION = 'KNEX_CONNECTION';
export const DB_RUNTIME_STATUS = 'DB_RUNTIME_STATUS';
const DATABASE_RUNTIME = 'DATABASE_RUNTIME';

interface DatabaseRuntime {
  knex: Knex;
  status: DatabaseRuntimeStatus;
}

const logger = new Logger('DatabaseProvider');

async function probeConnection(instance: Knex, timeoutMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      instance.raw('SELECT 1'),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Timeout de conexión (${timeoutMs} ms)`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const databaseRuntimeProvider: Provider = {
  provide: DATABASE_RUNTIME,
  inject: [ConfigService],
  useFactory: async (configService: ConfigService): Promise<DatabaseRuntime> => {
    const configuredTarget = resolveDbTarget(
      configService.get<string>('DB_TARGET'),
    );
    const autoFallback = parseBooleanEnv(
      configService.get<string>('DB_AUTO_FALLBACK'),
      true,
    );
    const rawTimeout = Number(
      configService.get<string>('DB_CONNECT_TIMEOUT_MS') || 3500,
    );
    const timeoutMs =
      Number.isFinite(rawTimeout) && rawTimeout >= 1000 ? rawTimeout : 3500;

    const legacyUrl = configService.get<string>('DATABASE_URL')?.trim();
    const supabaseUrl =
      configService.get<string>('DATABASE_URL_SUPABASE')?.trim() || legacyUrl;
    const localUrl =
      configService.get<string>('DATABASE_URL_LOCAL')?.trim() || legacyUrl;

    if (configuredTarget === 'local') {
      if (!localUrl) {
        throw new Error(
          'DB_TARGET=local pero no se definió DATABASE_URL_LOCAL ni DATABASE_URL.',
        );
      }
      const localKnex = createKnexInstance(localUrl, Math.max(timeoutMs, 5000));
      try {
        await probeConnection(localKnex, Math.max(timeoutMs, 5000));
      } catch (error) {
        await localKnex.destroy().catch(() => undefined);
        throw new Error(
          `No se pudo conectar a PostgreSQL LOCAL (${maskDatabaseUrl(localUrl)}): ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }

      const masked = maskDatabaseUrl(localUrl);
      logger.log(`Conectado a LOCAL (${masked})`);
      return {
        knex: localKnex,
        status: {
          configuredTarget,
          activeTarget: 'local',
          fallbackActive: false,
          connection: masked,
        },
      };
    }

    // Destino configurado: supabase
    if (!supabaseUrl) {
      throw new Error(
        'DB_TARGET=supabase pero no se definió DATABASE_URL_SUPABASE ni DATABASE_URL.',
      );
    }

    const supabaseKnex = createKnexInstance(supabaseUrl, timeoutMs);
    try {
      await probeConnection(supabaseKnex, timeoutMs);
      const masked = maskDatabaseUrl(supabaseUrl);
      logger.log(`Conectado a SUPABASE (${masked})`);
      return {
        knex: supabaseKnex,
        status: {
          configuredTarget,
          activeTarget: 'supabase',
          fallbackActive: false,
          connection: masked,
        },
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await supabaseKnex.destroy().catch(() => undefined);

      if (autoFallback && localUrl && localUrl !== supabaseUrl) {
        logger.warn(
          `================================================================`,
        );
        logger.warn(
          `FALLBACK AUTOMATICO ACTIVO: Supabase no respondio (${reason}).`,
        );
        logger.warn(
          `Cambiando a PostgreSQL LOCAL (${maskDatabaseUrl(localUrl)}).`,
        );
        logger.warn(
          `================================================================`,
        );

        const localKnex = createKnexInstance(localUrl, Math.max(timeoutMs, 5000));
        try {
          await probeConnection(localKnex, Math.max(timeoutMs, 5000));
          return {
            knex: localKnex,
            status: {
              configuredTarget,
              activeTarget: 'local',
              fallbackActive: true,
              connection: maskDatabaseUrl(localUrl),
              fallbackReason: reason,
            },
          };
        } catch (localError) {
          await localKnex.destroy().catch(() => undefined);
          const localReason =
            localError instanceof Error
              ? localError.message
              : String(localError);
          throw new Error(
            `Fallaron Supabase (${reason}) y el respaldo local (${localReason}).`,
          );
        }
      }

      throw new Error(
        `No se pudo conectar a SUPABASE (${maskDatabaseUrl(supabaseUrl)}): ${reason}. ` +
          `Ejecuta "npm run db:local" o "npm run start:dev:local" para operar con PostgreSQL local (mi_base).`,
      );
    }
  },
};

export const databaseProvider: Provider = {
  provide: KNEX_CONNECTION,
  inject: [DATABASE_RUNTIME],
  useFactory: (runtime: DatabaseRuntime): Knex => runtime.knex,
};

export const databaseStatusProvider: Provider = {
  provide: DB_RUNTIME_STATUS,
  inject: [DATABASE_RUNTIME],
  useFactory: (runtime: DatabaseRuntime): DatabaseRuntimeStatus =>
    runtime.status,
};
