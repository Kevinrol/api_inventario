import { Controller, Get, Inject, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppService } from './app.service';
import { DB_RUNTIME_STATUS } from './database/database.provider';
import type { DatabaseRuntimeStatus } from './database/db-config';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    @Optional()
    @Inject(DB_RUNTIME_STATUS)
    private readonly dbStatus?: DatabaseRuntimeStatus,
    @Optional()
    private readonly configService?: ConfigService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  getHealth() {
    const minioEndpoint = this.configService?.get<string>('MINIO_ENDPOINT');
    const minioBucket =
      this.configService?.get<string>('MINIO_BUCKET') || 'comprobantes';

    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: this.dbStatus ?? {
        configuredTarget: 'unknown',
        activeTarget: 'unknown',
        fallbackActive: false,
        connection: '<no-inicializado>',
      },
      storage: {
        minioConfigured: Boolean(minioEndpoint),
        minioEndpoint: minioEndpoint || null,
        minioBucket,
      },
    };
  }
}
