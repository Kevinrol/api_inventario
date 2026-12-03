import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class AnularVentaDto {
  @ApiProperty({
    description: 'Motivo obligatorio por el cual se anula la venta',
    example: 'Error de cobro en mostrador',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'El motivo de anulación debe ser texto.' })
  @IsNotEmpty({ message: 'El motivo de anulación es obligatorio.' })
  @MaxLength(500, { message: 'El motivo no puede exceder 500 caracteres.' })
  motivo: string;

  @ApiProperty({
    required: false,
    description: 'ID del usuario que realiza la anulación',
    example: 2,
  })
  @IsOptional()
  @IsInt({ message: 'El ID de usuario debe ser un número entero.' })
  id_usuario?: number;
}
