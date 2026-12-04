const STORAGE_KEY_URL = 'NATILLERA_2026_API_URL';
const STORAGE_KEY_CACHE = 'NATILLERA_2026_CACHE_V25';

let ESTADO = { config: {}, config2027: {}, resumen: {}, socios: [], cobros: [], arqueos: [], historial: [] };

let FILTRO_SOCIOS = 'TODOS';
let FILTRO_COBROS = 'PENDIENTES';
let FILTRO_HIST = 'MOVS';
let OP_ACTUAL = null;
let MEDIO_OP = 'Efectivo';
let WA_CONTEXT = { tipoPersona: 'SOCIO', idRef: '', telefono: '', mensaje: '' };
let EXTRACTO_SOCIO_ID = '';

const fmtCOP = (v) => '$' + Math.round(Number(v) || 0).toLocaleString('es-CO');

document.addEventListener('DOMContentLoaded', () => {
  configurarNavegacion();
  configurarFiltrosYBuscadores();
  configurarModales();

  // Cargar caché local de inmediato (modo consulta rápida / sin señal)
  const cacheStr = localStorage.getItem(STORAGE_KEY_CACHE);
  if (cacheStr) {
    try {
      ESTADO = JSON.parse(cacheStr);
      renderizarTodo();
    } catch (e) {}
  }

  const urlGuardada = localStorage.getItem(STORAGE_KEY_URL);
  if (!urlGuardada) {
    abrirModal('modal-url');
  } else {
    document.getElementById('input-api-url').value = urlGuardada;
    sincronizar();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
});

async function sincronizar() {
  const apiUrl = localStorage.getItem(STORAGE_KEY_URL);
  if (!apiUrl) return;
  const sub = document.getElementById('subtitulo-estado');
  sub.textContent = '⏳ Sincronizando con Google Sheets...';
  try {
    const resp = await fetch(apiUrl);
    const json = await resp.json();
    if (!json.ok) throw new Error(json.error || 'Error al cargar');
    ESTADO = json.data;
    localStorage.setItem(STORAGE_KEY_CACHE, JSON.stringify(ESTADO));
    renderizarTodo();
    sub.textContent = '✅ En vivo • 39 Socios • V2.5 Pro';
  } catch (err) {
    sub.textContent = '📡 Modo sin conexión (mostrando último respaldo)';
    console.error(err);
  }
}

async function enviarPost(payload) {
  const apiUrl = localStorage.getItem(STORAGE_KEY_URL);
  const resp = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  const json = await resp.json();
  if (!json.ok) throw new Error(json.error || 'Error en servidor');
  ESTADO = json.data;
  localStorage.setItem(STORAGE_KEY_CACHE, JSON.stringify(ESTADO));
  renderizarTodo();
  return json;
}

function renderizarTodo() {
  const r = ESTADO.resumen || {};
  const c = ESTADO.config || {};

  document.getElementById('kpi-liquido').textContent = fmtCOP(r.totalLiquido);
  document.getElementById('kpi-efectivo').textContent = fmtCOP(r.efectivo);
  document.getElementById('kpi-nequi').textContent = fmtCOP(r.nequi);
  document.getElementById('kpi-bancolombia').textContent = fmtCOP(r.bancolombia);

  // Semáforo de Liquidez y Ganancia Asegurada vs. Proyectada
  const cobPct = Number(r.coberturaLiquidezPct) || 0;
  const badgeCob = document.getElementById('badge-cobertura');
  badgeCob.textContent = `${cobPct}% liquidez`;
  badgeCob.className = 'badge ' + (cobPct >= 95 ? 'badge-green' : (cobPct >= 60 ? 'badge-amber' : 'badge-red'));
  document.getElementById('barra-cobertura').style.width = `${Math.min(100, cobPct)}%`;

  document.getElementById('kpi-ganancia-asegurada').textContent = `${fmtCOP(r.gananciaAseguradaPorSocio)} / socio`;
  document.getElementById('kpi-ganancia-actual').textContent = `${fmtCOP(c.gananciaPorSocio || 323128)} / socio`;

  const notaSeg = document.getElementById('kpi-nota-seguridad');
  if ((r.faltaParaCubrirCapitalYCom || 0) > 0) {
    notaSeg.textContent = `Falta recoger ${fmtCOP(r.faltaParaCubrirCapitalYCom)} para asegurar 100% ahorros + 3%; luego sube la ganancia en caja.`;
  } else {
    notaSeg.textContent = `Ahorros y 3% cubiertos 100%. Ya tienes ${fmtCOP(r.bolsaAseguradaHoy)} de ganancia líquida en caja.`;
  }

  document.getElementById('kpi-falta-entregar').textContent = fmtCOP(r.faltaEntregarSocios);
  document.getElementById('kpi-avance-entregas').textContent = `${r.sociosEntregados || 0} / ${r.totalSociosConFavor || 35} entregados`;

  document.getElementById('kpi-falta-recoger').textContent = fmtCOP(r.totalPorRecoger);
  document.getElementById('kpi-detalle-recoger').textContent = `Ext: ${fmtCOP(r.faltaCobrarExternos)} + Soc: ${fmtCOP(r.faltaCobrarSocios)}`;

  document.getElementById('kpi-comision-pend').textContent = fmtCOP(r.comisionPendiente);
  const remEl = document.getElementById('kpi-remanente');
  remEl.textContent = fmtCOP(r.remanenteProyectado);
  remEl.className = (r.remanenteProyectado || 0) < 0 ? 'text-red' : 'text-emerald';
  document.getElementById('kpi-gastos-cierre').textContent = `Gastos/Premios: ${fmtCOP(r.totalGastosPremios)}`;

  // Último arqueo físico
  const arqList = ESTADO.arqueos || [];
  const cardArq = document.getElementById('card-ultimo-arqueo');
  if (arqList.length > 0) {
    const u = arqList[0];
    cardArq.classList.remove('hidden');
    const b = document.getElementById('badge-ultimo-arqueo');
    b.textContent = u.estado;
    b.className = 'badge ' + (u.difTotal === 0 ? 'badge-green' : (u.difTotal > 0 ? 'badge-blue' : 'badge-red'));
    document.getElementById('texto-ultimo-arqueo').textContent =
      `${u.fecha} • Diferencia total: ${fmtCOP(u.difTotal)} (Efec: ${fmtCOP(u.difEfec)} | Nequi: ${fmtCOP(u.difNequi)} | Cuenta: ${fmtCOP(u.difCta)})`;
  } else {
    cardArq.classList.add('hidden');
  }

  poblarFormulario2027();
  renderizarSocios();
  renderizarCobros();
  renderizarHistorial();
}

function renderizarSocios() {
  const cont = document.getElementById('lista-socios');
  const q = (document.getElementById('buscador-socios').value || '').toLowerCase().trim();
  cont.innerHTML = '';

  const filtrados = (ESTADO.socios || []).filter(s => {
    const matchText = !q || s.nombre.toLowerCase().includes(q) || s.boleta.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
    if (!matchText) return false;
    if (FILTRO_SOCIOS === 'PENDIENTES') return s.saldoPendiente > 0;
    if (FILTRO_SOCIOS === 'DEBEN') return s.deudaInicial > 0 || s.saldoPendiente < 0;
    if (FILTRO_SOCIOS === 'ENTREGADOS') return s.estado === 'ENTREGADO' || s.estado === 'PAZ Y SALVO';
    return true;
  });

  if (filtrados.length === 0) {
    cont.innerHTML = '<p class="muted-small">No hay socios en este filtro.</p>';
    return;
  }

  filtrados.forEach(s => {
    const esDone = s.estado === 'ENTREGADO' || s.estado === 'PAZ Y SALVO';
    const esDebe = s.saldoPendiente < 0;
    const cardClass = esDone ? 'card-done' : (esDebe ? 'card-debt' : (s.entregado > 0 || s.abonos > 0 ? 'card-partial' : ''));
    const badgeClass = esDone ? 'badge-green' : (esDebe ? 'badge-red' : 'badge-blue');

    let extra = '';
    if (s.adelanto > 0) extra += `<br>Adelanto entregado: <strong>-${fmtCOP(s.adelanto)}</strong>`;
    if (s.deudaInicial > 0) extra += `<br>Deuda cruzada: <strong class="text-red">-${fmtCOP(s.deudaInicial)}</strong>`;
    if (s.abonos > 0) extra += `<br>Abonos recientes: <strong class="text-emerald">+${fmtCOP(s.abonos)}</strong>`;
    if (s.entregado > 0) extra += `<br>Entregado cierre: <strong class="text-blue">-${fmtCOP(s.entregado)}</strong>`;

    const labelNeto = esDone ? '✅ LIQUIDACIÓN CERRADA' : (esDebe ? '🔴 DEBE TRAER HOY:' : '🟢 PENDIENTE ENTREGAR:');
    const valNeto = esDone ? '$0' : fmtCOP(Math.abs(s.saldoPendiente));
    const colorNeto = esDone ? 'text-emerald' : (esDebe ? 'text-red' : 'text-blue');

    let botones = '';
    if (!esDone && !esDebe) {
      botones += `<button class="btn-action btn-deliver" onclick="iniciarEntregaSocio('${s.id}')">✅ Entregar</button>`;
    }
    if (esDebe) {
      botones += `<button class="btn-action btn-collect" onclick="iniciarAbonoSocio('${s.id}')">💵 Abono</button>`;
    }
    botones += `<button class="btn-action btn-pdf-mini" onclick="abrirExtractoPDF('${s.id}')">🧾 PDF</button>`;
    botones += `<button class="btn-action btn-wa-mini" onclick="abrirWhatsAppSocio('${s.id}')">📲 WPP</button>`;

    const div = document.createElement('div');
    div.className = `person-card ${cardClass}`;
    div.innerHTML = `
      <div class="person-top">
        <div>
          <div class="person-name">${s.nombre}</div>
          <div class="person-meta">${s.id} • Boleta ${s.boleta} • ${s.obs}</div>
        </div>
        <span class="badge ${badgeClass}">${s.estado}</span>
      </div>
      <div class="person-nums">
        Ahorro: <strong>${fmtCOP(s.ahorro)}</strong> • Com. 3%: <strong>-${fmtCOP(s.com3)}</strong> • Ganancia: <strong class="text-emerald">+${fmtCOP(s.ganancia)}</strong>${extra}
        <div class="person-net">
          <span>${labelNeto}</span>
          <span class="${colorNeto}">${valNeto}</span>
        </div>
      </div>
      <div class="card-actions">${botones}</div>
    `;
    cont.appendChild(div);
  });
}

function renderizarCobros() {
  const cont = document.getElementById('lista-cobros');
  const q = (document.getElementById('buscador-cobros').value || '').toLowerCase().trim();
  cont.innerHTML = '';

  const r = ESTADO.resumen || {};
  document.getElementById('resumen-cobros-bar').innerHTML =
    `Externos: <strong>${fmtCOP(r.faltaCobrarExternos)}</strong> • 4 Socios deudores: <strong>${fmtCOP(r.faltaCobrarSocios)}</strong><br>Total falta por recoger hoy: <strong>${fmtCOP(r.totalPorRecoger)}</strong>`;

  const items = [];
  (ESTADO.cobros || []).forEach(c => {
    items.push({
      tipo: 'EXTERNO', id: c.id, nombre: c.deudor,
      subtitulo: `${c.categoria} • ${c.detalle}`,
      inicial: c.deudaInicial, abonado: c.abonado, pendiente: c.pendiente, estado: c.estado
    });
  });

  (ESTADO.socios || []).filter(s => s.netoBase < 0).forEach(s => {
    const pend = Math.max(0, -s.saldoPendiente);
    items.push({
      tipo: 'SOCIO', id: s.id, nombre: `${s.nombre} (Socio - Saldo tras cruce)`,
      subtitulo: `Deuda ${fmtCOP(s.deudaInicial)} menos liquidación ${fmtCOP(s.ahorro - s.com3 + s.ganancia)}`,
      inicial: Math.abs(s.netoBase), abonado: s.abonos, pendiente: pend,
      estado: pend <= 0 ? 'PAGADO' : (s.abonos > 0 ? 'ABONO PARCIAL' : 'PENDIENTE')
    });
  });

  const filtrados = items.filter(it => {
    const matchText = !q || it.nombre.toLowerCase().includes(q) || it.subtitulo.toLowerCase().includes(q);
    if (!matchText) return false;
    if (FILTRO_COBROS === 'PENDIENTES') return it.pendiente > 0;
    if (FILTRO_COBROS === 'PAGADOS') return it.pendiente <= 0;
    return true;
  });

  if (filtrados.length === 0) {
    cont.innerHTML = '<p class="muted-small">No hay cobros en este filtro.</p>';
    return;
  }

  filtrados.forEach(it => {
    const pagado = it.pendiente <= 0;
    const div = document.createElement('div');
    div.className = `person-card ${pagado ? 'card-done' : (it.abonado > 0 ? 'card-partial' : '')}`;
    const fnAbono = it.tipo === 'EXTERNO' ? `iniciarAbonoExterno('${it.id}')` : `iniciarAbonoSocio('${it.id}')`;
    const fnWa = it.tipo === 'EXTERNO' ? `abrirWhatsAppExterno('${it.id}')` : `abrirWhatsAppSocio('${it.id}')`;

    div.innerHTML = `
      <div class="person-top">
        <div>
          <div class="person-name">${it.nombre}</div>
          <div class="person-meta">${it.subtitulo}</div>
        </div>
        <span class="badge ${pagado ? 'badge-green' : 'badge-amber'}">${it.estado}</span>
      </div>
      <div class="person-nums">
        Inicial cierre: <strong>${fmtCOP(it.inicial)}</strong> • Abonado: <strong class="text-emerald">${fmtCOP(it.abonado)}</strong>
        <div class="person-net">
          <span>${pagado ? '✅ PAZ Y SALVO' : '📥 FALTA COBRAR:'}</span>
          <span class="${pagado ? 'text-emerald' : 'text-amber'}">${fmtCOP(it.pendiente)}</span>
        </div>
      </div>
      <div class="card-actions">
        ${!pagado ? `<button class="btn-action btn-collect" onclick="${fnAbono}">💵 Registrar Abono</button>` : ''}
        <button class="btn-action btn-wa-mini" onclick="${fnWa}">📲 WhatsApp</button>
      </div>
    `;
    cont.appendChild(div);
  });
}

function renderizarHistorial() {
  const cont = document.getElementById('lista-historial');
  cont.innerHTML = '';

  if (FILTRO_HIST === 'ARQUEOS') {
    const arqs = ESTADO.arqueos || [];
    if (arqs.length === 0) {
      cont.innerHTML = '<p class="muted-small">Aún no has registrado arqueos físicos. Toca "🔍 Arqueo Físico" en la pantalla Caja.</p>';
      return;
    }
    arqs.forEach(a => {
      const bClass = a.difTotal === 0 ? 'badge-green' : (a.difTotal > 0 ? 'badge-blue' : 'badge-red');
      const div = document.createElement('div');
      div.className = 'person-card';
      div.innerHTML = `
        <div class="person-top">
          <div>
            <div class="person-name">${a.id} • ${a.fecha}</div>
            <div class="person-meta">${a.obs || 'Arqueo de control físico'}</div>
          </div>
          <span class="badge ${bClass}">${a.estado}</span>
        </div>
        <div class="person-nums">
          💵 Efec: Real ${fmtCOP(a.efecReal)} vs Sis ${fmtCOP(a.efecSis)} (<strong>${fmtCOP(a.difEfec)}</strong>)<br>
          📱 Nequi: Real ${fmtCOP(a.nequiReal)} vs Sis ${fmtCOP(a.nequiSis)} (<strong>${fmtCOP(a.difNequi)}</strong>)<br>
          🏦 Cuenta: Real ${fmtCOP(a.ctaReal)} vs Sis ${fmtCOP(a.ctaSis)} (<strong>${fmtCOP(a.difCta)}</strong>)
          <div class="person-net">
            <span>Diferencia Total:</span>
            <span class="${a.difTotal < 0 ? 'text-red' : 'text-emerald'}">${fmtCOP(a.difTotal)}</span>
          </div>
        </div>
      `;
      cont.appendChild(div);
    });
    return;
  }

  const hist = ESTADO.historial || [];
  if (hist.length === 0) {
    cont.innerHTML = '<p class="muted-small">Aún no hay movimientos registrados desde el corte del 3 de diciembre.</p>';
    return;
  }

  const etiquetas = {
    ENTREGA_LIQUIDACION: '📤 Entrega Liquidación',
    ABONO_SOCIO: '📥 Abono Socio',
    ABONO_EXTERNO: '📥 Abono Externo',
    TRASLADO_BOLSILLO: '🔄 Traslado Bolsillos',
    RETIRO_COMISION: '👩‍💼 Retiro Comisión',
    GASTO_PREMIO: '🧾 Gasto / Premio'
  };

  hist.forEach(m => {
    const anulado = m.estado === 'ANULADO';
    const medioTxt = m.tipo === 'TRASLADO_BOLSILLO' ? `${m.origen} → ${m.destino}` : (m.origen || m.destino);
    const div = document.createElement('div');
    div.className = 'person-card';
    div.style.opacity = anulado ? '0.5' : '1';
    div.innerHTML = `
      <div class="person-top">
        <div>
          <div class="person-name">${etiquetas[m.tipo] || m.tipo} • ${m.nombre}</div>
          <div class="person-meta">${m.fecha} • ${medioTxt} ${m.obs ? '• ' + m.obs : ''}</div>
          ${m.link ? `<a href="${m.link}" target="_blank" style="font-size:0.78rem;color:#2563EB;">📎 Ver comprobante en Drive</a>` : ''}
        </div>
        <div style="text-align:right">
          <strong>${fmtCOP(m.monto)}</strong><br>
          ${anulado ? '<span class="badge badge-red">ANULADO</span>' : `<button class="btn-undo" onclick="anularMov('${m.id}')">Anular</button>`}
        </div>
      </div>
    `;
    cont.appendChild(div);
  });
}

function poblarFormulario2027() {
  const c27 = ESTADO.config2027 || {};
  if (c27.metodo_reparto) document.getElementById('cfg27-reparto').value = c27.metodo_reparto;
  if (c27.comision_modo) document.getElementById('cfg27-comision-modo').value = c27.comision_modo;
  if (c27.avalista_particulares) document.getElementById('cfg27-avalista').value = c27.avalista_particulares;
  if (c27.tope_prestamo_x_ahorro !== undefined) document.getElementById('cfg27-tope').value = String(c27.tope_prestamo_x_ahorro);
  if (c27.tasa_general_mensual !== undefined) document.getElementById('cfg27-tasa').value = String(c27.tasa_general_mensual);
  if (c27.dias_congelamiento_cierre !== undefined) document.getElementById('cfg27-congelamiento').value = String(c27.dias_congelamiento_cierre);
  if (c27.prelacion_pago) document.getElementById('cfg27-prelacion').value = c27.prelacion_pago;
  if (c27.arqueo_mensual_obligatorio) document.getElementById('cfg27-arqueo').value = c27.arqueo_mensual_obligatorio;
}

/* ==================== EXTRACTO FORMAL / PDF ==================== */
window.abrirExtractoPDF = function(idSocio) {
  const s = ESTADO.socios.find(x => x.id === idSocio);
  if (!s) return;
  EXTRACTO_SOCIO_ID = s.id;
  const hoyStr = new Date().toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
  const hashNum = Math.abs(Math.round(s.ahorro + s.ganancia - s.deudaInicial)) % 9999;
  const codigoVerif = `NAT26-${s.id.replace('-', '')}-${String(hashNum).padStart(4, '0')}`;

  const etiquetaFinal = s.estado === 'ENTREGADO' || s.estado === 'PAZ Y SALVO'
    ? `ESTADO FINAL: ${s.estado}`
    : (s.saldoPendiente >= 0 ? 'NETO PENDIENTE POR ENTREGAR' : 'SALDO PENDIENTE POR CANCELAR');
  const valorFinal = s.estado === 'ENTREGADO' || s.estado === 'PAZ Y SALVO' ? '$0' : fmtCOP(Math.abs(s.saldoPendiente));

  document.getElementById('area-imprimible-recibo').innerHTML = `
    <div class="receipt-header">
      <h4>🏦 NATILLERA DIGITAL 2026</h4>
      <div style="font-size:0.78rem;color:#475569;">Comprobante Oficial de Liquidación</div>
      <div class="receipt-code">CÓDIGO: ${codigoVerif}</div>
    </div>
    <div><strong>Socio:</strong> ${s.nombre} (${s.id} • Boleta ${s.boleta})</div>
    <div><strong>Fecha de emisión:</strong> ${hoyStr}</div>
    <div><strong>Estado actual:</strong> ${s.estado}</div>
    <table class="receipt-table">
      <tr><td>Total Ahorro Acumulado 2026</td><td>${fmtCOP(s.ahorro)}</td></tr>
      <tr><td>Comisión Administración (3% sobre ahorro)</td><td>-${fmtCOP(s.com3)}</td></tr>
      <tr><td>Ganancia Igualitaria 2026 (÷ 39 socios)</td><td>+${fmtCOP(s.ganancia)}</td></tr>
      ${s.adelanto > 0 ? `<tr><td>Adelanto ya entregado</td><td>-${fmtCOP(s.adelanto)}</td></tr>` : ''}
      ${s.deudaInicial > 0 ? `<tr><td>Cruce de Préstamos / Intereses</td><td>-${fmtCOP(s.deudaInicial)}</td></tr>` : ''}
      ${s.abonos > 0 ? `<tr><td>Abonos recibidos en el cierre</td><td>+${fmtCOP(s.abonos)}</td></tr>` : ''}
      ${s.entregado > 0 ? `<tr><td>Pagos entregados en el cierre</td><td>-${fmtCOP(s.entregado)}</td></tr>` : ''}
      <tr class="receipt-total-row"><td>${etiquetaFinal}</td><td>${valorFinal}</td></tr>
    </table>
    <div class="receipt-footer">
      Administración: Johana Jaramillo • Generado desde Natillera Pro 2026<br>
      Verifique este extracto junto con su comprobante de entrega o transferencia.
    </div>
  `;
  abrirModal('modal-extracto');
};

/* ==================== ACCIONES DE MODALES ==================== */
window.iniciarEntregaSocio = function(idSocio) {
  const s = ESTADO.socios.find(x => x.id === idSocio);
  if (!s) return;
  OP_ACTUAL = { accion: 'ENTREGA_LIQUIDACION', idRef: s.id, nombre: s.nombre, tipoPersona: 'SOCIO', telefono: s.telefono };
  document.getElementById('bloque-concepto-gasto').classList.add('hidden');
  document.getElementById('modal-op-titulo').textContent = `📤 Entregar Liquidación a ${s.nombre}`;
  document.getElementById('modal-op-resumen').innerHTML =
    `Ahorro ${fmtCOP(s.ahorro)} - Com. 3% (${fmtCOP(s.com3)}) + Ganancia (${fmtCOP(s.ganancia)})` +
    (s.adelanto > 0 ? ` - Adelanto (${fmtCOP(s.adelanto)})` : '') +
    (s.deudaInicial > 0 ? ` - Deuda (${fmtCOP(s.deudaInicial)})` : '') +
    `<br><strong>Pendiente por entregar: ${fmtCOP(s.saldoPendiente)}</strong>`;
  document.getElementById('op-medio-label').textContent = '¿De qué bolsillo sale la plata?';
  document.getElementById('op-monto').value = Math.round(s.saldoPendiente);
  document.getElementById('op-obs').value = 'Liquidación final Natillera 2026';
  document.getElementById('op-comprobante').value = '';
  abrirModal('modal-operacion');
};

window.iniciarAbonoSocio = function(idSocio) {
  const s = ESTADO.socios.find(x => x.id === idSocio);
  if (!s) return;
  const falta = Math.abs(s.saldoPendiente);
  OP_ACTUAL = { accion: 'ABONO_SOCIO', idRef: s.id, nombre: s.nombre, tipoPersona: 'SOCIO', telefono: s.telefono };
  document.getElementById('bloque-concepto-gasto').classList.add('hidden');
  document.getElementById('modal-op-titulo').textContent = `📥 Abono de ${s.nombre}`;
  document.getElementById('modal-op-resumen').innerHTML =
    `Saldo pendiente tras cruzar su ahorro + ganancia contra su deuda de ${fmtCOP(s.deudaInicial)}: <strong>${fmtCOP(falta)}</strong>.`;
  document.getElementById('op-medio-label').textContent = '¿A qué bolsillo entra la plata?';
  document.getElementById('op-monto').value = Math.round(falta);
  document.getElementById('op-obs').value = 'Abono saldo liquidación';
  document.getElementById('op-comprobante').value = '';
  abrirModal('modal-operacion');
};

window.iniciarAbonoExterno = function(idCobro) {
  const c = ESTADO.cobros.find(x => x.id === idCobro);
  if (!c) return;
  OP_ACTUAL = { accion: 'ABONO_EXTERNO', idRef: c.id, nombre: c.deudor, tipoPersona: 'EXTERNO', telefono: c.telefono };
  document.getElementById('bloque-concepto-gasto').classList.add('hidden');
  document.getElementById('modal-op-titulo').textContent = `📥 Abono de ${c.deudor}`;
  document.getElementById('modal-op-resumen').innerHTML =
    `Inicial cierre: ${fmtCOP(c.deudaInicial)} • Abonado: ${fmtCOP(c.abonado)}<br><strong>Saldo pendiente hoy: ${fmtCOP(c.pendiente)}</strong>`;
  document.getElementById('op-medio-label').textContent = '¿A qué bolsillo entra la plata?';
  document.getElementById('op-monto').value = Math.round(c.pendiente);
  document.getElementById('op-obs').value = 'Abono préstamo cierre 2026';
  document.getElementById('op-comprobante').value = '';
  abrirModal('modal-operacion');
};

window.abrirWhatsAppSocio = function(idSocio) {
  const s = ESTADO.socios.find(x => x.id === idSocio);
  if (!s) return;
  let msg = `🏦 *LIQUIDACIÓN NATILLERA 2026*\nHola ${s.nombre}, este es el detalle de tu liquidación:\n\n`;
  msg += `• Ahorro acumulado: ${fmtCOP(s.ahorro)}\n`;
  msg += `• Comisión administración (3%): -${fmtCOP(s.com3)}\n`;
  msg += `• Ganancia igualitaria 2026: +${fmtCOP(s.ganancia)}\n`;
  if (s.adelanto > 0) msg += `• Adelanto ya entregado: -${fmtCOP(s.adelanto)}\n`;
  if (s.deudaInicial > 0) msg += `• Cruce de préstamos/intereses: -${fmtCOP(s.deudaInicial)}\n`;
  if (s.abonos > 0) msg += `• Abonos recientes: +${fmtCOP(s.abonos)}\n`;
  if (s.entregado > 0) msg += `• Entregado en cierre: -${fmtCOP(s.entregado)}\n`;
  msg += `\n`;
  if (s.estado === 'ENTREGADO' || s.estado === 'PAZ Y SALVO') {
    msg += `✅ *Estado: ${s.estado} (Saldo $0)*.\n¡Gracias por participar en la Natillera 2026!`;
  } else if (s.saldoPendiente > 0) {
    msg += `🟢 *Total neto a entregar: ${fmtCOP(s.saldoPendiente)}*.\n¡Muchas gracias por tu ahorro este año!`;
  } else {
    msg += `🔴 *Saldo pendiente por cancelar tras el cruce: ${fmtCOP(Math.abs(s.saldoPendiente))}*.\nQuedo atenta para dejar tu cuenta a paz y salvo.`;
  }
  mostrarModalWhatsApp('SOCIO', s.id, s.telefono, msg);
};

window.abrirWhatsAppExterno = function(idCobro) {
  const c = ESTADO.cobros.find(x => x.id === idCobro);
  if (!c) return;
  const msg = c.pendiente <= 0
    ? `Hola ${c.deudor}, te confirmo que con tus abonos (${fmtCOP(c.abonado)}) tu saldo en la Natillera 2026 quedó en $0 (Paz y salvo). ¡Muchas gracias!`
    : `Hola ${c.deudor}, estamos realizando el cierre de la Natillera 2026. Tu saldo actual pendiente es de ${fmtCOP(c.pendiente)}${c.abonado > 0 ? ` (ya descontando tu abono de ${fmtCOP(c.abonado)})` : ''}. Quedo atenta, ¡muchas gracias!`;
  mostrarModalWhatsApp('EXTERNO', c.id, c.telefono, msg);
};

function mostrarModalWhatsApp(tipoPersona, idRef, telefono, mensaje) {
  WA_CONTEXT = { tipoPersona, idRef, telefono: telefono || '', mensaje };
  document.getElementById('wa-telefono').value = telefono || '';
  document.getElementById('wa-mensaje').value = mensaje;
  abrirModal('modal-whatsapp');
}

window.anularMov = async function(idMov) {
  if (!confirm(`¿Seguro que deseas anular el movimiento ${idMov}? El saldo de caja y de la persona volverá a como estaba antes.`)) return;
  try {
    await enviarPost({ accion: 'ANULAR_MOVIMIENTO', idMov });
    alert('✅ Movimiento anulado y saldos recalculados.');
  } catch (err) {
    alert('Error al anular: ' + err.message);
  }
};

function configurarModales() {
  document.getElementById('btn-sync').addEventListener('click', sincronizar);
  document.getElementById('btn-config-url').addEventListener('click', () => abrirModal('modal-url'));

  document.getElementById('btn-guardar-url').addEventListener('click', () => {
    const url = document.getElementById('input-api-url').value.trim();
    if (!url.startsWith('https://script.google.com')) { alert('Pega una URL válida de Google Apps Script.'); return; }
    localStorage.setItem(STORAGE_KEY_URL, url);
    cerrarModal('modal-url');
    sincronizar();
  });

  document.getElementById('btn-extracto-a-wa').addEventListener('click', () => {
    cerrarModal('modal-extracto');
    if (EXTRACTO_SOCIO_ID) abrirWhatsAppSocio(EXTRACTO_SOCIO_ID);
  });

  document.querySelectorAll('#op-grupo-medios .chip').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#op-grupo-medios .chip').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      MEDIO_OP = btn.dataset.medio;
    });
  });

  // Botón Gasto / Premio del Fondo
  document.getElementById('btn-abrir-gasto').addEventListener('click', () => {
    OP_ACTUAL = { accion: 'GASTO_PREMIO', idRef: 'GASTO', nombre: 'Gasto / Premio Fondo', tipoPersona: 'GASTO', telefono: '' };
    document.getElementById('bloque-concepto-gasto').classList.remove('hidden');
    document.getElementById('op-concepto-gasto').value = '';
    document.getElementById('modal-op-titulo').textContent = '🧾 Registrar Gasto o Premio del Fondo';
    document.getElementById('modal-op-resumen').innerHTML =
      'Se descuenta directamente del bolsillo elegido y actualiza el remanente de la natillera en tiempo real.';
    document.getElementById('op-medio-label').textContent = '¿De qué bolsillo salió este gasto/premio?';
    document.getElementById('op-monto').value = '';
    document.getElementById('op-obs').value = '';
    document.getElementById('op-comprobante').value = '';
    abrirModal('modal-operacion');
  });

  // Botón Retiro de Comisión 3%
  document.getElementById('btn-abrir-comision').addEventListener('click', () => {
    const pend = ESTADO.resumen.comisionPendiente || 0;
    OP_ACTUAL = { accion: 'RETIRO_COMISION', idRef: 'ADMIN', nombre: 'Comisión 3% Johana', tipoPersona: 'ADMIN', telefono: '' };
    document.getElementById('bloque-concepto-gasto').classList.add('hidden');
    document.getElementById('modal-op-titulo').textContent = '👩‍💼 Retirar Comisión Admin (3%)';
    document.getElementById('modal-op-resumen').innerHTML =
      `Comisión total 3%: ${fmtCOP(ESTADO.resumen.totalComision)} • Ya retirada: ${fmtCOP(ESTADO.resumen.comisionRetirada)}<br><strong>Pendiente por retirar: ${fmtCOP(pend)}</strong>`;
    document.getElementById('op-medio-label').textContent = '¿De qué bolsillo retiras tu comisión?';
    document.getElementById('op-monto').value = Math.round(pend);
    document.getElementById('op-obs').value = 'Retiro comisión administración 3%';
    document.getElementById('op-comprobante').value = '';
    abrirModal('modal-operacion');
  });

  // Confirmar operación general
  document.getElementById('btn-confirmar-op').addEventListener('click', async () => {
    const monto = Number(document.getElementById('op-monto').value);
    if (!monto || monto <= 0) { alert('Ingresa un monto válido.'); return; }
    let nombreOp = OP_ACTUAL.nombre;
    if (OP_ACTUAL.accion === 'GASTO_PREMIO') {
      const conc = document.getElementById('op-concepto-gasto').value.trim();
      if (!conc) { alert('Escribe el concepto del gasto o premio.'); return; }
      nombreOp = conc;
    }

    const btn = document.getElementById('btn-confirmar-op');
    btn.disabled = true;
    btn.textContent = '⏳ Guardando...';

    try {
      let archivoBase64 = '', nombreArchivo = '', mimeType = '';
      const fInput = document.getElementById('op-comprobante');
      if (fInput.files && fInput.files[0]) {
        const file = fInput.files[0];
        mimeType = file.type;
        nombreArchivo = `Cierre2026_${nombreOp.replace(/\s+/g, '_')}_${Date.now()}.jpg`;
        archivoBase64 = await convertirArchivoABase64(file);
      }

      const esSalida = ['ENTREGA_LIQUIDACION', 'RETIRO_COMISION', 'GASTO_PREMIO'].includes(OP_ACTUAL.accion);
      await enviarPost({
        accion: OP_ACTUAL.accion,
        idRef: OP_ACTUAL.idRef,
        nombre: nombreOp,
        monto,
        medioOrigen: esSalida ? MEDIO_OP : '',
        medioDestino: esSalida ? '' : MEDIO_OP,
        observaciones: document.getElementById('op-obs').value.trim(),
        archivoBase64, nombreArchivo, mimeType
      });

      cerrarModal('modal-operacion');
      if (OP_ACTUAL.accion === 'ENTREGA_LIQUIDACION') {
        abrirWhatsAppSocio(OP_ACTUAL.idRef);
      } else if (OP_ACTUAL.accion === 'ABONO_SOCIO') {
        const sAct = ESTADO.socios.find(x => x.id === OP_ACTUAL.idRef);
        const msg = `Hola ${OP_ACTUAL.nombre}, recibí tu abono de ${fmtCOP(monto)} (${MEDIO_OP}). Tu saldo pendiente en la Natillera 2026 queda en ${fmtCOP(Math.max(0, -sAct.saldoPendiente))}. ¡Gracias!`;
        mostrarModalWhatsApp('SOCIO', sAct.id, sAct.telefono, msg);
      } else if (OP_ACTUAL.accion === 'ABONO_EXTERNO') {
        const cAct = ESTADO.cobros.find(x => x.id === OP_ACTUAL.idRef);
        const msg = `Hola ${OP_ACTUAL.nombre}, recibí tu abono de ${fmtCOP(monto)} (${MEDIO_OP}). Tu saldo pendiente en la Natillera 2026 queda en ${fmtCOP(cAct.pendiente)}. ¡Gracias!`;
        mostrarModalWhatsApp('EXTERNO', cAct.id, cAct.telefono, msg);
      }
    } catch (err) {
      alert('Error al guardar: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '✅ Confirmar y Guardar';
    }
  });

  // Modal Arqueo Físico
  const recalcArqueoPreview = () => {
    const r = ESTADO.resumen || {};
    const eReal = Number(document.getElementById('arq-real-efec').value) || 0;
    const nReal = Number(document.getElementById('arq-real-nequi').value) || 0;
    const cReal = Number(document.getElementById('arq-real-cta').value) || 0;
    const dE = eReal - (r.efectivo || 0);
    const dN = nReal - (r.nequi || 0);
    const dC = cReal - (r.bancolombia || 0);
    const dT = dE + dN + dC;
    const prev = document.getElementById('arq-preview-dif');
    if (dT === 0) {
      prev.innerHTML = '✅ <strong>¡CUADRADO AL PESO ($0 diferencia)!</strong>';
    } else if (dT > 0) {
      prev.innerHTML = `🔵 <strong>SOBRANTE de +${fmtCOP(dT)}</strong> (Efec: ${fmtCOP(dE)} | Nequi: ${fmtCOP(dN)} | Cta: ${fmtCOP(dC)})`;
    } else {
      prev.innerHTML = `🔴 <strong>FALTANTE de ${fmtCOP(dT)}</strong> (Efec: ${fmtCOP(dE)} | Nequi: ${fmtCOP(dN)} | Cta: ${fmtCOP(dC)})`;
    }
  };

  document.getElementById('btn-abrir-arqueo').addEventListener('click', () => {
    const r = ESTADO.resumen || {};
    document.getElementById('arq-sis-efec').textContent = fmtCOP(r.efectivo);
    document.getElementById('arq-sis-nequi').textContent = fmtCOP(r.nequi);
    document.getElementById('arq-sis-cta').textContent = fmtCOP(r.bancolombia);
    document.getElementById('arq-real-efec').value = Math.round(r.efectivo || 0);
    document.getElementById('arq-real-nequi').value = Math.round(r.nequi || 0);
    document.getElementById('arq-real-cta').value = Math.round(r.bancolombia || 0);
    document.getElementById('arq-obs').value = '';
    recalcArqueoPreview();
    abrirModal('modal-arqueo');
  });

  ['arq-real-efec', 'arq-real-nequi', 'arq-real-cta'].forEach(id => {
    document.getElementById(id).addEventListener('input', recalcArqueoPreview);
  });

  document.getElementById('btn-confirmar-arqueo').addEventListener('click', async () => {
    const btn = document.getElementById('btn-confirmar-arqueo');
    btn.disabled = true;
    try {
      const res = await enviarPost({
        accion: 'REGISTRAR_ARQUEO',
        efectivoFisico: Number(document.getElementById('arq-real-efec').value) || 0,
        nequiReal: Number(document.getElementById('arq-real-nequi').value) || 0,
        cuentaReal: Number(document.getElementById('arq-real-cta').value) || 0,
        observaciones: document.getElementById('arq-obs').value.trim()
      });
      cerrarModal('modal-arqueo');
      alert(`✅ Arqueo guardado (${res.arqueo.estado}: ${fmtCOP(res.arqueo.difTotal)}).`);
    } catch (err) {
      alert('Error: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // Traslados
  document.getElementById('btn-abrir-traslado').addEventListener('click', () => {
    document.getElementById('traslado-monto').value = '';
    document.getElementById('traslado-obs').value = '';
    abrirModal('modal-traslado');
  });

  document.getElementById('btn-confirmar-traslado').addEventListener('click', async () => {
    const origen = document.getElementById('traslado-origen').value;
    const destino = document.getElementById('traslado-destino').value;
    const monto = Number(document.getElementById('traslado-monto').value);
    if (origen === destino) { alert('Origen y destino deben ser diferentes.'); return; }
    if (!monto || monto <= 0) { alert('Ingresa un monto válido.'); return; }
    const btn = document.getElementById('btn-confirmar-traslado');
    btn.disabled = true;
    try {
      await enviarPost({
        accion: 'TRASLADO_BOLSILLO', idRef: 'TRASLADO', nombre: `${origen} → ${destino}`,
        monto, medioOrigen: origen, medioDestino: destino,
        observaciones: document.getElementById('traslado-obs').value.trim()
      });
      cerrarModal('modal-traslado');
    } catch (err) {
      alert('Error: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // Editar Ganancia
  document.getElementById('btn-editar-ganancia').addEventListener('click', () => {
    const r = ESTADO.resumen || {};
    document.getElementById('input-nueva-ganancia').value = ESTADO.config.gananciaPorSocio || 323128;
    document.getElementById('info-ganancia-maxima').innerHTML =
      `Bolsa proyectada real hoy (descontando gastos): <strong>${fmtCOP(r.bolsaProyectadaTotal)}</strong><br>Máximo exacto por socio: <strong>${fmtCOP(r.gananciaMaximaExacta)}</strong>`;
    document.getElementById('btn-pick-max').onclick = () => {
      document.getElementById('input-nueva-ganancia').value = r.gananciaMaximaExacta || 323128;
    };
    abrirModal('modal-ganancia');
  });

  document.getElementById('btn-guardar-ganancia').addEventListener('click', async () => {
    const g = Number(document.getElementById('input-nueva-ganancia').value);
    if (isNaN(g) || g < 0) return;
    const btn = document.getElementById('btn-guardar-ganancia');
    btn.disabled = true;
    try {
      await enviarPost({ accion: 'ACTUALIZAR_GANANCIA', gananciaPorSocio: g });
      cerrarModal('modal-ganancia');
    } catch (err) {
      alert('Error: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  // Guardar Parámetros 2027
  document.getElementById('btn-guardar-2027').addEventListener('click', async () => {
    const btn = document.getElementById('btn-guardar-2027');
    btn.disabled = true;
    btn.textContent = '⏳ Guardando reglas 2027...';
    try {
      await enviarPost({
        accion: 'GUARDAR_CONFIG_2027',
        config2027: {
          metodo_reparto: document.getElementById('cfg27-reparto').value,
          comision_modo: document.getElementById('cfg27-comision-modo').value,
          avalista_particulares: document.getElementById('cfg27-avalista').value,
          tope_prestamo_x_ahorro: Number(document.getElementById('cfg27-tope').value),
          tasa_general_mensual: Number(document.getElementById('cfg27-tasa').value),
          dias_congelamiento_cierre: Number(document.getElementById('cfg27-congelamiento').value),
          prelacion_pago: document.getElementById('cfg27-prelacion').value,
          arqueo_mensual_obligatorio: document.getElementById('cfg27-arqueo').value
        }
      });
      alert('✅ ¡Reglas del Ciclo 2027 guardadas en tu hoja CONFIG_2027!');
    } catch (err) {
      alert('Error: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '💾 Guardar Parámetros Ciclo 2027';
    }
  });

  // WhatsApp
  document.getElementById('btn-guardar-tel').addEventListener('click', async () => {
    const tel = document.getElementById('wa-telefono').value.trim();
    if (!WA_CONTEXT.idRef) return;
    try {
      await enviarPost({ accion: 'GUARDAR_TELEFONO', tipoPersona: WA_CONTEXT.tipoPersona, idRef: WA_CONTEXT.idRef, telefono: tel });
      alert('✅ Teléfono guardado en Google Sheets.');
    } catch (err) {
      alert('Error: ' + err.message);
    }
  });

  document.getElementById('btn-abrir-wa').addEventListener('click', () => {
    const tel = (document.getElementById('wa-telefono').value || '').replace(/\D/g, '');
    const msg = document.getElementById('wa-mensaje').value;
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(msg)}`, '_blank');
  });
}

function configurarFiltrosYBuscadores() {
  document.getElementById('buscador-socios').addEventListener('input', renderizarSocios);
  document.getElementById('buscador-cobros').addEventListener('input', renderizarCobros);

  document.querySelectorAll('#filtros-socios .pill').forEach(p => {
    p.addEventListener('click', () => {
      document.querySelectorAll('#filtros-socios .pill').forEach(x => x.classList.remove('active'));
      p.classList.add('active');
      FILTRO_SOCIOS = p.dataset.filtro;
      renderizarSocios();
    });
  });

  document.querySelectorAll('#filtros-cobros .pill').forEach(p => {
    p.addEventListener('click', () => {
      document.querySelectorAll('#filtros-cobros .pill').forEach(x => x.classList.remove('active'));
      p.classList.add('active');
      FILTRO_COBROS = p.dataset.filtro;
      renderizarCobros();
    });
  });

  document.querySelectorAll('#filtros-hist .pill').forEach(p => {
    p.addEventListener('click', () => {
      document.querySelectorAll('#filtros-hist .pill').forEach(x => x.classList.remove('active'));
      p.classList.add('active');
      FILTRO_HIST = p.dataset.filtro;
      renderizarHistorial();
    });
  });
}

function configurarNavegacion() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-view').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.target).classList.add('active');
    });
  });
}

window.abrirModal = (id) => document.getElementById(id).classList.remove('hidden');
window.cerrarModal = (id) => document.getElementById(id).classList.add('hidden');

function convertirArchivoABase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
