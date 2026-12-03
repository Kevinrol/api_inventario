import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export type TipoAjusteStock = 'ENTRADA' | 'SALIDA' | 'FIJAR';

export class AjusteStockDto {
  @ApiProperty({ enum: ['ENTRADA', 'SALIDA', 'FIJAR'] })
  @IsIn(['ENTRADA', 'SALIDA', 'FIJAR'], {
    message: 'El tipo debe ser ENTRADA, SALIDA o FIJAR.',
  })
  tipo: TipoAjusteStock;

  @ApiProperty({ example: 5, minimum: 1 })
  @IsInt({ message: 'La cantidad debe ser un número entero.' })
  @Min(1, { message: 'La cantidad debe ser mayor a 0.' })
  cantidad: number;

  @ApiProperty({
    required: true,
    description: 'Motivo obligatorio del ajuste de stock (aplica a ENTRADA, SALIDA y FIJAR)',
    example: 'Sobrante detectado en conteo físico',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'El motivo debe ser texto.' })
  @IsNotEmpty({ message: 'El motivo es obligatorio para ajustar el stock.' })
  @MaxLength(255, { message: 'El motivo no puede exceder 255 caracteres.' })
  motivo: string;

  @ApiProperty({
    required: false,
    description: 'ID del usuario que realiza el ajuste de stock',
    example: 2,
  })
  @IsOptional()
  @IsInt({ message: 'El ID de usuario debe ser un número entero.' })
  id_usuario?: number;
}
