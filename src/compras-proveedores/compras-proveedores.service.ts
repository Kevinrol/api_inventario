import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { CreateCompraProveedorDto } from './dto/create-compra-proveedor.dto';
import { UpdateCompraProveedorDto } from './dto/update-compra-proveedor.dto';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';
import {
  CompraProveedor,
  EstadoCompra,
} from '../interfaces/compra-proveedor.interface';
import { EstadoPedido } from '../interfaces/pedido-proveedor.interface';

const UNIDADES_FIJAS: Record<string, number> = {
  unidad: 1,
  'media docena': 6,
  docena: 12,
};

@Injectable()
export class ComprasProveedoresService {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  private parseCompra(row: any): CompraProveedor {
    if (!row) return row;
    return {
      ...row,
      total_pagado: Number(row.total_pagado ?? 0),
    };
  }

  private handleDatabaseError(error: any): never {
    if (error?.code === 'P0001') {
      throw new BadRequestException(
        error.message || 'Error de validación en las líneas de la compra.',
      );
    }
    if (error?.code === '23503' && error?.constraint === 'fk_compras_pedido') {
      throw new BadRequestException(
        'El proveedor de la compra no coincide con el proveedor del pedido.',
      );
    }
    throw error;
  }

  async create(createDto: CreateCompraProveedorDto): Promise<CompraProveedor> {
    const { detalles, ...compraInfo } = createDto;

    // 1. Validar que el proveedor y usuario existan y estén activos
    const proveedor = await this.knex('proveedores')
      .where({ id_proveedor: compraInfo.id_proveedor, estado: true })
      .first();
    if (!proveedor) {
      throw new BadRequestException(
        `El proveedor con ID ${compraInfo.id_proveedor} no existe o está inactivo.`,
      );
    }

    const usuario = await this.knex('usuarios')
      .where({ id_usuario: compraInfo.id_usuario, estado: true })
      .first();
    if (!usuario) {
      throw new BadRequestException(
        `El usuario con ID ${compraInfo.id_usuario} no existe o está inactivo.`,
      );
    }

    // 2. Preparar detalles (el subtotal y total_pagado se calculan tras resolver factor_conversion)
    const detallesEntrada = detalles.map((d) => ({ ...d }));

    try {
      return await this.knex.transaction(async (trx) => {
        let mapaDetallePedidoPorProducto = new Map<number, any>();
        let mapaDetallePedidoPorId = new Map<number, any>();

        // Si viene id_pedido, validar que exista, que no esté Cancelado ni Recibido,
        // y preparar la búsqueda automática de id_detalle_pedido por id_producto
        if (compraInfo.id_pedido) {
          const pedido = await trx('pedidos_proveedor')
            .where({ id_pedido: compraInfo.id_pedido })
            .forUpdate()
            .first();

          if (!pedido) {
            throw new NotFoundException(
              `El pedido con ID ${compraInfo.id_pedido} no existe.`,
            );
          }

          if (
            pedido.estado_pedido === EstadoPedido.CANCELADO ||
            pedido.estado_pedido === EstadoPedido.RECIBIDO
          ) {
            throw new BadRequestException(
              `No se puede registrar una compra asociada a un pedido en estado "${pedido.estado_pedido}".`,
            );
          }

          const lineasPedido = await trx('detalle_pedidos_proveedor')
            .where({ id_pedido: compraInfo.id_pedido })
            .orderBy('id_detalle_pedido', 'asc');

          for (const lp of lineasPedido) {
            mapaDetallePedidoPorId.set(Number(lp.id_detalle_pedido), lp);
            if (!mapaDetallePedidoPorProducto.has(Number(lp.id_producto))) {
              mapaDetallePedidoPorProducto.set(
                Number(lp.id_producto),
                lp,
              );
            }
          }
        }

        // Validar que cada producto de la compra pertenezca a las marcas abastecidas por el proveedor
        const marcasProveedor = await trx('proveedor_marcas')
          .where({ id_proveedor: compraInfo.id_proveedor })
          .pluck('id_marca');

        const idsMarcasProveedor = new Set(
          marcasProveedor.map((id) => Number(id)),
        );

        if (idsMarcasProveedor.size === 0) {
          throw new BadRequestException(
            `El proveedor "${proveedor.razon_social}" no tiene marcas asociadas. Asocie al menos una marca antes de registrar una compra.`,
          );
        }

        for (const d of detallesEntrada) {
          const producto = await trx('productos as p')
            .leftJoin('marcas as m', 'p.id_marca', 'm.id_marca')
            .select('p.*', 'm.nombre_marca')
            .where('p.id_producto', d.id_producto)
            .first();

          if (!producto) {
            throw new NotFoundException(
              `Producto con ID ${d.id_producto} no encontrado.`,
            );
          }

          const perteneceAlProveedor =
            producto.id_marca != null &&
            idsMarcasProveedor.has(Number(producto.id_marca));

          if (!perteneceAlProveedor) {
            throw new BadRequestException(
              `El producto "${producto.nombre_producto}" (marca: ${producto.nombre_marca ?? 'sin marca'}) no corresponde a las marcas abastecidas por el proveedor "${proveedor.razon_social}".`,
            );
          }
        }

        // 1. Resolver unidades, equivalencias, subtotales y total pagado
        let totalPagado = 0;
        const detallesPreparados: Array<{
          id_detalle_pedido: number | null;
          id_producto: number;
          cantidad_recibida: number;
          unidad_compra: string;
          factor_conversion: number;
          unidades_totales: number;
          precio_costo_unitario: number;
          subtotal: number;
        }> = [];

        for (const d of detallesEntrada) {
          const lineaPed =
            d.id_detalle_pedido != null
              ? mapaDetallePedidoPorId.get(Number(d.id_detalle_pedido))
              : compraInfo.id_pedido
                ? mapaDetallePedidoPorProducto.get(Number(d.id_producto))
                : undefined;

          const idDetallePedido =
            d.id_detalle_pedido ??
            (lineaPed ? Number(lineaPed.id_detalle_pedido) : null);

          let unidadCompra: string;
          let factorConversion: number;

          if (lineaPed) {
            unidadCompra = String(lineaPed.unidad_venta || 'Unidad');
            factorConversion = Math.max(
              1,
              Number(lineaPed.factor_conversion ?? 1),
            );
          } else {
            unidadCompra = (d.unidad_compra || 'Unidad').trim() || 'Unidad';
            const claveUnidad = unidadCompra.toLowerCase();
            const factorFijo = UNIDADES_FIJAS[claveUnidad];

            if (factorFijo !== undefined) {
              factorConversion = factorFijo;
            } else {
              const registroUnidad = await trx('producto_unidades')
                .where({ id_producto: d.id_producto })
                .whereRaw('LOWER(TRIM(nombre_unidad)) = ?', [claveUnidad])
                .first();

              const factorSolicitado =
                d.factor_conversion !== undefined &&
                Number(d.factor_conversion) >= 1
                  ? Math.floor(Number(d.factor_conversion))
                  : undefined;

              if (registroUnidad) {
                factorConversion =
                  factorSolicitado ??
                  Math.max(1, Number(registroUnidad.cantidad_unidades ?? 1));
                if (
                  registroUnidad.es_editable &&
                  factorSolicitado !== undefined &&
                  Number(registroUnidad.cantidad_unidades) !== factorSolicitado
                ) {
                  await trx('producto_unidades')
                    .where({
                      id_unidad_producto: registroUnidad.id_unidad_producto,
                    })
                    .update({ cantidad_unidades: factorSolicitado });
                }
              } else {
                factorConversion = factorSolicitado ?? 1;
                await trx('producto_unidades').insert({
                  id_producto: d.id_producto,
                  nombre_unidad: unidadCompra,
                  cantidad_unidades: factorConversion,
                  es_editable: true,
                });
              }
            }
          }

          const unidadesTotales =
            Number(d.cantidad_recibida) * factorConversion;
          const subtotal = lineaPed
            ? Number((d.cantidad_recibida * d.precio_costo_unitario).toFixed(2))
            : Number((unidadesTotales * d.precio_costo_unitario).toFixed(2));
          totalPagado = Number((totalPagado + subtotal).toFixed(2));

          detallesPreparados.push({
            id_detalle_pedido: idDetallePedido,
            id_producto: d.id_producto,
            cantidad_recibida: d.cantidad_recibida,
            unidad_compra: unidadCompra,
            factor_conversion: factorConversion,
            unidades_totales: unidadesTotales,
            precio_costo_unitario: d.precio_costo_unitario,
            subtotal,
          });
        }

        // 2. Insertar maestro (compra) con totalPagado real
        const [compraInsertada] = await trx('compras_proveedores')
          .insert({
            id_proveedor: compraInfo.id_proveedor,
            id_usuario: compraInfo.id_usuario,
            id_pedido: compraInfo.id_pedido || null,
            fecha_recepcion: compraInfo.fecha_recepcion
              ? new Date(compraInfo.fecha_recepcion)
              : new Date(),
            total_pagado: totalPagado,
            estado: EstadoCompra.COMPLETADA,
            comprobante_url: compraInfo.comprobante_url || null,
          })
          .returning('*');

        // 3. Insertar detalles
        const detallesAInsertar = detallesPreparados.map((dp) => ({
          id_compra: compraInsertada.id_compra,
          ...dp,
        }));

        const detallesInsertados = await trx('detalle_compras_proveedores')
          .insert(detallesAInsertar)
          .returning('*');

        // 3. Actualizar stock_actual de cada producto en unidades sueltas
        for (const d of detallesAInsertar) {
          await trx('productos')
            .where({ id_producto: d.id_producto })
            .increment('stock_actual', d.unidades_totales);
        }

        return {
          ...this.parseCompra(compraInsertada),
          detalles: detallesInsertados.map((d) => ({
            ...d,
            precio_costo_unitario: Number(d.precio_costo_unitario),
            subtotal: Number(d.subtotal),
          })),
        };
      });
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  async findAll(filtros?: {
    id_proveedor?: number;
    id_usuario?: number;
    estado?: string;
    desde?: string;
    hasta?: string;
  }): Promise<CompraProveedor[]> {
    const query = this.knex('compras_proveedores')
      .leftJoin(
        'proveedores',
        'compras_proveedores.id_proveedor',
        'proveedores.id_proveedor',
      )
      .leftJoin(
        'usuarios',
        'compras_proveedores.id_usuario',
        'usuarios.id_usuario',
      )
      .select(
        'compras_proveedores.*',
        'proveedores.razon_social as razon_social_proveedor',
        'proveedores.nit as nit_proveedor',
        'usuarios.nombre_completo as nombre_usuario',
      )
      .orderBy('compras_proveedores.fecha_recepcion', 'desc');

    if (filtros?.id_proveedor) {
      query.where('compras_proveedores.id_proveedor', filtros.id_proveedor);
    }
    if (filtros?.id_usuario) {
      query.where('compras_proveedores.id_usuario', filtros.id_usuario);
    }
    if (filtros?.estado) {
      query.where('compras_proveedores.estado', filtros.estado);
    }
    if (filtros?.desde) {
      query.where('compras_proveedores.fecha_recepcion', '>=', filtros.desde);
    }
    if (filtros?.hasta) {
      query.where('compras_proveedores.fecha_recepcion', '<=', filtros.hasta);
    }

    const rows = await query;
    if (rows.length === 0) return [];

    const idsCompras = rows.map((r) => r.id_compra).filter((id) => id != null);
    const mapaDetalles = new Map<number, any[]>();

    if (idsCompras.length > 0) {
      const detalles = await this.knex('detalle_compras_proveedores as d')
        .leftJoin('productos as p', 'd.id_producto', 'p.id_producto')
        .leftJoin('marcas as m', 'p.id_marca', 'm.id_marca')
        .leftJoin('lineas_productos as l', 'p.id_linea', 'l.id_linea')
        .select(
          'd.*',
          'p.nombre_producto',
          'p.codigo_barras',
          'p.id_marca',
          'm.nombre_marca',
          'p.id_linea',
          'l.nombre_linea',
        )
        .whereIn('d.id_compra', idsCompras);

      for (const d of detalles) {
        const idCompra = Number(d.id_compra);
        const lista = mapaDetalles.get(idCompra) ?? [];
        lista.push({
          ...d,
          precio_costo_unitario: Number(d.precio_costo_unitario),
          subtotal: Number(d.subtotal),
        });
        mapaDetalles.set(idCompra, lista);
      }
    }

    return rows.map((r) => ({
      ...this.parseCompra(r),
      detalles: mapaDetalles.get(Number(r.id_compra)) ?? [],
    }));
  }

  async findOne(id_compra: number): Promise<CompraProveedor> {
    const compra = await this.knex('compras_proveedores')
      .leftJoin(
        'proveedores',
        'compras_proveedores.id_proveedor',
        'proveedores.id_proveedor',
      )
      .leftJoin(
        'usuarios',
        'compras_proveedores.id_usuario',
        'usuarios.id_usuario',
      )
      .select(
        'compras_proveedores.*',
        'proveedores.razon_social as razon_social_proveedor',
        'proveedores.nit as nit_proveedor',
        'usuarios.nombre_completo as nombre_usuario',
      )
      .where('compras_proveedores.id_compra', id_compra)
      .first();

    if (!compra) {
      throw new NotFoundException(`Compra con ID ${id_compra} no encontrada`);
    }

    const detalles = await this.knex('detalle_compras_proveedores as d')
      .leftJoin(
        'productos as p',
        'd.id_producto',
        'p.id_producto',
      )
      .leftJoin('marcas as m', 'p.id_marca', 'm.id_marca')
      .leftJoin('lineas_productos as l', 'p.id_linea', 'l.id_linea')
      .select(
        'd.*',
        'p.nombre_producto',
        'p.codigo_barras',
        'p.id_marca',
        'm.nombre_marca',
        'p.id_linea',
        'l.nombre_linea',
      )
      .where('d.id_compra', id_compra);

    return {
      ...this.parseCompra(compra),
      detalles: detalles.map((d) => ({
        ...d,
        precio_costo_unitario: Number(d.precio_costo_unitario),
        subtotal: Number(d.subtotal),
      })),
    };
  }

  async update(
    id_compra: number,
    updateDto: UpdateCompraProveedorDto,
  ): Promise<CompraProveedor> {
    const compra = await this.findOne(id_compra);
    if (compra.estado === EstadoCompra.ANULADA) {
      throw new BadRequestException(
        'No se puede modificar una compra anulada.',
      );
    }
    try {
      await this.knex('compras_proveedores')
        .where({ id_compra })
        .update(updateDto);
      return this.findOne(id_compra);
    } catch (error) {
      this.handleDatabaseError(error);
    }
  }

  async remove(id_compra: number): Promise<CompraProveedor> {
    return await this.knex.transaction(async (trx) => {
      const compra = await trx('compras_proveedores')
        .where({ id_compra })
        .first();
      if (!compra) {
        throw new NotFoundException(
          `Compra con ID ${id_compra} no encontrada.`,
        );
      }

      if (compra.estado === EstadoCompra.ANULADA) {
        throw new BadRequestException(
          `La compra con ID ${id_compra} ya ha sido anulada anteriormente.`,
        );
      }

      const detalles = await trx('detalle_compras_proveedores').where({
        id_compra,
      });

      // Verificar que el stock disponible permita revertir la compra sin dejar stock negativo
      for (const d of detalles) {
        const producto = await trx('productos')
          .where({ id_producto: d.id_producto })
          .forUpdate()
          .first();
        if (!producto) {
          throw new NotFoundException(
            `Producto con ID ${d.id_producto} no encontrado.`,
          );
        }

        const stockActual = Number(producto.stock_actual ?? 0);
        const unidadesARevertir = Number(
          d.unidades_totales ??
            Number(d.cantidad_recibida) * Math.max(1, Number(d.factor_conversion ?? 1)),
        );
        if (stockActual < unidadesARevertir) {
          throw new BadRequestException(
            `No se puede anular la compra: el producto "${producto.nombre_producto}" tiene stock actual de ${stockActual}, insuficiente para restar las ${unidadesARevertir} unidades ingresadas por esta compra.`,
          );
        }
      }

      // 1. Soft delete: marcar estado como Anulada
      await trx('compras_proveedores')
        .where({ id_compra })
        .update({ estado: EstadoCompra.ANULADA });

      // 2. Revertir el stock restando las unidades recibidas
      for (const d of detalles) {
        const unidadesARevertir = Number(
          d.unidades_totales ??
            Number(d.cantidad_recibida) * Math.max(1, Number(d.factor_conversion ?? 1)),
        );
        await trx('productos')
          .where({ id_producto: d.id_producto })
          .decrement('stock_actual', unidadesARevertir);
      }

      return await this.findOne(id_compra);
    });
  }
}
