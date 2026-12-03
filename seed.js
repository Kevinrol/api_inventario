const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const ENV_PATH = path.join(__dirname, '.env');
if (fs.existsSync(ENV_PATH) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(ENV_PATH);
}

function getArg(name) {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : undefined;
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function maskUrl(raw) {
  if (!raw) return '<no-configurada>';
  try {
    const u = new URL(raw.trim().replace(/^['"]|['"]$/g, ''));
    return `${u.username || 'desconocido'}@${u.hostname}:${u.port || '5432'}${u.pathname}`;
  } catch {
    return '<url-invalida>';
  }
}

const rawTarget = (getArg('target') || process.env.DB_TARGET || 'local').toLowerCase();
if (rawTarget !== 'local' && rawTarget !== 'supabase') {
  console.error(`Target invalido: "${rawTarget}". Usa --target=local o --target=supabase.`);
  process.exit(1);
}

if (rawTarget === 'supabase' && !hasFlag('confirm')) {
  console.error(
    '\n[Seed] BLOQUEADO POR SEGURIDAD: estas apuntando a SUPABASE y este script ejecuta TRUNCATE CASCADE sobre las 15 tablas de negocio.',
  );
  console.error(
    '[Seed] Si realmente deseas reiniciar y poblar Supabase, ejecuta:\n  npm run seed:supabase -- --confirm\n',
  );
  process.exit(1);
}

const connectionUrl =
  rawTarget === 'local'
    ? process.env.DATABASE_URL_LOCAL_ADMIN ||
      process.env.DATABASE_URL_ADMIN ||
      process.env.DATABASE_URL
    : process.env.DATABASE_URL_SUPABASE_ADMIN ||
      process.env.DATABASE_URL_ADMIN ||
      process.env.DATABASE_URL;

if (!connectionUrl) {
  console.error(
    `[Seed] No se encontro una URL administrativa para "${rawTarget}". Revisa api_inventario/.env.`,
  );
  process.exit(1);
}

console.log(`[Seed] Destino: ${rawTarget.toUpperCase()} (${maskUrl(connectionUrl)})`);

const knex = require('knex')({
  client: 'pg',
  connection: {
    connectionString: connectionUrl.trim().replace(/^['"]|['"]$/g, ''),
    connectionTimeoutMillis: 10000,
  },
});

const USUARIOS = [
  ['Desarrollador Sistema', 'dev', 'dev', 'SUPER_ADMIN', 'tiempo_completo'],
  ['Nelly Mamani', 'nelly', 'tofor$2026', 'ADMIN', 'tiempo_completo'],
  ['Rodrigo Quispe Choque', 'rquispe', 'tofor123', 'VENDEDOR', 'mañana'],
  ['Paola Condori Apaza', 'pcondori', 'tofor123', 'VENDEDOR', 'tarde'],
  ['Cristian Flores Nina', 'cflores', 'tofor123', 'VENDEDOR', 'tiempo_completo'],
  ['Tatiana Huanca Limachi', 'thuanca', 'tofor123', 'VENDEDOR', 'mañana'],
  ['Jhonatan Ticona Yujra', 'jticona', 'tofor123', 'VENDEDOR', 'tarde'],
  ['Valeria Callisaya Copa', 'vcallisaya', 'tofor123', 'VENDEDOR', 'tiempo_completo'],
  ['Marco Antonio Villca', 'mvillca', 'tofor123', 'VENDEDOR', 'mañana'],
  ['Gabriela Mamani Catari', 'gmamani', 'tofor123', 'VENDEDOR', 'tarde'],
];

const MARCAS = [
  'Faber-Castell', 'Artesco', 'Top', 'Staedtler', 'BIC', 'Pelikan',
  'Norma', 'Pilot', 'Stabilo', 'Maped', 'Kores', 'Editorial Don Bosco',
];

const LINEAS = [
  'Cuadernos', 'Adhesivos', 'Pinturas', 'Lápices y Colores',
  'Bolígrafos y Marcadores', 'Textos/Libros', 'Geometría y Dibujo', 'Papelería y Oficina',
];

const PROVEEDORES = [
  {
    nit: '1020345021', razon_social: 'Distribuidora Escolar Mamani S.R.L.',
    nombre_contacto: 'Juan Carlos Mamani Quispe', telefono_contacto: '71234567', ciudad: 'La Paz',
    marcas: ['Faber-Castell', 'Staedtler', 'Maped'],
    lineas: ['Lápices y Colores', 'Geometría y Dibujo'],
  },
  {
    nit: '1023456789', razon_social: 'Importadora Andina Condori Ltda.',
    nombre_contacto: 'Rosa Elena Condori Apaza', telefono_contacto: '72345678', ciudad: 'El Alto',
    marcas: ['Artesco', 'Top', 'Norma'],
    lineas: ['Cuadernos', 'Papelería y Oficina'],
  },
  {
    nit: '3045678012', razon_social: 'Papelera Cochabamba S.A.',
    nombre_contacto: 'Luis Alberto Rojas Camacho', telefono_contacto: '70456789', ciudad: 'Cochabamba',
    marcas: ['Norma', 'Kores', 'Pelikan'],
    lineas: ['Cuadernos', 'Adhesivos', 'Pinturas'],
  },
  {
    nit: '1056789034', razon_social: 'Comercial Huanca & Hnos.',
    nombre_contacto: 'Marcelo Huanca Choque', telefono_contacto: '73567890', ciudad: 'La Paz',
    marcas: ['BIC', 'Pilot', 'Stabilo'],
    lineas: ['Bolígrafos y Marcadores'],
  },
  {
    nit: '4067890123', razon_social: 'Distribuciones Oriente Cruceño S.R.L.',
    nombre_contacto: 'Patricia Suárez Justiniano', telefono_contacto: '77678901', ciudad: 'Santa Cruz',
    marcas: ['Faber-Castell', 'Pelikan', 'Top'],
    lineas: ['Pinturas', 'Adhesivos'],
  },
  {
    nit: '1078901256', razon_social: 'Librería Mayorista Titicaca',
    nombre_contacto: 'Fernando Colque Nina', telefono_contacto: '76789012', ciudad: 'El Alto',
    marcas: ['Editorial Don Bosco', 'Norma'],
    lineas: ['Textos/Libros', 'Cuadernos'],
  },
];

// [codigo_barras (opcional), nombre_producto, precio_venta, precio_compra, stock_actual, stock_minimo, marca, linea]
const PRODUCTOS = [
  ['7770001000011', 'Lápiz Grafito HB x12', 18.00, 12.00, 120, 30, 'Faber-Castell', 'Lápices y Colores'],
  ['7770001000028', 'Caja de Colores Largos x12', 22.00, 15.00, 90, 25, 'Faber-Castell', 'Lápices y Colores'],
  ['7770001000035', 'Caja de Colores Largos x24', 38.00, 26.50, 60, 20, 'Faber-Castell', 'Lápices y Colores'],
  ['7770001000042', 'Lápiz Jumbo Triangular', 3.50, 2.00, 200, 50, 'Staedtler', 'Lápices y Colores'],
  [null, 'Colores Triplus x12', 30.00, 21.00, 45, 15, 'Staedtler', 'Lápices y Colores'],
  ['7770002000019', 'Cuaderno Universitario 100 hojas Cuadriculado', 12.00, 8.00, 150, 40, 'Artesco', 'Cuadernos'],
  ['7770002000026', 'Cuaderno Universitario 100 hojas Rayado', 12.00, 8.00, 150, 40, 'Artesco', 'Cuadernos'],
  ['7770002000033', 'Cuaderno Tapa Dura 200 hojas', 25.00, 17.50, 70, 20, 'Top', 'Cuadernos'],
  ['7770002000040', 'Cuaderno Pautado Caligrafía 50 hojas', 6.00, 4.00, 180, 50, 'Norma', 'Cuadernos'],
  [null, 'Cuaderno Espiral A4 Cuadriculado', 15.00, 10.50, 80, 25, 'Norma', 'Cuadernos'],
  ['7770003000012', 'Bolígrafo Cristal Azul (unidad)', 2.00, 1.20, 400, 100, 'BIC', 'Bolígrafos y Marcadores'],
  ['7770003000029', 'Bolígrafo Cristal Negro (unidad)', 2.00, 1.20, 350, 100, 'BIC', 'Bolígrafos y Marcadores'],
  ['7770003000036', 'Bolígrafo G2 Gel 0.7', 8.00, 5.50, 120, 30, 'Pilot', 'Bolígrafos y Marcadores'],
  ['7770003000043', 'Marcador Permanente Negro', 6.00, 4.00, 100, 30, 'Pilot', 'Bolígrafos y Marcadores'],
  ['7770003000050', 'Resaltador Boss Amarillo', 7.50, 5.00, 90, 25, 'Stabilo', 'Bolígrafos y Marcadores'],
  [null, 'Set Resaltadores x4 colores', 28.00, 19.50, 6, 10, 'Stabilo', 'Bolígrafos y Marcadores'], // Bajo stock
  ['7770004000015', 'Témperas x6 colores 20ml', 20.00, 13.50, 60, 15, 'Pelikan', 'Pinturas'],
  ['7770004000022', 'Acuarelas x12 colores', 25.00, 17.50, 55, 15, 'Pelikan', 'Pinturas'],
  ['7770004000039', 'Pincel Nro. 6', 4.00, 2.50, 150, 40, 'Artesco', 'Pinturas'],
  [null, 'Pintura Acrílica 60ml Blanco', 12.00, 8.00, 50, 15, 'Top', 'Pinturas'],
  ['7770005000018', 'Goma Líquida 40ml', 5.00, 3.20, 140, 40, 'Pelikan', 'Adhesivos'],
  ['7770005000025', 'Pegamento en Barra 21g', 6.50, 4.50, 130, 35, 'Kores', 'Adhesivos'],
  ['7770005000032', 'Cinta Adhesiva Transparente 18mm', 4.00, 2.50, 200, 50, 'Top', 'Adhesivos'],
  ['7770005000049', 'Silicona Líquida 100ml', 9.00, 6.00, 70, 20, 'Pelikan', 'Adhesivos'],
  ['7770006000011', 'Juego de Geometría 4 piezas', 10.00, 6.50, 80, 20, 'Maped', 'Geometría y Dibujo'],
  ['7770006000028', 'Compás Escolar', 14.00, 9.50, 12, 15, 'Maped', 'Geometría y Dibujo'], // Bajo stock
  ['7770006000035', 'Regla Plástica 30cm', 3.00, 1.80, 180, 50, 'Maped', 'Geometría y Dibujo'],
  ['7770007000014', 'Lenguaje y Comunicación 3ro Secundaria', 85.00, 62.00, 25, 8, 'Editorial Don Bosco', 'Textos/Libros'],
  ['7770007000021', 'Matemática 4to Secundaria', 90.00, 66.00, 4, 8, 'Editorial Don Bosco', 'Textos/Libros'], // Bajo stock
  [null, 'Atlas Geográfico de Bolivia', 65.00, 48.00, 0, 5, 'Editorial Don Bosco', 'Textos/Libros'], // Agotado
  ['7770008000017', 'Papel Bond Carta Resma 500 hojas', 38.00, 28.00, 50, 15, 'Top', 'Papelería y Oficina'],
  ['7770008000024', 'Folder Manila Oficio (paquete x25)', 20.00, 14.00, 8, 10, 'Norma', 'Papelería y Oficina'], // Bajo stock
  ['7770008000031', 'Corrector Líquido 20ml', 5.00, 3.20, 110, 30, 'Kores', 'Papelería y Oficina'],
];

// Presentaciones opcionales editables (además de Unidad=1, Media Docena=6, Docena=12 que crea el trigger)
const PRESENTACIONES_OPCIONALES = [
  ['Lápiz Grafito HB x12', 'Caja', 12],
  ['Lápiz Jumbo Triangular', 'Caja', 24],
  ['Cuaderno Universitario 100 hojas Cuadriculado', 'Paquete', 10],
  ['Cuaderno Universitario 100 hojas Rayado', 'Paquete', 10],
  ['Bolígrafo Cristal Azul (unidad)', 'Caja', 50],
  ['Bolígrafo Cristal Negro (unidad)', 'Caja', 50],
  ['Marcador Permanente Negro', 'Caja', 12],
  ['Resaltador Boss Amarillo', 'Caja', 10],
  ['Papel Bond Carta Resma 500 hojas', 'Caja Madre', 10],
  ['Folder Manila Oficio (paquete x25)', 'Paquete', 25],
];

const CLIENTES = [
  ['Librería “El Estudiante” de Rosmery Limachi Mamani', '4523189', '71122334', 'Av. 6 de Marzo Nro. 450, Zona 16 de Julio, El Alto', 'Mayorista'],
  ['Papelería Escolar Choque', '5012876', '72233445', 'Calle Murillo Nro. 233, Zona Central, La Paz', 'Mayorista'],
  ['Librería y Papelería “Villca”', '3387654', '73344556', 'Av. Panamericana Nro. 1200, Ciudad Satélite, El Alto', 'Mayorista'],
  ['Comercial Quispe e Hijos', '1034567028', '74455667', 'Calle Comercio Nro. 890, Zona San Pedro, La Paz', 'Mayorista'],
  ['Librería “El Saber” de Eduardo Callisaya Apaza', '6178934', '75566778', 'Av. Juan Pablo II Nro. 320, Villa Adela, El Alto', 'Mayorista'],
  ['Papelería “La Escuelita” de Marleny Copa Flores', '4890123', '76677889', 'Calle Illampu Nro. 150, Zona Norte, La Paz', 'Mayorista'],
  ['Carmen Rosa Yujra Ticona', '7234561', '77788990', 'Calle 3 Nro. 45, Zona Villa Dolores, El Alto', 'Mayorista'],
  ['Roberto Gutiérrez Mendoza', '3456123', '70899001', 'Av. Buenos Aires Nro. 780, La Paz', 'Mayorista'],
  ['Unidad Educativa “Mariscal Sucre”', '1015678034', '22456789', 'Av. Camacho Nro. 1100, La Paz', 'Mayorista'],
  ['Daniela Nina Vargas', '8123456', '71011223', 'Calle Sagárnaga Nro. 210, La Paz', 'Mayorista'],
  ['Wilson Apaza Condori', '5678901', '72122334', 'Av. Cívica Nro. 560, Zona Ceja, El Alto', 'Mayorista'],
  ['Librería “Kantuta” de Silvia Huanca Rojas', '4412345', '73233445', 'Av. Bolivia Nro. 98, Zona Rosas Pampa, El Alto', 'Mayorista'],
  ['Andrea Morales Quispe', '6891234', '78112233', 'Zona Sopocachi, Calle Ecuador Nro. 210, La Paz', 'Minorista'],
  ['Carlos Eduardo Pérez Luna', '7456123', '79223344', 'Zona Miraflores, Av. Saavedra Nro. 880, La Paz', 'Minorista'],
];

function diasRelativos(deltaDias, hora = 10, minuto = 30) {
  const d = new Date();
  d.setDate(d.getDate() + deltaDias);
  d.setHours(hora, minuto, 0, 0);
  return d;
}

function soloFecha(deltaDias) {
  const d = new Date();
  d.setDate(d.getDate() + deltaDias);
  const anio = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

function r2(n) {
  return Number(Number(n).toFixed(2));
}

async function seed() {
  const resumen = {};

  await knex.transaction(async (trx) => {
    await trx.raw(
      "SELECT set_config('tofor.motivo', 'Seed inicial completo de base de datos', true)",
    );

    await trx.raw(`
      TRUNCATE TABLE
        detalle_ventas, ventas,
        detalle_compras_proveedores, compras_proveedores,
        detalle_pedidos_proveedor, pedidos_proveedor,
        movimientos_stock,
        producto_unidades,
        proveedor_marcas, proveedor_lineas,
        productos, proveedores, marcas, lineas_productos, clientes, usuarios
      RESTART IDENTITY CASCADE;
    `);

    // 1. Usuarios
    const usuariosRows = await trx('usuarios')
      .insert(
        USUARIOS.map(([nombre_completo, username, pass, rol, turno]) => ({
          nombre_completo,
          username,
          password_hash: bcrypt.hashSync(pass, 10),
          rol,
          turno,
          estado: true,
        })),
      )
      .returning(['id_usuario', 'username']);
    const usuarioId = Object.fromEntries(
      usuariosRows.map((u) => [u.username, u.id_usuario]),
    );

    // 2. Marcas y Lineas
    const marcasRows = await trx('marcas')
      .insert(MARCAS.map((nombre_marca) => ({ nombre_marca })))
      .returning(['id_marca', 'nombre_marca']);
    const marcaId = Object.fromEntries(
      marcasRows.map((m) => [m.nombre_marca, m.id_marca]),
    );

    const lineasRows = await trx('lineas_productos')
      .insert(LINEAS.map((nombre_linea) => ({ nombre_linea })))
      .returning(['id_linea', 'nombre_linea']);
    const lineaId = Object.fromEntries(
      lineasRows.map((l) => [l.nombre_linea, l.id_linea]),
    );

    // 3. Proveedores + relaciones N:M
    const proveedorId = {};
    for (const p of PROVEEDORES) {
      const [{ id_proveedor }] = await trx('proveedores')
        .insert({
          nit: p.nit,
          razon_social: p.razon_social,
          nombre_contacto: p.nombre_contacto,
          telefono_contacto: p.telefono_contacto,
          ciudad: p.ciudad,
          estado: true,
        })
        .returning(['id_proveedor']);
      proveedorId[p.razon_social] = id_proveedor;

      await trx('proveedor_marcas').insert(
        p.marcas.map((m) => ({ id_proveedor, id_marca: marcaId[m] })),
      );
      await trx('proveedor_lineas').insert(
        p.lineas.map((l) => ({ id_proveedor, id_linea: lineaId[l] })),
      );
    }

    // 4. Productos (dispara trigger trg_productos_crear_unidades_default)
    const productosRows = await trx('productos')
      .insert(
        PRODUCTOS.map(
          ([
            codigo_barras,
            nombre_producto,
            precio,
            precio_compra,
            stock_actual,
            stock_minimo,
            marca,
            linea,
          ]) => ({
            codigo_barras,
            nombre_producto,
            precio,
            precio_compra,
            stock_actual,
            stock_minimo,
            id_marca: marcaId[marca],
            id_linea: lineaId[linea],
            estado: true,
          }),
        ),
      )
      .returning(['id_producto', 'nombre_producto', 'precio', 'precio_compra']);

    const prodMap = Object.fromEntries(
      productosRows.map((p) => [p.nombre_producto, p]),
    );

    // 5. Presentaciones opcionales en producto_unidades
    await trx('producto_unidades').insert(
      PRESENTACIONES_OPCIONALES.map(
        ([nombre_producto, nombre_unidad, cantidad_unidades]) => ({
          id_producto: prodMap[nombre_producto].id_producto,
          nombre_unidad,
          cantidad_unidades,
          es_editable: true,
        }),
      ),
    );

    const unidadesRows = await trx('producto_unidades').select(
      'id_unidad_producto',
      'id_producto',
      'nombre_unidad',
      'cantidad_unidades',
    );
    const unidadKey = (idProd, nombreUnidad) =>
      `${idProd}::${nombreUnidad.trim().toLowerCase()}`;
    const unidadMap = Object.fromEntries(
      unidadesRows.map((u) => [unidadKey(u.id_producto, u.nombre_unidad), u]),
    );

    const getUnidad = (nombreProd, nombreUnidad) => {
      const idProd = prodMap[nombreProd].id_producto;
      const found = unidadMap[unidadKey(idProd, nombreUnidad)];
      if (!found) {
        throw new Error(
          `Unidad "${nombreUnidad}" no encontrada para "${nombreProd}".`,
        );
      }
      return found;
    };

    // 6. Clientes (12 Mayoristas + 2 Minoristas)
    const clientesRows = await trx('clientes')
      .insert(
        CLIENTES.map(
          ([razon_social_nombre, nit_ci, telefono, direccion, tipo_cliente]) => ({
            razon_social_nombre,
            nit_ci,
            telefono,
            direccion,
            tipo_cliente,
            estado: true,
          }),
        ),
      )
      .returning(['id_cliente', 'razon_social_nombre']);
    const clienteId = Object.fromEntries(
      clientesRows.map((c) => [c.razon_social_nombre, c.id_cliente]),
    );

    // 7. Pedidos a Proveedor (todos los estados: Recibido, Parcial, Pendiente, Enviado, Cancelado)
    async function crearPedido({
      proveedor,
      usuario,
      fechaPedido,
      fechaEntrega,
      estadoPedido = 'Pendiente',
      lineas,
    }) {
      const detallesPrep = lineas.map((l) => {
        const prod = prodMap[l.producto];
        const uni = getUnidad(l.producto, l.unidad);
        const desc = l.descuento ?? 0;
        const subtotal = r2(l.cantidad * l.precioUnitario * (1 - desc / 100));
        return {
          id_producto: prod.id_producto,
          cantidad_solicitada: l.cantidad,
          unidad_venta: uni.nombre_unidad,
          id_unidad_producto: uni.id_unidad_producto,
          factor_conversion: Number(uni.cantidad_unidades),
          precio_unitario_compra: l.precioUnitario,
          porcentaje_descuento: desc,
          subtotal,
          _producto: l.producto,
        };
      });

      const totalPedido = r2(
        detallesPrep.reduce((acc, d) => acc + d.subtotal, 0),
      );

      const [pedido] = await trx('pedidos_proveedor')
        .insert({
          id_proveedor: proveedorId[proveedor],
          id_usuario: usuarioId[usuario],
          fecha_pedido: fechaPedido,
          fecha_entrega_estimada: fechaEntrega,
          total_pedido: totalPedido,
          estado_pedido: estadoPedido,
          comprobante_url: null,
        })
        .returning('*');

      const detallesInsertados = await trx('detalle_pedidos_proveedor')
        .insert(
          detallesPrep.map(({ _producto, ...d }) => ({
            id_pedido: pedido.id_pedido,
            ...d,
          })),
        )
        .returning('*');

      const porProducto = Object.fromEntries(
        detallesInsertados.map((d, idx) => [detallesPrep[idx]._producto, d]),
      );

      return { pedido, detalles: detallesInsertados, porProducto };
    }

    // Pedido 1 -> Pasara automaticamente a 'Recibido' con Compra 1
    const ped1 = await crearPedido({
      proveedor: 'Distribuidora Escolar Mamani S.R.L.',
      usuario: 'nelly',
      fechaPedido: diasRelativos(-14, 9, 15),
      fechaEntrega: soloFecha(-10),
      estadoPedido: 'Pendiente',
      lineas: [
        { producto: 'Lápiz Grafito HB x12', cantidad: 4, unidad: 'Caja', precioUnitario: 144.0, descuento: 5 },
        { producto: 'Caja de Colores Largos x12', cantidad: 2, unidad: 'Docena', precioUnitario: 180.0, descuento: 0 },
        { producto: 'Juego de Geometría 4 piezas', cantidad: 30, unidad: 'Unidad', precioUnitario: 6.5, descuento: 0 },
      ],
    });

    // Pedido 2 -> Pasara automaticamente a 'Parcial' con Compra 2
    const ped2 = await crearPedido({
      proveedor: 'Importadora Andina Condori Ltda.',
      usuario: 'nelly',
      fechaPedido: diasRelativos(-9, 11, 0),
      fechaEntrega: soloFecha(-5),
      estadoPedido: 'Pendiente',
      lineas: [
        { producto: 'Cuaderno Universitario 100 hojas Cuadriculado', cantidad: 5, unidad: 'Paquete', precioUnitario: 80.0 },
        { producto: 'Cuaderno Tapa Dura 200 hojas', cantidad: 20, unidad: 'Unidad', precioUnitario: 17.5 },
        { producto: 'Papel Bond Carta Resma 500 hojas', cantidad: 2, unidad: 'Caja Madre', precioUnitario: 280.0 },
      ],
    });

    // Pedido 3 -> Pendiente (listo para recibir en UI)
    await crearPedido({
      proveedor: 'Comercial Huanca & Hnos.',
      usuario: 'nelly',
      fechaPedido: diasRelativos(-2, 14, 20),
      fechaEntrega: soloFecha(4),
      estadoPedido: 'Pendiente',
      lineas: [
        { producto: 'Bolígrafo Cristal Azul (unidad)', cantidad: 3, unidad: 'Caja', precioUnitario: 60.0 },
        { producto: 'Resaltador Boss Amarillo', cantidad: 2, unidad: 'Caja', precioUnitario: 50.0, descuento: 5 },
      ],
    });

    // Pedido 4 -> Enviado (en transito)
    await crearPedido({
      proveedor: 'Papelera Cochabamba S.A.',
      usuario: 'dev',
      fechaPedido: diasRelativos(-4, 16, 0),
      fechaEntrega: soloFecha(2),
      estadoPedido: 'Enviado',
      lineas: [
        { producto: 'Témperas x6 colores 20ml', cantidad: 2, unidad: 'Docena', precioUnitario: 162.0 },
        { producto: 'Pegamento en Barra 21g', cantidad: 40, unidad: 'Unidad', precioUnitario: 4.5 },
      ],
    });

    // Pedido 5 -> Cancelado
    await crearPedido({
      proveedor: 'Librería Mayorista Titicaca',
      usuario: 'nelly',
      fechaPedido: diasRelativos(-11, 10, 45),
      fechaEntrega: soloFecha(-7),
      estadoPedido: 'Cancelado',
      lineas: [
        { producto: 'Lenguaje y Comunicación 3ro Secundaria', cantidad: 10, unidad: 'Unidad', precioUnitario: 62.0 },
        { producto: 'Atlas Geográfico de Bolivia', cantidad: 10, unidad: 'Unidad', precioUnitario: 48.0 },
      ],
    });

    // 8. Compras a Proveedores (disparan triggers validar_detalle_compra y detalle_compra_estado_pedido)
    async function crearCompra({
      proveedor,
      usuario,
      idPedido = null,
      fechaRecepcion,
      lineas,
    }) {
      const detallesPrep = lineas.map((l) => {
        const factor = Number(l.factorConversion ?? 1);
        const subtotal = r2(l.cantidadRecibida * l.precioCostoUnitario);
        return {
          id_detalle_pedido: l.idDetallePedido ?? null,
          id_producto: prodMap[l.producto].id_producto,
          cantidad_recibida: l.cantidadRecibida,
          unidad_compra: l.unidadCompra || 'Unidad',
          factor_conversion: factor,
          unidades_totales: l.cantidadRecibida * factor,
          precio_costo_unitario: l.precioCostoUnitario,
          subtotal,
        };
      });

      const totalPagado = r2(
        detallesPrep.reduce((acc, d) => acc + d.subtotal, 0),
      );

      const [compra] = await trx('compras_proveedores')
        .insert({
          id_pedido: idPedido,
          id_proveedor: proveedorId[proveedor],
          id_usuario: usuarioId[usuario],
          fecha_recepcion: fechaRecepcion,
          total_pagado: totalPagado,
          estado: 'Completada',
          comprobante_url: null,
        })
        .returning('*');

      await trx('detalle_compras_proveedores').insert(
        detallesPrep.map((d) => ({ id_compra: compra.id_compra, ...d })),
      );

      return compra;
    }

    // Compra 1: Recepcion total del Pedido 1
    await crearCompra({
      proveedor: 'Distribuidora Escolar Mamani S.R.L.',
      usuario: 'nelly',
      idPedido: ped1.pedido.id_pedido,
      fechaRecepcion: diasRelativos(-10, 15, 30),
      lineas: [
        {
          producto: 'Lápiz Grafito HB x12',
          idDetallePedido: ped1.porProducto['Lápiz Grafito HB x12'].id_detalle_pedido,
          cantidadRecibida: 4,
          unidadCompra: 'Caja',
          factorConversion: 12,
          precioCostoUnitario: 136.8, // 144 - 5%
        },
        {
          producto: 'Caja de Colores Largos x12',
          idDetallePedido: ped1.porProducto['Caja de Colores Largos x12'].id_detalle_pedido,
          cantidadRecibida: 2,
          unidadCompra: 'Docena',
          factorConversion: 12,
          precioCostoUnitario: 180.0,
        },
        {
          producto: 'Juego de Geometría 4 piezas',
          idDetallePedido: ped1.porProducto['Juego de Geometría 4 piezas'].id_detalle_pedido,
          cantidadRecibida: 30,
          unidadCompra: 'Unidad',
          factorConversion: 1,
          precioCostoUnitario: 6.5,
        },
      ],
    });

    // Compra 2: Recepcion parcial del Pedido 2
    await crearCompra({
      proveedor: 'Importadora Andina Condori Ltda.',
      usuario: 'rquispe',
      idPedido: ped2.pedido.id_pedido,
      fechaRecepcion: diasRelativos(-5, 11, 45),
      lineas: [
        {
          producto: 'Cuaderno Universitario 100 hojas Cuadriculado',
          idDetallePedido:
            ped2.porProducto['Cuaderno Universitario 100 hojas Cuadriculado'].id_detalle_pedido,
          cantidadRecibida: 3, // de 5 solicitados
          unidadCompra: 'Paquete',
          factorConversion: 10,
          precioCostoUnitario: 80.0,
        },
        {
          producto: 'Cuaderno Tapa Dura 200 hojas',
          idDetallePedido: ped2.porProducto['Cuaderno Tapa Dura 200 hojas'].id_detalle_pedido,
          cantidadRecibida: 20, // completo
          unidadCompra: 'Unidad',
          factorConversion: 1,
          precioCostoUnitario: 17.5,
        },
        {
          producto: 'Papel Bond Carta Resma 500 hojas',
          idDetallePedido:
            ped2.porProducto['Papel Bond Carta Resma 500 hojas'].id_detalle_pedido,
          cantidadRecibida: 1, // de 2 solicitados
          unidadCompra: 'Caja Madre',
          factorConversion: 10,
          precioCostoUnitario: 280.0,
        },
      ],
    });

    // Compra 3: Compra directa sin pedido previo
    await crearCompra({
      proveedor: 'Distribuciones Oriente Cruceño S.R.L.',
      usuario: 'nelly',
      idPedido: null,
      fechaRecepcion: diasRelativos(-6, 16, 15),
      lineas: [
        {
          producto: 'Acuarelas x12 colores',
          cantidadRecibida: 15,
          unidadCompra: 'Unidad',
          factorConversion: 1,
          precioCostoUnitario: 17.5,
        },
        {
          producto: 'Cinta Adhesiva Transparente 18mm',
          cantidadRecibida: 50,
          unidadCompra: 'Unidad',
          factorConversion: 1,
          precioCostoUnitario: 2.5,
        },
      ],
    });

    // 9. Ventas (8 ventas variadas cubriendo Contado/Credito, Efectivo/QR, Mayorista/Minorista/General, Pagado/Pendiente/Anulado)
    const VENTAS_SEED = [
      {
        usuario: 'rquispe',
        cliente: 'Librería “El Estudiante” de Rosmery Limachi Mamani',
        fecha: diasRelativos(-12, 10, 15),
        tipoVenta: 'Contado',
        metodoPago: 'Efectivo',
        estadoPago: 'Pagado',
        descuento: 15.0,
        efectivo: 450.0,
        items: [
          ['Cuaderno Universitario 100 hojas Cuadriculado', 20],
          ['Bolígrafo Cristal Azul (unidad)', 50],
          ['Lápiz Grafito HB x12', 5],
        ],
      },
      {
        usuario: 'pcondori',
        cliente: 'Papelería Escolar Choque',
        fecha: diasRelativos(-10, 15, 40),
        tipoVenta: 'Contado',
        metodoPago: 'QR',
        estadoPago: 'Pagado',
        descuento: 20.0,
        items: [
          ['Caja de Colores Largos x24', 8],
          ['Papel Bond Carta Resma 500 hojas', 5],
        ],
      },
      {
        usuario: 'cflores',
        cliente: null, // Minorista ocasional (Venta general)
        fecha: diasRelativos(-8, 11, 20),
        tipoVenta: 'Contado',
        metodoPago: 'Efectivo',
        estadoPago: 'Pagado',
        descuento: 0.0,
        efectivo: 100.0,
        items: [
          ['Cuaderno Tapa Dura 200 hojas', 2],
          ['Bolígrafo G2 Gel 0.7', 3],
          ['Regla Plástica 30cm', 2],
        ],
      },
      {
        usuario: 'thuanca',
        cliente: 'Comercial Quispe e Hijos', // Mayorista a Credito
        fecha: diasRelativos(-6, 9, 50),
        tipoVenta: 'Credito',
        metodoPago: 'QR',
        estadoPago: 'Pendiente',
        descuento: 10.0,
        items: [
          ['Cuaderno Universitario 100 hojas Rayado', 25],
          ['Marcador Permanente Negro', 15],
          ['Goma Líquida 40ml', 20],
        ],
      },
      {
        usuario: 'jticona',
        cliente: 'Andrea Morales Quispe', // Minorista registrado
        fecha: diasRelativos(-5, 17, 10),
        tipoVenta: 'Contado',
        metodoPago: 'QR',
        estadoPago: 'Pagado',
        descuento: 0.0,
        items: [
          ['Témperas x6 colores 20ml', 2],
          ['Pincel Nro. 6', 4],
          ['Acuarelas x12 colores', 1],
        ],
      },
      {
        usuario: 'rquispe',
        cliente: 'Unidad Educativa “Mariscal Sucre”',
        fecha: diasRelativos(-3, 10, 5),
        tipoVenta: 'Contado',
        metodoPago: 'QR',
        estadoPago: 'Pendiente',
        descuento: 35.0,
        items: [
          ['Papel Bond Carta Resma 500 hojas', 10],
          ['Folder Manila Oficio (paquete x25)', 6],
          ['Corrector Líquido 20ml', 12],
        ],
      },
      {
        usuario: 'pcondori',
        cliente: null, // Minorista ocasional
        fecha: diasRelativos(-1, 16, 30),
        tipoVenta: 'Contado',
        metodoPago: 'Efectivo',
        estadoPago: 'Pagado',
        descuento: 0.0,
        efectivo: 50.0,
        items: [
          ['Bolígrafo Cristal Negro (unidad)', 6],
          ['Resaltador Boss Amarillo', 2],
          ['Pegamento en Barra 21g', 2],
        ],
      },
      {
        usuario: 'cflores',
        cliente: 'Carlos Eduardo Pérez Luna',
        fecha: diasRelativos(-4, 13, 0),
        tipoVenta: 'Contado',
        metodoPago: 'Efectivo',
        estadoPago: 'Anulado',
        motivoAnulacion: 'Cliente solicitó devolución inmediata por error de edición del libro',
        descuento: 0.0,
        efectivo: 100.0,
        items: [
          ['Lenguaje y Comunicación 3ro Secundaria', 1],
        ],
      },
    ];

    for (const v of VENTAS_SEED) {
      const detallesVenta = v.items.map(([nombreProd, cantidad]) => {
        const prod = prodMap[nombreProd];
        const precioAplicado = Number(prod.precio);
        return {
          id_producto: prod.id_producto,
          cantidad,
          precio_aplicado: precioAplicado,
          subtotal: r2(precioAplicado * cantidad),
        };
      });

      const subtotalVenta = r2(
        detallesVenta.reduce((acc, d) => acc + d.subtotal, 0),
      );
      const montoTotal = r2(subtotalVenta - v.descuento);
      const montoEfectivo =
        v.metodoPago === 'Efectivo' ? r2(v.efectivo ?? montoTotal) : null;
      const montoCambio =
        montoEfectivo !== null ? r2(montoEfectivo - montoTotal) : null;

      if (montoCambio !== null && montoCambio < 0) {
        throw new Error(
          `Efectivo insuficiente en venta seed (${montoEfectivo} < ${montoTotal}).`,
        );
      }

      const [ventaInsertada] = await trx('ventas')
        .insert({
          id_usuario: usuarioId[v.usuario],
          id_cliente: v.cliente ? clienteId[v.cliente] : null,
          fecha_hora: v.fecha,
          tipo_venta: v.tipoVenta,
          metodo_pago: v.metodoPago,
          monto_total: montoTotal,
          monto_descuento: v.descuento,
          monto_efectivo: montoEfectivo,
          monto_cambio: montoCambio,
          estado_pago: v.estadoPago,
          motivo_anulacion: v.motivoAnulacion ?? null,
        })
        .returning(['id_venta']);

      await trx('detalle_ventas').insert(
        detallesVenta.map((d) => ({ id_venta: ventaInsertada.id_venta, ...d })),
      );
    }

    // Validacion final de integridad
    const [{ negativos }] = await trx('productos')
      .where('stock_actual', '<', 0)
      .count('* as negativos');
    if (Number(negativos) > 0) {
      throw new Error('Existen productos con stock negativo despues del seed.');
    }

    const estadosPedidos = await trx('pedidos_proveedor')
      .select('estado_pedido')
      .count('* as total')
      .groupBy('estado_pedido');

    const tablas = [
      'usuarios',
      'marcas',
      'lineas_productos',
      'proveedores',
      'proveedor_marcas',
      'proveedor_lineas',
      'productos',
      'producto_unidades',
      'clientes',
      'pedidos_proveedor',
      'detalle_pedidos_proveedor',
      'compras_proveedores',
      'detalle_compras_proveedores',
      'ventas',
      'detalle_ventas',
    ];
    for (const tabla of tablas) {
      const [{ c }] = await trx(tabla).count('* as c');
      resumen[tabla] = Number(c);
    }
    resumen._estados_pedidos = Object.fromEntries(
      estadosPedidos.map((r) => [r.estado_pedido, Number(r.total)]),
    );
  });

  console.log('\n[Seed] Completado exitosamente en ' + rawTarget.toUpperCase() + ':');
  for (const [k, v] of Object.entries(resumen)) {
    if (k === '_estados_pedidos') {
      console.log(`  - Estados de pedidos: ${JSON.stringify(v)}`);
    } else {
      console.log(`  - ${k}: ${v}`);
    }
  }
  await knex.destroy();
}

seed().catch(async (e) => {
  console.error('[Seed] Error:', e);
  await knex.destroy().catch(() => undefined);
  process.exit(1);
});
