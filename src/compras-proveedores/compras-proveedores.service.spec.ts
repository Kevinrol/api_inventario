import { Test, TestingModule } from '@nestjs/testing';
import { ComprasProveedoresService } from './compras-proveedores.service';
import { KNEX_CONNECTION } from '../database/database.provider';

describe('ComprasProveedoresService', () => {
  let service: ComprasProveedoresService;
  let insertedDetalles: any[];
  let incrementedStock: Array<{ id_producto: number; amount: number }>;

  const createQueryMock = (table: string) => {
    const state: Record<string, any> = {};
    const chain: any = {
      where: jest.fn((cond: any) => {
        if (typeof cond === 'object') Object.assign(state, cond);
        return chain;
      }),
      whereRaw: jest.fn(() => chain),
      leftJoin: jest.fn(() => chain),
      select: jest.fn(() => chain),
      forUpdate: jest.fn(() => chain),
      orderBy: jest.fn(() => chain),
      pluck: jest.fn(async () => (table === 'proveedor_marcas' ? [1] : [])),
      first: jest.fn(async () => {
        if (table === 'proveedores') {
          return { id_proveedor: 1, razon_social: 'Prov Test', estado: true };
        }
        if (table === 'usuarios') {
          return { id_usuario: 1, nombre_completo: 'Admin', estado: true };
        }
        if (table === 'productos as p') {
          return { id_producto: 10, nombre_producto: 'Cuaderno', id_marca: 1 };
        }
        if (table === 'producto_unidades') {
          return {
            id_unidad_producto: 5,
            id_producto: 10,
            nombre_unidad: 'Caja',
            cantidad_unidades: 24,
            es_editable: true,
          };
        }
        return null;
      }),
      insert: jest.fn((payload: any) => ({
        returning: jest.fn(async () => {
          if (table === 'compras_proveedores') {
            return [{ id_compra: 100, ...payload }];
          }
          if (table === 'detalle_compras_proveedores') {
            insertedDetalles = payload;
            return payload;
          }
          return [payload];
        }),
      })),
      update: jest.fn(async () => 1),
      increment: jest.fn(async (_col: string, amount: number) => {
        incrementedStock.push({
          id_producto: state.id_producto,
          amount,
        });
        return 1;
      }),
    };
    return chain;
  };

  beforeEach(async () => {
    insertedDetalles = [];
    incrementedStock = [];

    const knexMock: any = jest.fn((table: string) => createQueryMock(table));
    knexMock.transaction = jest.fn(async (cb: any) => cb(knexMock));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ComprasProveedoresService,
        { provide: KNEX_CONNECTION, useValue: knexMock },
      ],
    }).compile();

    service = module.get<ComprasProveedoresService>(ComprasProveedoresService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('calcula unidades_totales, subtotal y stock según unidad_compra y factor_conversion', async () => {
    const res = await service.create({
      id_proveedor: 1,
      id_usuario: 1,
      fecha_recepcion: '2026-12-03T10:00:00Z',
      detalles: [
        {
          id_producto: 10,
          cantidad_recibida: 2,
          unidad_compra: 'Caja',
          factor_conversion: 24,
          precio_costo_unitario: 5,
        },
      ],
    });

    expect(res.total_pagado).toBe(240);
    expect(insertedDetalles).toHaveLength(1);
    expect(insertedDetalles[0]).toMatchObject({
      id_producto: 10,
      cantidad_recibida: 2,
      unidad_compra: 'Caja',
      factor_conversion: 24,
      unidades_totales: 48,
      precio_costo_unitario: 5,
      subtotal: 240,
    });
    expect(incrementedStock).toEqual([{ id_producto: 10, amount: 48 }]);
  });
});
