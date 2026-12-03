import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { Knex } from 'knex';
import {
  databaseProvider,
  databaseRuntimeProvider,
  databaseStatusProvider,
  DB_RUNTIME_STATUS,
  KNEX_CONNECTION,
} from './database.provider';

@Global()
@Module({
  providers: [databaseRuntimeProvider, databaseProvider, databaseStatusProvider],
  exports: [KNEX_CONNECTION, DB_RUNTIME_STATUS],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  async onApplicationShutdown() {
    if (this.knex) {
      await this.knex.destroy();
    }
  }
}
