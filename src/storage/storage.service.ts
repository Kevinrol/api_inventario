import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client as MinioClient } from 'minio';
import { Readable } from 'stream';

export type CarpetaComprobante = 'compras' | 'pedidos';

const CARPETAS_VALIDAS = new Set<string>(['compras', 'pedidos']);
const TIPOS_MIME_PERMITIDOS = new Set<string>([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const TAMANIO_MAXIMO_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ResultadoSubidaComprobante {
  url: string;
  provider: 'minio';
  key: string;
  bucket: string;
  contentType: string;
  size: number;
}

export interface ComprobanteStream {
  stream: Readable;
  contentType: string;
  size?: number;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: MinioClient | null;
  private readonly bucket: string;
  private bucketVerificado = false;

  constructor(private readonly configService: ConfigService) {
    const endPoint = this.configService.get<string>('MINIO_ENDPOINT')?.trim();
    const port = Number(this.configService.get<string>('MINIO_PORT') || 9000);
    const useSSL =
      (this.configService.get<string>('MINIO_USE_SSL') || 'false')
        .trim()
        .toLowerCase() === 'true';
    const accessKey =
      this.configService.get<string>('MINIO_ACCESS_KEY')?.trim() || '';
    const secretKey =
      this.configService.get<string>('MINIO_SECRET_KEY')?.trim() || '';
    this.bucket =
      this.configService.get<string>('MINIO_BUCKET')?.trim() || 'comprobantes';

    if (endPoint && accessKey && secretKey) {
      this.client = new MinioClient({
        endPoint,
        port: Number.isFinite(port) ? port : 9000,
        useSSL,
        accessKey,
        secretKey,
      });
    } else {
      this.client = null;
      this.logger.warn(
        'MinIO no esta configurado completamente (faltan MINIO_ENDPOINT/ACCESS_KEY/SECRET_KEY).',
      );
    }
  }

  private getClient(): MinioClient {
    if (!this.client) {
      throw new ServiceUnavailableException(
        'El almacenamiento de respaldo MinIO no está configurado en el servidor.',
      );
    }
    return this.client;
  }

  private validarCarpeta(carpeta: string): CarpetaComprobante {
    const normalizada = (carpeta || '').trim().toLowerCase();
    if (!CARPETAS_VALIDAS.has(normalizada)) {
      throw new BadRequestException(
        'Carpeta inválida. Solo se permiten "compras" o "pedidos".',
      );
    }
    return normalizada as CarpetaComprobante;
  }

  private validarNombreArchivo(archivo: string): string {
    const limpio = (archivo || '').trim();
    if (
      !limpio ||
      limpio.includes('..') ||
      limpio.includes('/') ||
      limpio.includes('\\')
    ) {
      throw new BadRequestException('Nombre de archivo inválido.');
    }
    return limpio;
  }

  private async ensureBucket(): Promise<void> {
    if (this.bucketVerificado) return;
    const client = this.getClient();
    try {
      const existe = await client.bucketExists(this.bucket);
      if (!existe) {
        await client.makeBucket(this.bucket);
        this.logger.log(`Bucket "${this.bucket}" creado automaticamente en MinIO.`);
      }
      this.bucketVerificado = true;
    } catch (error: any) {
      this.bucketVerificado = false;
      this.logger.error(
        `No se pudo verificar/crear el bucket "${this.bucket}" en MinIO: ${error?.message || error}`,
      );
      throw new ServiceUnavailableException(
        'MinIO local no está disponible. Inicia el contenedor con "npm run minio:up".',
      );
    }
  }

  async subirComprobante(
    file: Express.Multer.File | undefined,
    carpetaRaw: string,
  ): Promise<ResultadoSubidaComprobante> {
    const carpeta = this.validarCarpeta(carpetaRaw);

    if (!file) {
      throw new BadRequestException('Debe adjuntar un archivo en el campo "file".');
    }
    if (!TIPOS_MIME_PERMITIDOS.has(file.mimetype)) {
      throw new BadRequestException(
        'Formato no permitido. Solo se aceptan PDF, JPG, PNG o WebP.',
      );
    }
    if (file.size > TAMANIO_MAXIMO_BYTES) {
      throw new BadRequestException(
        'El archivo excede el tamaño máximo permitido de 5 MB.',
      );
    }

    await this.ensureBucket();
    const client = this.getClient();

    const extension =
      file.originalname.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ||
      'bin';
    const nombreBase = file.originalname
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30) || 'comprobante';
    const nombreArchivo = `${Date.now()}_${nombreBase}.${extension}`;
    const objectKey = `${carpeta}/${nombreArchivo}`;

    try {
      await client.putObject(this.bucket, objectKey, file.buffer, file.size, {
        'Content-Type': file.mimetype,
      });
    } catch (error: any) {
      this.bucketVerificado = false;
      this.logger.error(
        `Error al subir "${objectKey}" a MinIO: ${error?.message || error}`,
      );
      throw new ServiceUnavailableException(
        'No se pudo guardar el comprobante en MinIO local.',
      );
    }

    return {
      url: `/api/storage/comprobantes/${carpeta}/${nombreArchivo}`,
      provider: 'minio',
      key: objectKey,
      bucket: this.bucket,
      contentType: file.mimetype,
      size: file.size,
    };
  }

  async obtenerComprobante(
    carpetaRaw: string,
    archivoRaw: string,
  ): Promise<ComprobanteStream> {
    const carpeta = this.validarCarpeta(carpetaRaw);
    const archivo = this.validarNombreArchivo(archivoRaw);
    const objectKey = `${carpeta}/${archivo}`;
    const client = this.getClient();

    try {
      const stat = await client.statObject(this.bucket, objectKey);
      const stream = await client.getObject(this.bucket, objectKey);
      const contentType =
        stat.metaData?.['content-type'] ||
        stat.metaData?.['Content-Type'] ||
        'application/octet-stream';

      return {
        stream,
        contentType,
        size: stat.size,
      };
    } catch (error: any) {
      const code = error?.code || error?.name || '';
      if (code === 'NoSuchKey' || code === 'NotFound' || code === 'NoSuchBucket') {
        throw new NotFoundException('Comprobante no encontrado en MinIO.');
      }
      this.logger.error(
        `Error al leer "${objectKey}" desde MinIO: ${error?.message || error}`,
      );
      throw new ServiceUnavailableException(
        'MinIO local no está disponible para leer el comprobante.',
      );
    }
  }
}
