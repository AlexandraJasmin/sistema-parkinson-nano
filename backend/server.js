import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const { Pool } = pg;

const usarSSL = process.env.DB_HOST !== 'localhost';

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: usarSSL
    ? {
        rejectUnauthorized: false
      }
    : false
});

const TIPOS_VALIDOS = ['SOS', 'MOVIMIENTO_FUERTE'];

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (req, res) => {
  res.json({
    message: 'Backend Parkinson funcionando',
    version: 'deploy-render-1',
    endpoints: [
      '/api/health',
      '/api/alerts',
      '/api/alerts/latest',
      '/api/alerts/receive'
    ]
  });
});

function normalizarTipo(tipo) {
  if (!tipo) return '';

  const valor = String(tipo).trim();

  if (valor === 'SOS') return 'SOS';
  if (valor === 'MOVIMIENTO_FUERTE') return 'MOVIMIENTO_FUERTE';
  if (valor === 'Caída') return 'MOVIMIENTO_FUERTE';
  if (valor === 'Movimiento anormal') return 'MOVIMIENTO_FUERTE';

  return valor;
}

function obtenerDatosEntrada(req) {
  return {
    ...req.query,
    ...req.body
  };
}

function validarAlerta(data) {
  const tipo_alerta = normalizarTipo(data.tipo_alerta);

  if (!tipo_alerta || !TIPOS_VALIDOS.includes(tipo_alerta)) {
    return `tipo_alerta inválido. Use: ${TIPOS_VALIDOS.join(', ')}`;
  }

  if (data.latitud !== undefined && Number.isNaN(Number(data.latitud))) {
    return 'latitud debe ser numérica';
  }

  if (data.longitud !== undefined && Number.isNaN(Number(data.longitud))) {
    return 'longitud debe ser numérica';
  }

  if (data.satelites !== undefined && Number.isNaN(Number(data.satelites))) {
    return 'satelites debe ser numérico';
  }

  if (data.movimiento_g !== undefined && Number.isNaN(Number(data.movimiento_g))) {
    return 'movimiento_g debe ser numérico';
  }

  if (data.bateria !== undefined) {
    const bateria = Number(data.bateria);

    if (Number.isNaN(bateria) || bateria < 0 || bateria > 100) {
      return 'bateria debe estar entre 0 y 100';
    }
  }

  return null;
}

function alertaNormal() {
  return {
    id: null,
    id_dispositivo: 'PARKINSON_001',
    tipo_alerta: 'NORMAL',
    latitud: null,
    longitud: null,
    satelites: 0,
    movimiento_g: 1.0,
    bateria: 100,
    telefono_emergencia: '+503XXXXXXXX',
    estado_llamada: 'no_aplica',
    fecha_hora: new Date().toISOString(),
    estado: 'normal',
    message: 'No hay alertas activas'
  };
}

async function registrarAlerta(data) {
  const errorValidacion = validarAlerta(data);

  if (errorValidacion) {
    const error = new Error(errorValidacion);
    error.statusCode = 400;
    throw error;
  }

  const tipo_alerta = normalizarTipo(data.tipo_alerta);

  const id_dispositivo = data.id_dispositivo || data.device_id || 'PARKINSON_001';
  const latitud = data.latitud ?? 13.993706;
  const longitud = data.longitud ?? -89.524948;
  const satelites = data.satelites ?? 7;
  const movimiento_g = data.movimiento_g ?? (tipo_alerta === 'MOVIMIENTO_FUERTE' ? 2.28 : 1.0);
  const bateria = data.bateria ?? 100;
  const telefono_emergencia = data.telefono_emergencia || data.emergency_phone || '+503XXXXXXXX';
  const estado_llamada = data.estado_llamada || data.call_status || 'llamada_pendiente';

  const resultado = await pool.query(
    `
    INSERT INTO alertas (
      id_dispositivo,
      tipo_alerta,
      latitud,
      longitud,
      satelites,
      movimiento_g,
      bateria,
      telefono_emergencia,
      estado_llamada,
      estado
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    RETURNING *
    `,
    [
      id_dispositivo,
      tipo_alerta,
      Number(latitud),
      Number(longitud),
      Number(satelites),
      Number(movimiento_g),
      Number(bateria),
      telefono_emergencia,
      estado_llamada,
      'pendiente'
    ]
  );

  return resultado.rows[0];
}

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT NOW()');

    res.json({
      status: 'ok',
      message: 'Backend funcionando con PostgreSQL',
      database: 'conectada'
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'No se pudo conectar a PostgreSQL',
      detalle: error.message
    });
  }
});

app.get('/api/alerts', async (req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT *
      FROM alertas
      ORDER BY fecha_hora DESC
    `);

    res.json(resultado.rows);
  } catch (error) {
    res.status(500).json({
      error: true,
      message: 'Error obteniendo alertas',
      detalle: error.message
    });
  }
});

app.get('/api/alerts/latest', async (req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT *
      FROM alertas
      ORDER BY fecha_hora DESC
      LIMIT 1
    `);

    if (resultado.rows.length === 0) {
      return res.json(alertaNormal());
    }

    res.json(resultado.rows[0]);
  } catch (error) {
    res.status(500).json({
      error: true,
      message: 'Error obteniendo última alerta',
      detalle: error.message
    });
  }
});

app.post('/api/alerts', async (req, res) => {
  try {
    const data = obtenerDatosEntrada(req);
    const alerta = await registrarAlerta(data);

    res.status(201).json({
      message: 'Alerta registrada correctamente en PostgreSQL',
      alerta
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({
      error: true,
      message: error.statusCode ? error.message : 'Error registrando alerta',
      detalle: error.message
    });
  }
});

app.get('/api/alerts/receive', async (req, res) => {
  try {
    const alerta = await registrarAlerta(req.query);

    res.status(201).json({
      message: 'Alerta recibida correctamente desde SIM800L',
      alerta
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({
      error: true,
      message: error.statusCode ? error.message : 'Error recibiendo alerta desde SIM800L',
      detalle: error.message
    });
  }
});

app.post('/api/alerts/simulate', async (req, res) => {
  try {
    const tipo_alerta = normalizarTipo(req.body.tipo_alerta || 'SOS');

    if (!TIPOS_VALIDOS.includes(tipo_alerta)) {
      return res.status(400).json({
        error: true,
        message: `Tipo de alerta inválido. Use: ${TIPOS_VALIDOS.join(', ')}`
      });
    }

    const resultado = await pool.query(
      `
      INSERT INTO alertas (
        id_dispositivo,
        tipo_alerta,
        latitud,
        longitud,
        satelites,
        movimiento_g,
        bateria,
        telefono_emergencia,
        estado_llamada,
        estado
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *
      `,
      [
        'PARKINSON_001',
        tipo_alerta,
        13.993706,
        -89.524948,
        7,
        tipo_alerta === 'MOVIMIENTO_FUERTE' ? 2.28 : 1.0,
        Math.floor(Math.random() * (95 - 55 + 1)) + 55,
        '+503XXXXXXXX',
        'llamada_realizada',
        'pendiente'
      ]
    );

    res.status(201).json({
      message: 'Alerta simulada correctamente',
      alerta: resultado.rows[0]
    });
  } catch (error) {
    res.status(500).json({
      error: true,
      message: 'Error simulando alerta',
      detalle: error.message
    });
  }
});

app.patch('/api/alerts/:id/attended', async (req, res) => {
  try {
    const { id } = req.params;

    const resultado = await pool.query(
      `
      UPDATE alertas
      SET estado = 'atendida'
      WHERE id = $1
      RETURNING *
      `,
      [id]
    );

    if (resultado.rows.length === 0) {
      return res.status(404).json({
        error: true,
        message: 'Alerta no encontrada'
      });
    }

    res.json({
      message: 'Alerta marcada como atendida',
      alerta: resultado.rows[0]
    });
  } catch (error) {
    res.status(500).json({
      error: true,
      message: 'Error actualizando alerta',
      detalle: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`Servidor backend funcionando en el puerto ${PORT}`);
});