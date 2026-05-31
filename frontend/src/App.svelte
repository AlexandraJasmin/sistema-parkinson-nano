<script>
  // @ts-nocheck
  import { onMount } from 'svelte';

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

  let ultimaAlerta = null;
  let alertas = [];
  let cargando = true;
  let error = '';
  let accionEnProceso = false;

  const tiposSimulacion = [
    {
      valor: 'SOS',
      texto: 'Simular SOS'
    },
    {
      valor: 'MOVIMIENTO_FUERTE',
      texto: 'Simular movimiento fuerte'
    }
  ];

  async function cargarDatos() {
    cargando = true;
    error = '';

    try {
      const [respuestaUltima, respuestaHistorial] = await Promise.all([
        fetch(`${API_URL}/alerts/latest`),
        fetch(`${API_URL}/alerts`)
      ]);

      if (!respuestaUltima.ok || !respuestaHistorial.ok) {
        throw new Error('No se pudo obtener información del servidor');
      }

      ultimaAlerta = await respuestaUltima.json();
      alertas = await respuestaHistorial.json();
    } catch (err) {
      error = 'No se pudo conectar con el backend. Verifique que el servidor esté funcionando en el puerto 3000.';
      console.error(err);
    } finally {
      cargando = false;
    }
  }

  async function simularAlerta(tipo) {
    accionEnProceso = true;
    error = '';

    try {
      const respuesta = await fetch(`${API_URL}/alerts/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          tipo_alerta: tipo
        })
      });

      if (!respuesta.ok) {
        throw new Error('No se pudo simular la alerta');
      }

      await cargarDatos();
    } catch (err) {
      error = 'Error al simular la alerta. Revise la conexión con el backend.';
      console.error(err);
    } finally {
      accionEnProceso = false;
    }
  }

  async function marcarComoAtendida(id) {
    if (!id) return;

    accionEnProceso = true;
    error = '';

    try {
      const respuesta = await fetch(`${API_URL}/alerts/${id}/attended`, {
        method: 'PATCH'
      });

      if (!respuesta.ok) {
        throw new Error('No se pudo marcar la alerta como atendida');
      }

      await cargarDatos();
    } catch (err) {
      error = 'Error al marcar la alerta como atendida.';
      console.error(err);
    } finally {
      accionEnProceso = false;
    }
  }

  function obtenerEstadoActual() {
    if (!ultimaAlerta || ultimaAlerta.estado === 'normal') {
      return 'Normal';
    }

    return ultimaAlerta.estado === 'pendiente' ? 'Alerta activa' : 'Normal';
  }

  function obtenerClaseEstado() {
    return obtenerEstadoActual() === 'Alerta activa' ? 'alerta' : 'normal';
  }

  function formatearFecha(fecha) {
    if (!fecha) return 'Sin fecha';

    return new Date(fecha).toLocaleString('es-SV', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  }

  function crearEnlaceMaps(latitud, longitud) {
    return `https://maps.google.com/?q=${latitud},${longitud}`;
  }

  function formatearTipo(tipo) {
    if (tipo === 'MOVIMIENTO_FUERTE') return 'Movimiento fuerte';
    if (tipo === 'SOS') return 'SOS';
    if (tipo === 'NORMAL') return 'Normal';
    return tipo || 'Normal';
  }

  function obtenerDescripcionAlerta(alerta) {
    if (!alerta || alerta.estado === 'normal') {
      return 'No hay alertas activas en este momento.';
    }

    if (alerta.tipo_alerta === 'SOS') {
      return 'El paciente presionó manualmente el botón de emergencia.';
    }

    if (alerta.tipo_alerta === 'MOVIMIENTO_FUERTE') {
      return 'El sistema detectó un movimiento brusco mediante el MPU6050.';
    }

    return 'Alerta registrada por el sistema.';
  }

  onMount(() => {
    cargarDatos();

    const intervalo = setInterval(() => {
      cargarDatos();
    }, 5000);

    return () => clearInterval(intervalo);
  });
</script>

<main class="page">
  <header class="header">
    <div>
      <p class="eyebrow">Dashboard médico</p>
      <h1>Sistema portátil inteligente de monitoreo</h1>
      <p class="subtitle">
        Asistencia y seguimiento para personas con Parkinson mediante botón SOS,
        detección de movimiento fuerte, GPS y SIM800L.
      </p>
    </div>

    <div class="header-badge">
      Arduino Nano · MPU6050 · GPS · SIM800L
    </div>
  </header>

  <section class="demo-banner">
    <strong>Modo actual:</strong> demostración con backend local conectado a PostgreSQL.
    La app ya está lista para recibir alertas reales desde el SIM800L mediante
    <code>POST /api/alerts</code>.
  </section>

  {#if error}
    <section class="error-box">
      {error}
    </section>
  {/if}

  {#if cargando}
    <section class="loading-card">
      Cargando información del paciente...
    </section>
  {:else}
    <section class="dashboard-grid">
      <article class="card patient-card">
        <div class="card-header">
          <div>
            <p class="card-label">Paciente</p>
            <h2>Paciente de prueba</h2>
          </div>

          <span class={`status-pill ${obtenerClaseEstado()}`}>
            {obtenerEstadoActual()}
          </span>
        </div>

        <div class="patient-summary">
          <div>
            <span>Dispositivo</span>
            <strong>{ultimaAlerta?.id_dispositivo || 'PARKINSON_001'}</strong>
          </div>

          <div>
            <span>Número de emergencia</span>
            <strong>{ultimaAlerta?.telefono_emergencia || '+503XXXXXXXX'}</strong>
          </div>

          <div>
            <span>Última actualización</span>
            <strong>{formatearFecha(ultimaAlerta?.fecha_hora)}</strong>
          </div>

          <div>
            <span>Estado de llamada</span>
            <strong>{ultimaAlerta?.estado_llamada || 'no_aplica'}</strong>
          </div>
        </div>
      </article>

      <article class={`card alert-card ${obtenerClaseEstado()}`}>
        <p class="card-label">Última alerta recibida</p>
        <h2>{formatearTipo(ultimaAlerta?.tipo_alerta)}</h2>
        <p class="alert-description">{obtenerDescripcionAlerta(ultimaAlerta)}</p>

        <div class="info-list">
          <div>
            <span>Estado</span>
            <strong>{ultimaAlerta?.estado || 'normal'}</strong>
          </div>

          <div>
            <span>Movimiento</span>
            <strong>{ultimaAlerta?.movimiento_g ?? 1.0} g</strong>
          </div>

          <div>
            <span>Batería</span>
            <strong>{ultimaAlerta?.bateria ?? 100}%</strong>
          </div>
        </div>

        {#if ultimaAlerta?.estado === 'pendiente'}
          <button
            class="button danger"
            disabled={accionEnProceso}
            onclick={() => marcarComoAtendida(ultimaAlerta.id)}
          >
            Marcar como atendida
          </button>
        {/if}
      </article>

      <article class="card location-card">
        <p class="card-label">Ubicación GPS</p>
        <h2>Ubicación del dispositivo</h2>

        <div class="coordinates">
          <div>
            <span>Latitud</span>
            <strong>{ultimaAlerta?.latitud ?? 'N/D'}</strong>
          </div>

          <div>
            <span>Longitud</span>
            <strong>{ultimaAlerta?.longitud ?? 'N/D'}</strong>
          </div>

          <div>
            <span>Satélites</span>
            <strong>{ultimaAlerta?.satelites ?? 0}</strong>
          </div>

          <div>
            <span>Fecha y hora</span>
            <strong>{formatearFecha(ultimaAlerta?.fecha_hora)}</strong>
          </div>
        </div>

        {#if ultimaAlerta?.latitud && ultimaAlerta?.longitud}
          <a
            class="button info"
            href={crearEnlaceMaps(ultimaAlerta.latitud, ultimaAlerta.longitud)}
            target="_blank"
            rel="noreferrer"
          >
            Abrir ubicación en Google Maps
          </a>
        {/if}
      </article>

      <article class="card simulation-card">
        <p class="card-label">Simulación de alertas</p>
        <h2>Pruebas mientras se integra SIM Digicel</h2>

        <div class="simulation-buttons">
          {#each tiposSimulacion as tipo}
            <button
              class={tipo.valor === 'SOS' ? 'button danger' : 'button warning'}
              disabled={accionEnProceso}
              onclick={() => simularAlerta(tipo.valor)}
            >
              {tipo.texto}
            </button>
          {/each}
        </div>

        <button
          class="button secondary full"
          disabled={accionEnProceso}
          onclick={cargarDatos}
        >
          Actualizar datos
        </button>
      </article>
    </section>

    <section class="history-section">
      <div class="section-header">
        <div>
          <p class="card-label">Registro histórico</p>
          <h2>Historial de alertas</h2>
        </div>

        <span class="counter">{alertas.length} alertas</span>
      </div>

      {#if alertas.length === 0}
        <div class="empty-state">
          No hay alertas registradas todavía. Use los botones de simulación para probar el sistema.
        </div>
      {:else}
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Tipo</th>
                <th>Fecha/hora</th>
                <th>Movimiento</th>
                <th>Coordenadas</th>
                <th>Satélites</th>
                <th>Llamada</th>
                <th>Estado</th>
                <th>Mapa</th>
              </tr>
            </thead>

            <tbody>
              {#each alertas as alerta}
                <tr>
                  <td>
                    <strong>{formatearTipo(alerta.tipo_alerta)}</strong>
                  </td>

                  <td>{formatearFecha(alerta.fecha_hora)}</td>

                  <td>{alerta.movimiento_g ?? 'N/D'} g</td>

                  <td>
                    {alerta.latitud}, {alerta.longitud}
                  </td>

                  <td>{alerta.satelites ?? 'N/D'}</td>

                  <td>{alerta.estado_llamada || 'no_aplica'}</td>

                  <td>
                    <span class={`table-status ${alerta.estado}`}>
                      {alerta.estado}
                    </span>
                  </td>

                  <td>
                    {#if alerta.latitud && alerta.longitud}
                      <a
                        class="map-link"
                        href={crearEnlaceMaps(alerta.latitud, alerta.longitud)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Ver mapa
                      </a>
                    {:else}
                      N/D
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>
  {/if}
</main>