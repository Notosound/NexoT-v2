// Eventos: cada reunión o caravana tiene un QR. Quien lo escanea queda
// como asistente; si es nuevo, entra a la base con el líder del evento.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { BarChart3, CalendarPlus, Copy, Download, ExternalLink, QrCode, UserCheck, UserPlus, Users } from 'lucide-react';
import { useSesion } from '../lib/sesion';
import { useEnVivo } from '../lib/enVivo';
import { AVISO_TEXTO, COMPROMISOS, SEXOS, type Asistente, type Barrio, type Evento, type FilaAnaliticaEvento, type Lider, type Localidad, type ResultadoPuerta, type Sexo } from '../lib/tipos';
import { formatoNumero, mensajeError, soloDigitos } from '../lib/utilidades';
import { descargarConfidencial, fechaArchivo } from '../lib/excel';
import EnVivo from '../componentes/EnVivo';
import QR from '../componentes/QR';
import { Cifra, Plegable, Ventana, pct } from '../componentes/Piezas';
import { BarrasH } from '../componentes/Graficos';
import SelectorBarrio from '../componentes/SelectorBarrio';

export const urlEvento = (token: string) => `${window.location.origin}/e/${token}`;
const fechaEvento = (iso: string) => new Date(iso).toLocaleString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function Eventos() {
  const { api, sesion } = useSesion();
  const rol = sesion!.perfil!.rol;
  const puedeCrear = rol === 'admin' || rol === 'coordinador';
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [creando, setCreando] = useState(false);
  const [qr, setQr] = useState<Evento | null>(null);
  const [lista, setLista] = useState<Evento | null>(null);
  const [puerta, setPuerta] = useState<Evento | null>(null);
  const [detalle, setDetalle] = useState<Evento | null>(null);
  const [analitica, setAnalitica] = useState<FilaAnaliticaEvento[]>([]);
  const [error, setError] = useState('');

  const cargar = useCallback(() => Promise.all([api.eventos(), api.analiticaEventos()])
    .then(([e, a]) => { setEventos(e); setAnalitica(a); }).catch((e) => setError(mensajeError(e))), [api]);
  const repitenPor = useMemo(() => {
    const m = new Map<string, { repiten: number; confirmados: number }>();
    for (const f of analitica) {
      const x = m.get(f.evento_id) ?? { repiten: 0, confirmados: 0 };
      if (f.repite) x.repiten += f.personas;
      if (f.compromiso === 'confirmado') x.confirmados += f.personas;
      m.set(f.evento_id, x);
    }
    return m;
  }, [analitica]);
  const vivo = useEnVivo(cargar, ['registros']);
  const asistentes = (eventos ?? []).reduce((a, e) => a + e.asistentes, 0);
  const nuevos = (eventos ?? []).reduce((a, e) => a + e.nuevos, 0);

  const alternar = async (e: Evento) => {
    try { await api.cerrarEvento(e.id, !e.activo); cargar(); } catch (err) { setError(mensajeError(err)); }
  };

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Eventos</h1>
          <p className="subtitulo">Reuniones, caravanas y visitas: la gente escanea el QR y queda registrada como asistente.</p>
          <EnVivo {...vivo} />
        </div>
        {puedeCrear && <button className="boton primario" onClick={() => setCreando(true)}><CalendarPlus className="icono" aria-hidden />Nuevo evento</button>}
      </div>
      {error && <div className="aviso error" role="alert" style={{ marginBottom: '1rem' }}>{error}</div>}

      <div className="cifras">
        <Cifra icono={CalendarPlus} valor={eventos ? eventos.length : null} etiqueta="eventos" />
        <Cifra icono={Users} valor={eventos ? formatoNumero(asistentes) : null} etiqueta="asistencias" />
        <Cifra icono={UserPlus} valor={eventos ? formatoNumero(nuevos) : null} etiqueta="personas nuevas que llegaron por eventos" tono="ok"
          detalle={asistentes ? `${Math.round((100 * nuevos) / asistentes)}% de los asistentes eran nuevos` : undefined} />
      </div>

      <div className="seccion">
        {eventos == null ? <div className="tarjeta vacio">Cargando…</div> : eventos.length === 0 ? (
          <div className="tarjeta vacio">Todavía no hay eventos.{puedeCrear ? ' Crea el primero y proyecta o imprime su QR en la entrada.' : ''}</div>
        ) : (
          <div className="lista-eventos">
            {eventos.map((e) => (
              <article key={e.id} className={`tarjeta evento${e.activo ? '' : ' cerrado'}`}>
                <div className="evento-cabeza">
                  <div>
                    <h2>{e.nombre}</h2>
                    <p className="ayuda">{fechaEvento(e.fecha)}{e.lugar ? ` · ${e.lugar}` : ''}{e.localidad ? ` · ${e.localidad}` : ''}</p>
                    <p className="ayuda">Los nuevos quedan con <strong>{e.lider}</strong></p>
                  </div>
                  <span className={`estado ${e.activo ? 'activo' : 'inactivo'}`}>{e.activo ? 'Recibiendo' : 'Cerrado'}</span>
                </div>
                <div className="evento-cifras">
                  <span><strong>{formatoNumero(e.asistentes)}</strong> asistentes</span>
                  <span><strong>{formatoNumero(e.nuevos)}</strong> nuevos</span>
                </div>
                <div className="acciones">
                  {rol !== 'candidato' && e.activo && <button className="boton chico primario" onClick={() => setPuerta(e)}><UserCheck className="icono" aria-hidden />Registrar asistente</button>}
                  <button className="boton chico" onClick={() => setDetalle(e)} disabled={e.asistentes === 0}><BarChart3 className="icono" aria-hidden />Análisis</button>
                  {rol !== 'candidato' && <button className="boton chico" onClick={() => setQr(e)} disabled={!e.activo}><QrCode className="icono" aria-hidden />QR y enlace</button>}
                  {rol !== 'candidato' && <button className="boton chico" onClick={() => setLista(e)}><Users className="icono" aria-hidden />Asistentes</button>}
                  {puedeCrear && <button className="boton chico" onClick={() => alternar(e)}>{e.activo ? 'Cerrar' : 'Reabrir'}</button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {eventos && eventos.filter((e) => e.asistentes > 0).length > 1 && (
        <div className="seccion">
          <Plegable titulo="Comparar eventos" cuenta={`${eventos.filter((e) => e.asistentes > 0).length} eventos`}>
            <div className="envoltura-tabla">
              <table className="tabla compacta">
                <thead><tr><th>Evento</th><th className="num">Asistentes</th><th className="num">Nuevos</th><th className="num">Ya habían ido a otro</th><th className="num">Confirmados</th></tr></thead>
                <tbody>
                  {[...eventos].filter((e) => e.asistentes > 0).sort((a, b) => b.asistentes - a.asistentes).map((e) => {
                    const x = repitenPor.get(e.id);
                    return (
                      <tr key={e.id}>
                        <td><button className="enlace" onClick={() => setDetalle(e)}>{e.nombre}</button><small>{fechaEvento(e.fecha)}</small></td>
                        <td className="num">{formatoNumero(e.asistentes)}</td>
                        <td className="num">{formatoNumero(e.nuevos)}</td>
                        <td className="num">{formatoNumero(x?.repiten ?? 0)}</td>
                        <td className="num">{x ? `${pct(x.confirmados, e.asistentes)}%` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Plegable>
        </div>
      )}

      {creando && <Crear alCerrar={() => setCreando(false)} alCrear={async (id) => { setCreando(false); const l = await api.eventos(); setEventos(l); setQr(l.find((x) => x.id === id) ?? null); }} />}
      {qr && <VentanaQR e={qr} alCerrar={() => setQr(null)} />}
      {lista && <Asistentes e={lista} alCerrar={() => setLista(null)} />}
      {puerta && <RegistroPuerta e={puerta} alCerrar={() => { setPuerta(null); cargar(); }} />}
      {detalle && <Analisis e={detalle} filas={analitica.filter((f) => f.evento_id === detalle.id)} alCerrar={() => setDetalle(null)} />}
    </>
  );
}

function Crear({ alCerrar, alCrear }: { alCerrar: () => void; alCrear: (id: string) => void }) {
  const { api } = useSesion();
  const [lideres, setLideres] = useState<Lider[]>([]);
  const [localidades, setLocalidades] = useState<Localidad[]>([]);
  const [d, setD] = useState({ nombre: '', fecha: '', lugar: '', localidadId: '', liderId: '' });
  const [error, setError] = useState('');
  useEffect(() => {
    api.lideres().then((l) => { setLideres(l); if (l.length === 1) setD((x) => ({ ...x, liderId: l[0].id })); }).catch(() => {});
    api.localidades().then(setLocalidades).catch(() => {});
  }, [api]);
  const crear = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    try { alCrear(await api.crearEvento({ ...d, localidadId: d.localidadId ? Number(d.localidadId) : null })); } catch (err) { setError(mensajeError(err)); }
  };
  return (
    <Ventana titulo="Nuevo evento" icono={CalendarPlus} alCerrar={alCerrar}>
      <form className="formulario" onSubmit={crear}>
        <label className="campo"><span>Nombre</span><input type="text" placeholder="Reunión con líderes de Suba" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} autoFocus /></label>
        <div className="fila-campos">
          <label className="campo"><span>Fecha y hora</span><input type="datetime-local" value={d.fecha} onChange={(e) => setD({ ...d, fecha: e.target.value })} /></label>
          <label className="campo"><span>Localidad <span className="opcional">(opcional)</span></span>
            <select value={d.localidadId} onChange={(e) => setD({ ...d, localidadId: e.target.value })}>
              <option value="">—</option>{localidades.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
            </select>
          </label>
        </div>
        <label className="campo"><span>Lugar <span className="opcional">(opcional)</span></span><input type="text" placeholder="Salón comunal, dirección…" value={d.lugar} onChange={(e) => setD({ ...d, lugar: e.target.value })} /></label>
        <label className="campo"><span>Las personas nuevas quedan con el líder</span>
          <select value={d.liderId} onChange={(e) => setD({ ...d, liderId: e.target.value })}>
            <option value="">Elige un líder</option>{lideres.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
          </select>
        </label>
        {error && <div className="aviso error" role="alert">{error}</div>}
        <div className="acciones" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="boton" onClick={alCerrar}>Cancelar</button>
          <button className="boton primario">Crear y ver el QR</button>
        </div>
      </form>
    </Ventana>
  );
}

function VentanaQR({ e, alCerrar }: { e: Evento; alCerrar: () => void }) {
  const url = urlEvento(e.token);
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => { try { await navigator.clipboard.writeText(url); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { /* */ } };
  const descargar = async () => {
    const datos = await QRCode.toDataURL(url, { width: 1200, margin: 2, errorCorrectionLevel: 'M' });
    const a = document.createElement('a');
    a.href = datos; a.download = `QR_${e.nombre.replace(/[^\p{L}\p{N}]+/gu, '_')}.png`; a.click();
  };
  return (
    <Ventana titulo={e.nombre} icono={QrCode} alCerrar={alCerrar}>
      <p className="ayuda">Proyéctalo o imprímelo en la entrada. Cada persona lo escanea con la cámara del celular y llena sus datos en un minuto.</p>
      <div className="qr-evento"><QR texto={url} /></div>
      <div className="caja-enlace">{url}</div>
      <div className="acciones" style={{ marginTop: '0.75rem' }}>
        <button className="boton chico" onClick={copiar}><Copy className="icono" aria-hidden />{copiado ? 'Copiado' : 'Copiar enlace'}</button>
        <button className="boton chico" onClick={descargar}><Download className="icono" aria-hidden />Descargar QR</button>
        <a className="boton chico" href={url} target="_blank" rel="noreferrer"><ExternalLink className="icono" aria-hidden />Abrir formulario</a>
      </div>
    </Ventana>
  );
}

function Asistentes({ e, alCerrar }: { e: Evento; alCerrar: () => void }) {
  const { api } = useSesion();
  const [filas, setFilas] = useState<Asistente[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api.asistentes(e.id).then(setFilas).catch((err) => setError(mensajeError(err))); }, [api, e.id]);
  const exportar = async () => {
    if (!filas) return;
    try {
      await api.registrarExportacion('asistentes_evento', filas.length, { evento: e.nombre });
      await descargarConfidencial(`Asistentes_${e.nombre.replace(/[^\p{L}\p{N}]+/gu, '_')}_${fechaArchivo()}.xlsx`, [{ nombre: 'Asistentes', filas: [
        ['Nombres', 'Apellidos', 'Celular', 'Líder', 'Nuevo', 'Llegó'],
        ...filas.map((f) => [f.nombres, f.apellidos, f.telefono, f.lider, f.nueva ? 'Sí' : 'No', new Date(f.en).toLocaleString('es-CO')]),
      ] }]);
    } catch (err) { setError(mensajeError(err)); }
  };
  return (
    <Ventana titulo={`Asistentes · ${e.nombre}`} icono={Users} alCerrar={alCerrar}>
      {error && <div className="aviso error" role="alert">{error}</div>}
      {filas == null ? <p className="ayuda">Cargando…</p> : filas.length === 0 ? <p className="ayuda">Todavía no ha llegado nadie (o los asistentes son de líderes que no ves).</p> : (
        <>
          <p className="ayuda">{filas.length} asistentes · {filas.filter((f) => f.nueva).length} nuevos <button className="enlace" onClick={exportar}>Exportar a Excel</button></p>
          <ul className="titular-datos" style={{ maxHeight: 360, overflowY: 'auto' }}>
            {filas.map((f) => (
              <li key={f.persona_id}><strong>{f.nombres} {f.apellidos}</strong>{f.nueva && <span className="chip-compromiso confirmado" style={{ marginLeft: 6 }}>Nuevo</span>}
                <span className="ayuda"> · {f.telefono ?? 'sin celular'} · {f.lider}</span></li>
            ))}
          </ul>
        </>
      )}
    </Ventana>
  );
}

// ── Registro en la entrada ────────────────────────────────────────────
const NUEVA = { nombres: '', apellidos: '', telefono: '', sexo: '' as Sexo | '', edad: '', acepta: false };
const MENSAJE_PUERTA: Record<Exclude<ResultadoPuerta, 'faltan_datos'>, string> = {
  marcada: 'ya estaba en la base: quedó marcada su asistencia.',
  ya_estaba: 'ya tenía la asistencia marcada en este evento.',
  nueva: 'quedó registrada y marcada como asistente nueva.',
};

function RegistroPuerta({ e, alCerrar }: { e: Evento; alCerrar: () => void }) {
  const { api } = useSesion();
  const [cedula, setCedula] = useState('');
  const [nueva, setNueva] = useState<typeof NUEVA | null>(null);
  const [barrio, setBarrio] = useState<Barrio | null>(null);
  const [localidades, setLocalidades] = useState<Localidad[]>([]);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [cuenta, setCuenta] = useState(0);
  useEffect(() => { api.localidades().then(setLocalidades).catch(() => {}); }, [api]);

  const siguiente = (texto: string) => {
    setAviso(texto); setCedula(''); setNueva(null); setBarrio(null); setCuenta((n) => n + 1);
    setTimeout(() => document.getElementById('cedula-puerta')?.focus(), 0);
  };
  const enviar = async (ev: FormEvent) => {
    ev.preventDefault(); setError(''); setAviso('');
    if (soloDigitos(cedula).length < 5) return setError('Revisa la cédula: solo números, entre 5 y 10 dígitos.');
    if (nueva) {
      if (!nueva.nombres.trim()) return setError('Escribe el nombre.');
      if (!/^3\d{9}$/.test(nueva.telefono)) return setError('El celular debe tener 10 dígitos y empezar por 3.');
      if (!nueva.sexo) return setError('Elige una opción en sexo.');
      if (!(Number(nueva.edad) >= 18)) return setError('Escribe la edad (debe ser mayor de edad).');
      if (!nueva.acepta) return setError('Sin la autorización de datos no se puede registrar.');
    }
    setEnviando(true);
    try {
      const r = await api.registrarAsistenciaPuerta(e.id, nueva ? { cedula: soloDigitos(cedula), ...nueva, barrioId: barrio?.id ?? null } : { cedula: soloDigitos(cedula) });
      if (r === 'faltan_datos') setNueva({ ...NUEVA });
      else siguiente(`La cédula ${soloDigitos(cedula)} ${MENSAJE_PUERTA[r]}`);
    } catch (err) { setError(mensajeError(err)); } finally { setEnviando(false); }
  };
  const poner = <K extends keyof typeof NUEVA>(k: K, v: (typeof NUEVA)[K]) => setNueva((x) => x && { ...x, [k]: v });

  return (
    <Ventana titulo={`Registrar asistente · ${e.nombre}`} icono={UserCheck} alCerrar={alCerrar}>
      <p className="ayuda">Para quien no escanea el QR. Si la persona ya está en la base, basta con la cédula.{cuenta > 0 && <> · <strong>{cuenta}</strong> registradas ahora</>}</p>
      {aviso && <div className="aviso ok" role="status">{aviso}</div>}
      <form className="formulario" onSubmit={enviar} noValidate>
        <label className="campo"><span>Cédula</span>
          <input id="cedula-puerta" type="text" inputMode="numeric" autoComplete="off" autoFocus value={cedula}
            onChange={(ev) => { setCedula(soloDigitos(ev.target.value).slice(0, 10)); if (nueva) setNueva(null); }} />
        </label>
        {nueva && (
          <>
            <div className="aviso info"><p>Es una persona nueva: completa sus datos. Quedará con el líder <strong>{e.lider}</strong>.</p></div>
            <div className="fila-campos">
              <label className="campo"><span>Nombres</span><input type="text" autoComplete="off" value={nueva.nombres} onChange={(ev) => poner('nombres', ev.target.value)} /></label>
              <label className="campo"><span>Apellidos</span><input type="text" autoComplete="off" value={nueva.apellidos} onChange={(ev) => poner('apellidos', ev.target.value)} /></label>
            </div>
            <div className="fila-campos">
              <label className="campo"><span>Celular</span><input type="tel" inputMode="tel" value={nueva.telefono} onChange={(ev) => poner('telefono', soloDigitos(ev.target.value).slice(0, 10))} /></label>
              <label className="campo" style={{ maxWidth: 140 }}><span>Edad</span><input type="number" inputMode="numeric" min={18} max={120} value={nueva.edad} onChange={(ev) => poner('edad', ev.target.value)} /></label>
            </div>
            <div className="campo">
              <span id="sexo-puerta">Sexo</span>
              <div className="segmentos" role="group" aria-labelledby="sexo-puerta">
                {(Object.keys(SEXOS) as Sexo[]).map((x) => <button type="button" key={x} className="opcion" aria-pressed={nueva.sexo === x} onClick={() => poner('sexo', x)}>{SEXOS[x]}</button>)}
              </div>
            </div>
            <SelectorBarrio localidades={localidades} elegido={barrio} onElegir={setBarrio} />
            <label className="casilla">
              <input type="checkbox" checked={nueva.acepta} onChange={(ev) => poner('acepta', ev.target.checked)} />
              <span>{AVISO_TEXTO}</span>
            </label>
          </>
        )}
        {error && <div className="aviso error" role="alert">{error}</div>}
        <div className="acciones" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="boton" onClick={alCerrar}>Terminar</button>
          <button className="boton primario" disabled={enviando}>{enviando ? 'Guardando…' : nueva ? 'Registrar y marcar asistencia' : 'Marcar asistencia'}</button>
        </div>
      </form>
    </Ventana>
  );
}

// ── Análisis de un evento ─────────────────────────────────────────────
const RANGOS = ['18-24', '25-34', '35-44', '45-54', '55-64', '65+'];

function Analisis({ e, filas, alCerrar }: { e: Evento; filas: FilaAnaliticaEvento[]; alCerrar: () => void }) {
  const d = useMemo(() => {
    const suma = (f: (x: FilaAnaliticaEvento) => boolean) => filas.filter(f).reduce((a, x) => a + x.personas, 0);
    const agrupar = (clave: (x: FilaAnaliticaEvento) => string | null) => {
      const m = new Map<string, number>();
      for (const x of filas) { const k = clave(x); if (k != null) m.set(k, (m.get(k) ?? 0) + x.personas); }
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    const total = suma(() => true);
    const conSexo = suma((x) => x.sexo === 'femenino' || x.sexo === 'masculino');
    const horas = agrupar((x) => String(x.hora)).sort((a, b) => Number(a[0]) - Number(b[0]));
    return {
      total, nuevos: suma((x) => x.nueva), repiten: suma((x) => x.repite), puerta: suma((x) => x.canal === 'puerta'),
      mujeres: conSexo ? pct(suma((x) => x.sexo === 'femenino'), conSexo) : null,
      edades: RANGOS.map((r) => [r, suma((x) => x.rango_edad === r)] as const),
      barrios: agrupar((x) => x.barrio && (x.localidad_barrio ? `${x.barrio} (${x.localidad_barrio})` : x.barrio)),
      sinBarrio: suma((x) => !x.barrio),
      horas: horas.map(([h, n]) => [`${Number(h) % 12 || 12} ${Number(h) < 12 ? 'a. m.' : 'p. m.'}`, n] as const),
      compromiso: agrupar((x) => COMPROMISOS[x.compromiso]),
    };
  }, [filas]);
  const barras = (xs: readonly (readonly [string, number])[]) => xs.map(([nombre, n]) => ({ nombre, valores: [n] }));

  return (
    <Ventana titulo={`Análisis · ${e.nombre}`} icono={BarChart3} alCerrar={alCerrar}>
      <p className="ayuda">{fechaEvento(e.fecha)}{e.lugar ? ` · ${e.lugar}` : ''}. Solo cifras: sin nombres ni datos de contacto.</p>
      <div className="cifras analisis-evento">
        <Cifra icono={Users} valor={formatoNumero(d.total)} etiqueta="asistentes" detalle={d.puerta ? `${d.puerta} registrados en la entrada` : 'todos por el QR'} />
        <Cifra icono={UserPlus} valor={formatoNumero(d.nuevos)} etiqueta="nuevos" detalle={`${pct(d.nuevos, d.total)}% de los asistentes`} tono="ok" />
        <Cifra icono={CalendarPlus} valor={formatoNumero(d.repiten)} etiqueta="ya habían ido a otro evento" />
        <Cifra icono={Users} valor={d.mujeres == null ? '—' : `${d.mujeres}%`} etiqueta="mujeres" />
      </div>
      <h3>Edades</h3>
      <BarrasH filas={barras(d.edades)} />
      <h3>De qué barrios vienen</h3>
      <BarrasH limite={8} filas={barras(d.barrios)} vacio="Nadie tiene el barrio anotado todavía." />
      {d.sinBarrio > 0 && d.barrios.length > 0 && <p className="ayuda">{formatoNumero(d.sinBarrio)} sin barrio anotado.</p>}
      <h3>Hora de llegada</h3>
      <BarrasH filas={barras(d.horas)} />
      <h3>Cómo van hoy los asistentes</h3>
      <BarrasH filas={barras(d.compromiso)} />
    </Ventana>
  );
}
