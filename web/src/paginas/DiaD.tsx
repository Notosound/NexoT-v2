// Día D en vivo: solo lo que el equipo sí puede reportar el día de la elección.
// Testigos que llegaron a su mesa, incidencias en los puestos, avance del E14
// y a quién ya le recordó su líder que vote. Nadie puede saber quién votó.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BellRing, Bus, CheckCircle2, Copy, Download, FileCheck2, MessageCircle, ShieldCheck, Siren } from 'lucide-react';
import { useSesion } from '../lib/sesion';
import { useEnVivo } from '../lib/enVivo';
import {
  TIPOS_INCIDENCIA, type DiaDFila, type Eleccion, type Incidencia, type Localidad, type LocalidadE14, type NuevaIncidencia,
  type PersonaFila, type Puesto, type PuestoDiaD, type Testigo, type TipoIncidencia,
} from '../lib/tipos';
import { formatoNumero, mensajeError } from '../lib/utilidades';
import { descargarConfidencial, fechaArchivo } from '../lib/excel';
import EnVivo from '../componentes/EnVivo';
import SelectorPuesto from '../componentes/SelectorPuesto';
import { BarrasH, SERIES } from '../componentes/Graficos';
import { Cifra, Plegable, QueEs, Ventana, pct } from '../componentes/Piezas';
import { enlaceWhatsApp } from './Seguimiento';

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
export const urlTestigo = (token: string) => `${window.location.origin}/t/${token}`;

type Color = 'rojo' | 'amarillo' | 'gris' | 'verde';
// Rojo: incidencia grave abierta, o tenía testigos y ninguno ha llegado.
// Amarillo: incidencias abiertas o testigos por llegar. Gris: sin testigo asignado.
function semaforo(p: PuestoDiaD): { color: Color; motivo: string } {
  if (p.incidencias_graves > 0) return { color: 'rojo', motivo: p.incidencias_graves === 1 ? 'Incidencia grave' : `${p.incidencias_graves} incidencias graves` };
  if (p.testigos > 0 && p.llegaron === 0) return { color: 'rojo', motivo: 'Ningún testigo ha llegado' };
  if (p.incidencias_abiertas > 0) return { color: 'amarillo', motivo: p.incidencias_abiertas === 1 ? 'Incidencia abierta' : `${p.incidencias_abiertas} incidencias abiertas` };
  if (p.testigos === 0) return { color: 'gris', motivo: 'Sin testigo asignado' };
  if (p.llegaron < p.testigos) return { color: 'amarillo', motivo: `Faltan ${p.testigos - p.llegaron} testigos por llegar` };
  return { color: 'verde', motivo: 'Testigos en su mesa' };
}
const ORDEN: Record<Color, number> = { rojo: 0, amarillo: 1, gris: 2, verde: 3 };

export default function DiaD() {
  const { api, sesion } = useSesion();
  const rol = sesion!.perfil!.rol;
  const gestiona = rol === 'admin' || rol === 'coordinador';
  const ve = gestiona || rol === 'candidato';
  const marca = rol !== 'candidato';
  const [elecciones, setElecciones] = useState<Eleccion[] | null>(null);
  const [eleccionId, setEleccionId] = useState('');
  const [filas, setFilas] = useState<DiaDFila[]>([]);
  const [puestos, setPuestos] = useState<PuestoDiaD[]>([]);
  const [incidencias, setIncidencias] = useState<Incidencia[]>([]);
  const [testigos, setTestigos] = useState<Testigo[]>([]);
  const [e14, setE14] = useState<LocalidadE14[]>([]);
  const [recordados, setRecordados] = useState<Set<string>>(new Set());
  const [reportando, setReportando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.elecciones().then((es) => { setElecciones(es); setEleccionId((x) => x || es[0]?.id || ''); }).catch((e) => setError(mensajeError(e)));
  }, [api]);

  const vivo = useEnVivo(async () => {
    if (!eleccionId) return;
    const [d, p, i, t, r, res] = await Promise.all([
      api.diaD(eleccionId),
      ve ? api.puestosDiaD(eleccionId) : Promise.resolve([]),
      ve ? api.incidencias(eleccionId) : Promise.resolve([]),
      gestiona ? api.testigos(eleccionId) : Promise.resolve([]),
      marca ? api.recordados(eleccionId) : Promise.resolve(new Set<string>()),
      ve ? api.resultadosE14(eleccionId).catch(() => ({ localidades: [] as LocalidadE14[] })) : Promise.resolve({ localidades: [] as LocalidadE14[] }),
    ]);
    setFilas(d); setPuestos(p); setIncidencias(i); setTestigos(t); setRecordados(r); setE14(res.localidades);
  }, ['registros', 'e14']);
  useEffect(() => { vivo.recargar(); }, [eleccionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const tot = useMemo(() => {
    const t = puestos.reduce((a, p) => ({ testigos: a.testigos + p.testigos, llegaron: a.llegaron + p.llegaron }), { testigos: 0, llegaron: 0 });
    const r = filas.reduce((a, f) => ({ n: a.n + f.personas, r: a.r + f.recordados }), { n: 0, r: 0 });
    const e = e14.reduce((a, l) => ({ mesas: a.mesas + l.mesas, verif: a.verif + l.mesas_verificadas }), { mesas: 0, verif: 0 });
    const abiertas = incidencias.filter((i) => !i.resuelta_en);
    return { ...t, ...r, ...e, abiertas: abiertas.length, graves: abiertas.filter((i) => i.grave).length };
  }, [puestos, filas, e14, incidencias]);

  const semaforos = useMemo(() => puestos.map((p) => ({ ...p, ...semaforo(p) }))
    .sort((a, b) => ORDEN[a.color] - ORDEN[b.color] || b.inscritos - a.inscritos), [puestos]);
  const cuenta = (c: Color) => semaforos.filter((s) => s.color === c).length;

  const resolver = async (i: Incidencia, resuelta: boolean) => {
    try { await api.resolverIncidencia(i.id, resuelta); vivo.recargar(); } catch (e) { setError(mensajeError(e)); }
  };
  const marcarLlegada = async (t: Testigo, llego: boolean) => {
    try { await api.marcarLlegadaTestigo(t.id, llego); vivo.recargar(); } catch (e) { setError(mensajeError(e)); }
  };

  if (elecciones && elecciones.length === 0) {
    return <><h1>Día D</h1><div className="tarjeta vacio">Primero crea la elección en E14 → Elecciones.</div></>;
  }

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Día D</h1>
          <p className="subtitulo">El día de la elección, en vivo: testigos en su mesa, incidencias, E14 y recordatorios.</p>
          <EnVivo {...vivo} />
        </div>
        <div className="acciones">
          {elecciones && elecciones.length > 1 && (
            <label className="campo" style={{ minWidth: 220 }}><span>Elección</span>
              <select value={eleccionId} onChange={(e) => setEleccionId(e.target.value)}>
                {elecciones.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </label>
          )}
          {marca && eleccionId && <button className="boton primario" onClick={() => setReportando(true)}><Siren className="icono" aria-hidden />Reportar incidencia</button>}
        </div>
      </div>
      {error && <div className="aviso error" role="alert" style={{ marginBottom: '1rem' }}>{error}</div>}

      <div className="cifras">
        {ve && <Cifra icono={ShieldCheck} valor={tot.testigos ? `${tot.llegaron} de ${tot.testigos}` : '—'} etiqueta="testigos en su mesa"
          tono={tot.testigos && tot.llegaron === tot.testigos ? 'ok' : undefined} detalle={tot.testigos ? `${pct(tot.llegaron, tot.testigos)}% ya llegó` : 'asígnalos en Testigos'} />}
        {ve && <Cifra icono={AlertTriangle} valor={tot.abiertas} etiqueta="incidencias abiertas" tono={tot.graves ? 'aviso' : undefined}
          detalle={tot.graves ? `${tot.graves} ${tot.graves === 1 ? 'grave' : 'graves'}` : `${incidencias.length - tot.abiertas} resueltas`} />}
        {ve && <Cifra icono={FileCheck2} valor={tot.mesas ? `${pct(tot.verif, tot.mesas)}%` : '—'} etiqueta="mesas con E14 verificado" detalle={tot.mesas ? `${formatoNumero(tot.verif)} de ${formatoNumero(tot.mesas)} mesas` : undefined} />}
        <Cifra icono={BellRing} valor={tot.n ? `${pct(tot.r, tot.n)}%` : '—'} etiqueta={rol === 'lider' ? 'de tu gente ya tiene su recordatorio' : 'ya recibió su recordatorio'}
          detalle={`${formatoNumero(tot.r)} de ${formatoNumero(tot.n)} simpatizantes`} />
      </div>

      {ve && (
        <div className="graficos seccion">
          <div className="tarjeta">
            <div className="tarjeta-titulo">
              <h2>Semáforo por puesto <QueEs>Rojo: hay una incidencia grave o ningún testigo del puesto ha llegado. Amarillo: incidencias abiertas o testigos por llegar. Verde: los testigos están en su mesa. Gris: no tiene testigo asignado. Primero los puestos con más inscritos.</QueEs></h2>
              <small>{cuenta('rojo')} en rojo · {cuenta('amarillo')} en amarillo · {cuenta('verde')} en verde · {cuenta('gris')} sin testigo</small>
            </div>
            {semaforos.length === 0 ? <p className="ayuda">Todavía no hay puestos con inscritos o testigos.</p> : (
              <ul className="lista-semaforo">
                {semaforos.slice(0, 10).map((s) => (
                  <li key={s.puesto_id}>
                    <span className={`punto-semaforo ${s.color}`} aria-label={s.color} />
                    <div><strong>{s.puesto}</strong><small>{s.localidad} · {formatoNumero(s.inscritos)} inscritos</small></div>
                    <span className="ayuda">{s.motivo}</span>
                  </li>
                ))}
              </ul>
            )}
            {semaforos.length > 10 && <p className="ayuda">Y {semaforos.length - 10} puestos más, en la tabla de abajo.</p>}
          </div>

          <div className="tarjeta">
            <div className="tarjeta-titulo"><h2>Incidencias</h2><small>{tot.abiertas ? 'las abiertas primero' : 'todo en orden'}</small></div>
            {incidencias.length === 0 ? <p className="ayuda">Nadie ha reportado incidencias.</p> : (
              <ul className="lista-incidencias">
                {[...incidencias].sort((a, b) => Number(!!a.resuelta_en) - Number(!!b.resuelta_en) || Number(b.grave) - Number(a.grave) || b.en.localeCompare(a.en)).slice(0, 8).map((i) => (
                  <li key={i.id} className={i.resuelta_en ? 'resuelta' : i.grave ? 'grave' : ''}>
                    <div>
                      <strong>{TIPOS_INCIDENCIA[i.tipo]}</strong>{i.grave && !i.resuelta_en && <span className="estado inactivo" style={{ marginLeft: 6 }}>Grave</span>}
                      <small>{i.puesto}{i.mesa ? ` · mesa ${i.mesa}` : ''} · {hora(i.en)}{i.de_testigo ? ' · lo reportó el testigo' : ''}{i.resuelta_en ? ` · resuelta ${hora(i.resuelta_en)}` : ''}</small>
                      {i.detalle && <p>{i.detalle}</p>}
                    </div>
                    {gestiona && (i.resuelta_en
                      ? <button className="enlace" onClick={() => resolver(i, false)}>Reabrir</button>
                      : <button className="boton chico" onClick={() => resolver(i, true)}><CheckCircle2 className="icono" aria-hidden />Resuelta</button>)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {e14.length > 0 && (
            <div className="tarjeta">
              <div className="tarjeta-titulo"><h2>Avance del E14</h2><small><Link to="/e14" className="enlace">Ver resultados</Link></small></div>
              <BarrasH limite={8} series={[{ nombre: 'Con E14 verificado', color: SERIES[0] }, { nombre: 'Pendientes', color: 'var(--borde-fuerte)' }]}
                filas={[...e14].sort((a, b) => (b.mesas - b.mesas_verificadas) - (a.mesas - a.mesas_verificadas))
                  .map((l) => ({ nombre: l.localidad, valores: [l.mesas_verificadas, l.mesas - l.mesas_verificadas], detalle: `${l.mesas_verificadas} de ${l.mesas} mesas · ${formatoNumero(l.esperados)} inscritos` }))} />
            </div>
          )}

          {filas.length > 0 && (
            <div className="tarjeta">
              <div className="tarjeta-titulo"><h2>Recordatorios por líder</h2><small>primero a quien más le falta</small></div>
              <BarrasH limite={8} series={[{ nombre: 'Ya les recordó', color: SERIES[2] }, { nombre: 'Falta', color: 'var(--borde-fuerte)' }]}
                filas={agrupar(filas, (f) => f.lider)} />
            </div>
          )}
        </div>
      )}

      <div className="seccion" style={{ display: 'grid', gap: '0.75rem' }}>
        {gestiona && <ListaTestigos testigos={testigos} alMarcar={marcarLlegada} />}
        {ve && semaforos.length > 10 && (
          <Plegable titulo="Todos los puestos" cuenta={`${semaforos.length} puestos`}>
            <div className="envoltura-tabla">
              <table className="tabla compacta">
                <thead><tr><th>Puesto</th><th className="num">Inscritos</th><th className="num">Testigos</th><th className="num">Incidencias</th><th>Estado</th></tr></thead>
                <tbody>
                  {semaforos.map((s) => (
                    <tr key={s.puesto_id}>
                      <td><span className={`punto-semaforo ${s.color}`} aria-hidden /> {s.puesto}<small>{s.localidad}</small></td>
                      <td className="num">{formatoNumero(s.inscritos)}</td>
                      <td className="num">{s.testigos ? `${s.llegaron}/${s.testigos}` : '—'}</td>
                      <td className="num">{s.incidencias_abiertas || '—'}</td>
                      <td>{s.motivo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Plegable>
        )}
        {marca && <Recordatorios eleccionId={eleccionId} rol={rol} recordados={recordados} setRecordados={setRecordados} alCambiar={vivo.recargar} />}
        {marca && <Transporte />}
      </div>

      {reportando && <ReportarIncidencia eleccionId={eleccionId} alCerrar={() => setReportando(false)} alReportar={() => { setReportando(false); vivo.recargar(); }} />}
    </>
  );
}

function agrupar(filas: DiaDFila[], clave: (f: DiaDFila) => string) {
  const m = new Map<string, { n: number; r: number }>();
  for (const f of filas) { const k = clave(f); const x = m.get(k) ?? { n: 0, r: 0 }; x.n += f.personas; x.r += f.recordados; m.set(k, x); }
  return [...m.entries()].sort((a, b) => (b[1].n - b[1].r) - (a[1].n - a[1].r))
    .map(([nombre, x]) => ({ nombre, valores: [x.r, x.n - x.r], detalle: `${pct(x.r, x.n)}% ya tiene su recordatorio · faltan ${x.n - x.r}` }));
}

// ── Testigos: quién llegó y su enlace personal ──────────────────────────
function ListaTestigos({ testigos, alMarcar }: { testigos: Testigo[]; alMarcar: (t: Testigo, llego: boolean) => void }) {
  const [copiado, setCopiado] = useState<number | null>(null);
  const llegaron = testigos.filter((t) => t.llego_en).length;
  const copiar = async (t: Testigo) => {
    try { await navigator.clipboard.writeText(urlTestigo(t.token)); setCopiado(t.id); setTimeout(() => setCopiado(null), 2000); } catch { /* */ }
  };
  const orden = [...testigos].sort((a, b) => Number(!!a.llego_en) - Number(!!b.llego_en) || a.puesto.localeCompare(b.puesto));
  return (
    <Plegable titulo="Testigos" cuenta={testigos.length ? `${llegaron} de ${testigos.length} llegaron` : 'ninguno asignado'}>
      {testigos.length === 0 ? <p className="ayuda">No hay testigos para esta elección. Se asignan en <Link to="/testigos" className="enlace">Testigos</Link>.</p> : (
        <>
          <p className="ayuda">Mándale a cada testigo su enlace. Desde ahí marca “Ya llegué” y reporta incidencias sin necesidad de cuenta. Si te avisa por teléfono, márcalo aquí.</p>
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {orden.map((t) => {
              const wa = enlaceWhatsApp(t.telefono, `Hola ${t.nombres}, este es tu enlace de testigo para hoy. Cuando llegues a tu mesa, ábrelo y toca "Ya llegué". Si pasa algo, repórtalo desde ahí: ${urlTestigo(t.token)}`);
              return (
                <div key={t.id} className={`voto-fila${t.llego_en ? ' ya' : ''}`}>
                  <div>
                    <strong>{t.nombres} {t.apellidos}</strong>
                    <small>{t.puesto}{t.mesas.length ? ` · mesas ${t.mesas.join(', ')}` : ' · todo el puesto'}{t.telefono ? ` · ${t.telefono}` : ''}{t.llego_en ? ` · llegó ${hora(t.llego_en)}` : ''}</small>
                  </div>
                  <div className="acciones">
                    {wa && <a className="boton chico" href={wa} target="_blank" rel="noreferrer"><MessageCircle className="icono" aria-hidden />Enviar enlace</a>}
                    <button className="boton chico" onClick={() => copiar(t)}><Copy className="icono" aria-hidden />{copiado === t.id ? 'Copiado' : 'Copiar'}</button>
                    <button className={`boton chico${t.llego_en ? ' votado' : ''}`} aria-pressed={!!t.llego_en} onClick={() => alMarcar(t, !t.llego_en)}>
                      <CheckCircle2 className="icono" aria-hidden />{t.llego_en ? 'Llegó' : 'Marcar que llegó'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Plegable>
  );
}

// ── Recordatorios: el líder avisa a su gente y lo deja anotado ─────────
function Recordatorios({ eleccionId, rol, recordados, setRecordados, alCambiar }: {
  eleccionId: string; rol: string; recordados: Set<string>; setRecordados: (f: (s: Set<string>) => Set<string>) => void; alCambiar: () => void;
}) {
  const { api } = useSesion();
  const [personas, setPersonas] = useState<PersonaFila[] | null>(null);
  const [total, setTotal] = useState(0);
  const [ver, setVer] = useState<'faltan' | 'listos' | 'todos'>('faltan');
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');

  const cargar = useCallback(async (desde = 0) => {
    try {
      const r = await api.personas({ texto, estado: '', desde });
      setPersonas((p) => (desde === 0 ? r.filas : [...(p ?? []), ...r.filas]));
      setTotal(r.total);
    } catch (e) { setError(mensajeError(e)); }
  }, [api, texto]);
  useEffect(() => { const t = setTimeout(() => cargar(0), 250); return () => clearTimeout(t); }, [cargar]);

  const marcar = async (p: PersonaFila, si: boolean) => {
    setError('');
    setRecordados((s) => { const n = new Set(s); if (si) n.add(p.id); else n.delete(p.id); return n; });
    try { await api.marcarRecordado(eleccionId, p.id, si); alCambiar(); }
    catch (e) {
      setError(mensajeError(e));
      setRecordados((s) => { const n = new Set(s); if (si) n.delete(p.id); else n.add(p.id); return n; });
    }
  };
  const visibles = (personas ?? [])
    .filter((p) => ver === 'todos' || (ver === 'listos' ? recordados.has(p.id) : !recordados.has(p.id)))
    .sort((a, b) => Number(b.compromiso === 'confirmado') - Number(a.compromiso === 'confirmado'));

  return (
    <Plegable titulo={rol === 'lider' ? 'Recordarle a mi gente' : 'Recordatorios'} cuenta={`${total} personas`} abierto={rol === 'lider'}>
      {error && <div className="aviso error" role="alert">{error}</div>}
      <p className="ayuda">Escríbele a cada persona que hoy es el día. Al tocar “Recordar” se abre WhatsApp con el mensaje listo y queda anotado.</p>
      <div className="segmentos" role="group" aria-label="Qué personas ver" style={{ marginBottom: '0.75rem' }}>
        {([['faltan', 'Faltan'], ['listos', 'Ya les recordé'], ['todos', 'Todos']] as const).map(([k, n]) => (
          <button key={k} type="button" className="opcion" aria-pressed={ver === k} onClick={() => setVer(k)}>{n}</button>
        ))}
      </div>
      <div className="filtros"><input type="search" placeholder="Buscar por nombre o cédula" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar" /></div>
      {personas == null ? <p className="vacio">Cargando…</p> : (
        <div style={{ display: 'grid', gap: '0.5rem' }}>
          {visibles.map((p) => {
            const ya = recordados.has(p.id);
            const wa = enlaceWhatsApp(p.telefono, `¡Hola ${p.nombres}! Hoy es el día: no olvides votar. Tu puesto: ${p.puesto ?? 'consulta en la Registraduría'}${p.mesa ? `, mesa ${p.mesa}` : ''}. ¡Contamos contigo!`);
            return (
              <div key={p.id} className={`voto-fila${ya ? ' ya' : ''}`}>
                <div>
                  <strong>{p.nombres} {p.apellidos}</strong>{p.compromiso === 'confirmado' && <span className="chip-compromiso confirmado" style={{ marginLeft: 6 }}>Confirmado</span>}
                  <small>{p.puesto ?? 'Sin puesto'}{p.mesa ? ` · mesa ${p.mesa}` : ''}{p.telefono ? ` · ${p.telefono}` : ''}{rol !== 'lider' && p.lider ? ` · ${p.lider}` : ''}</small>
                </div>
                <div className="acciones">
                  {!ya && wa && <a className="boton chico" href={wa} target="_blank" rel="noreferrer" onClick={() => marcar(p, true)}><MessageCircle className="icono" aria-hidden />Recordar</a>}
                  <button type="button" className={`boton chico${ya ? ' votado' : ''}`} aria-pressed={ya} onClick={() => marcar(p, !ya)}>
                    <CheckCircle2 className="icono" aria-hidden />{ya ? 'Ya le recordé' : 'Marcar como recordado'}
                  </button>
                </div>
              </div>
            );
          })}
          {visibles.length === 0 && <p className="vacio">{ver === 'faltan' ? '¡Ya le recordaste a todos en esta lista!' : 'Nadie en esta lista.'}</p>}
          {personas.length < total && <button className="boton bloque" onClick={() => cargar(personas.length)}>Ver más ({total - personas.length})</button>}
        </div>
      )}
    </Plegable>
  );
}

// ── Reportar una incidencia desde el panel ─────────────────────────────
function ReportarIncidencia({ eleccionId, alCerrar, alReportar }: { eleccionId: string; alCerrar: () => void; alReportar: () => void }) {
  const { api } = useSesion();
  const [localidades, setLocalidades] = useState<Localidad[]>([]);
  const [localidadId, setLocalidadId] = useState<number | null>(null);
  const [puesto, setPuesto] = useState<Puesto | null>(null);
  const [d, setD] = useState<Omit<NuevaIncidencia, 'puestoId'>>({ mesa: null, tipo: '', grave: false, detalle: '' });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { api.localidades().then(setLocalidades).catch(() => {}); }, [api]);
  const enviar = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (!puesto) return setError('Elige el puesto.');
    if (!d.tipo) return setError('Elige qué pasó.');
    setEnviando(true);
    try { await api.reportarIncidencia(eleccionId, { ...d, puestoId: puesto.id }); alReportar(); }
    catch (err) { setError(mensajeError(err)); } finally { setEnviando(false); }
  };
  return (
    <Ventana titulo="Reportar incidencia" icono={Siren} alCerrar={alCerrar}>
      <form className="formulario" onSubmit={enviar} noValidate>
        <label className="campo"><span>Localidad</span>
          <select value={localidadId ?? ''} onChange={(e) => { setLocalidadId(e.target.value ? Number(e.target.value) : null); setPuesto(null); }}>
            <option value="">Elige…</option>{localidades.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
          </select>
        </label>
        {localidadId && <SelectorPuesto localidadId={localidadId} elegido={puesto} onElegir={setPuesto} etiqueta="Puesto" />}
        <FormIncidencia d={d} setD={setD} mesasTotal={puesto?.mesas_total ?? null} />
        {error && <div className="aviso error" role="alert">{error}</div>}
        <div className="acciones" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="boton" onClick={alCerrar}>Cancelar</button>
          <button className="boton primario" disabled={enviando}>{enviando ? 'Enviando…' : 'Reportar'}</button>
        </div>
      </form>
    </Ventana>
  );
}

// Campos comunes (panel y página del testigo)
export function FormIncidencia({ d, setD, mesasTotal }: {
  d: Omit<NuevaIncidencia, 'puestoId'>; setD: (d: Omit<NuevaIncidencia, 'puestoId'>) => void; mesasTotal: number | null;
}) {
  return (
    <>
      <label className="campo"><span>¿Qué pasó?</span>
        <select value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value as TipoIncidencia | '' })}>
          <option value="">Elige…</option>
          {(Object.keys(TIPOS_INCIDENCIA) as TipoIncidencia[]).map((t) => <option key={t} value={t}>{TIPOS_INCIDENCIA[t]}</option>)}
        </select>
      </label>
      <label className="campo"><span>Mesa <span className="opcional">(si es en una mesa)</span></span>
        <input type="number" inputMode="numeric" min={1} max={mesasTotal ?? undefined} value={d.mesa ?? ''} style={{ maxWidth: 160 }}
          onChange={(e) => setD({ ...d, mesa: e.target.value ? Number(e.target.value) : null })} />
      </label>
      <label className="campo"><span>Detalle <span className="opcional">{d.tipo === 'otro' ? '' : '(opcional)'}</span></span>
        <textarea rows={3} maxLength={500} value={d.detalle} onChange={(e) => setD({ ...d, detalle: e.target.value })} placeholder="Qué pasó, en pocas palabras" />
      </label>
      <label className="casilla">
        <input type="checkbox" checked={d.grave} onChange={(e) => setD({ ...d, grave: e.target.checked })} />
        <span>Es grave: necesita que alguien vaya ya</span>
      </label>
    </>
  );
}

// ── Transporte ────────────────────────────────────────────────────────
function Transporte() {
  const { api } = useSesion();
  const [lista, setLista] = useState<PersonaFila[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api.personasTransporte().then(setLista).catch((e) => setError(mensajeError(e))); }, [api]);
  const grupos = useMemo(() => {
    const m = new Map<string, PersonaFila[]>();
    for (const p of lista ?? []) {
      const k = p.puesto ?? p.puesto_reportado ?? 'Sin puesto confirmado';
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [lista]);
  if (!lista) return null;
  const exportar = async () => {
    try {
      await api.registrarExportacion('transporte_dia_d', lista.length);
      await descargarConfidencial(`Transporte_Dia_D_${fechaArchivo()}.xlsx`, [{ nombre: 'Transporte', anchos: [36, 28, 14, 22, 8, 22], filas: [
        ['Puesto de votación', 'Persona', 'Celular', 'Barrio', 'Mesa', 'Líder'],
        ...grupos.flatMap(([puesto, ps]) => ps.map((p) => [puesto, `${p.nombres} ${p.apellidos}`, p.telefono, p.barrio ?? '', p.mesa, p.lider])),
      ] }]);
    } catch (e) { setError(mensajeError(e)); }
  };
  return (
    <Plegable titulo={<><Bus className="icono" aria-hidden style={{ verticalAlign: '-3px' }} /> Transporte</>}
      cuenta={lista.length ? `${lista.length} personas` : 'nadie marcado'}
      acciones={lista.length ? <button className="boton chico" onClick={exportar}><Download className="icono" aria-hidden />Excel para conductores</button> : undefined}>
      {error && <div className="aviso error" role="alert">{error}</div>}
      {lista.length === 0 ? (
        <p className="ayuda">Nadie está marcado como que necesita transporte. Se marca en Seguimiento con el botón “Transporte”.</p>
      ) : grupos.map(([puesto, ps]) => (
        <div key={puesto} className="grupo-transporte">
          <h3>{puesto} <small className="ayuda">{ps.length} {ps.length === 1 ? 'persona' : 'personas'}</small></h3>
          <ul>
            {ps.map((p) => (
              <li key={p.id}>
                <span>{p.nombres} {p.apellidos}</span>
                <span className="ayuda">{p.telefono ?? 'sin celular'}{p.barrio ? ` · ${p.barrio}` : ''}{p.mesa ? ` · mesa ${p.mesa}` : ''}</span>
                {p.telefono ? <a className="enlace" href={`tel:+57${p.telefono}`}>Llamar</a> : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Plegable>
  );
}
