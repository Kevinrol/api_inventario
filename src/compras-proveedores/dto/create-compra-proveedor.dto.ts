import {
  IsNumber,
  IsOptional,
  IsDateString,
  IsArray,
  ValidateNested,
  Min,
  IsString,
  IsInt,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class CreateDetalleCompraProveedorDto {
  @ApiProperty({ description: 'ID del producto' })
  @IsNumber()
  id_producto: number;

  @ApiProperty({
    required: false,
    description:
      'ID de la línea de detalle del pedido (opcional; si la compra tiene id_pedido y se omite, se busca por id_producto)',
  })
  @IsOptional()
  @IsNumber()
  id_detalle_pedido?: number;

  @ApiProperty({ description: 'Cantidad recibida', example: 10 })
  @IsNumber()
  @Min(1, { message: 'La cantidad recibida debe ser de al menos 1 unidad.' })
  cantidad_recibida: number;

  @ApiProperty({ description: 'Precio costo unitario', example: 50.5 })
  @IsNumber(
    {},
    { message: 'El precio de costo unitario debe ser un número válido.' },
  )
  @Min(0, { message: 'El precio de costo unitario no puede ser negativo.' })
  precio_costo_unitario: number;

  @ApiProperty({
    required: false,
    description:
      'Unidad o presentación de compra (ej. Unidad, Docena, Caja, Paquete)',
    example: 'Caja',
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  unidad_compra?: string;

  @ApiProperty({
    required: false,
    description: 'Cantidad de unidades sueltas por presentación',
    example: 24,
  })
  @IsOptional()
  @IsInt({ message: 'El factor de conversión debe ser un número entero.' })
  @Min(1, { message: 'El factor de conversión debe ser al menos 1.' })
  factor_conversion?: number;
}

export class CreateCompraProveedorDto {
  @ApiProperty({ description: 'ID del proveedor' })
  @IsNumber()
  id_proveedor: number;

  @ApiProperty({ description: 'ID del usuario que registra la compra' })
  @IsNumber()
  id_usuario: number;

  @ApiProperty({
    required: false,
    description: 'ID del pedido (opcional si la compra viene de un pedido)',
  })
  @IsOptional()
  @IsNumber()
  id_pedido?: number;

  @ApiProperty({
    description: 'Fecha de recepción',
    example: '2026-09-27T10:00:00Z',
  })
  @IsDateString()
  fecha_recepcion: string;

  @ApiProperty({
    required: false,
    description: 'URL del comprobante o factura de compra (PDF o imagen)',
  })
  @IsOptional()
  @IsString()
  comprobante_url?: string;

  @ApiProperty({
    type: [CreateDetalleCompraProveedorDto],
    description: 'Detalle de los productos comprados',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateDetalleCompraProveedorDto)
  detalles: CreateDetalleCompraProveedorDto[];
}
