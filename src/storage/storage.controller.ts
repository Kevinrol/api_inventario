import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { StorageService } from './storage.service';

@ApiTags('Storage (Respaldo MinIO)')
@Controller('storage')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Post('comprobantes')
  @ApiOperation({
    summary: 'Subir comprobante (PDF/imagen) al almacenamiento de respaldo MinIO',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'carpeta'],
      properties: {
        file: { type: 'string', format: 'binary' },
        carpeta: { type: 'string', enum: ['compras', 'pedidos'] },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async subirComprobante(
    @UploadedFile() file: Express.Multer.File,
    @Body('carpeta') carpeta: string,
  ) {
    return this.storageService.subirComprobante(file, carpeta);
  }

  @Get('comprobantes/:carpeta/:archivo')
  @ApiOperation({
    summary: 'Visualizar o descargar un comprobante almacenado en MinIO',
  })
  async obtenerComprobante(
    @Param('carpeta') carpeta: string,
    @Param('archivo') archivo: string,
    @Res() res: Response,
  ) {
    const { stream, contentType, size } =
      await this.storageService.obtenerComprobante(carpeta, archivo);

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${archivo}"`);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (size !== undefined) {
      res.setHeader('Content-Length', String(size));
    }

    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).json({ message: 'Error al transmitir el comprobante.' });
      }
    });

    stream.pipe(res);
  }
}
