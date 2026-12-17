// Página del testigo: se abre con su enlace personal, sin cuenta.
// Marca "Ya llegué" y reporta incidencias de su puesto.
import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, ShieldCheck, Siren } from 'lucide-react';
import { useSesion } from '../lib/sesion';
import type { InfoTestigo, NuevaIncidencia } from '../lib/tipos';
import { mensajeError } from '../lib/utilidades';
import { FormIncidencia } from './DiaD';

const VACIA: Omit<NuevaIncidencia, 'puestoId'> = { mesa: null, tipo: '', grave: false, detalle: '' };
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });

export default function TestigoPublico() {
  const { token = '' } = useParams();
  const { api } = useSesion();
  const [info, setInfo] = useState<InfoTestigo | null | undefined>(undefined);
  const [d, setD] = useState(VACIA);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const cargar = () => api.testigoInfo(token).then(setInfo).catch(() => setInfo(null));
  useEffect(() => { cargar(); }, [api, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const llegue = async () => {
    setError('');
    try { await api.testigoLlegue(token); await cargar(); } catch (e) { setError(mensajeError(e)); }
  };
  const reportar = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setAviso('');
    if (!d.tipo) return setError('Elige qué pasó.');
    setEnviando(true);
    try { await api.testigoIncidencia(token, d); setD(VACIA); setAviso('Listo: tu coordinador ya ve la incidencia.'); }
    catch (err) { setError(mensajeError(err)); } finally { setEnviando(false); }
  };

  if (info === undefined) return <div className="publico"><div className="tarjeta"><p className="vacio">Cargando…</p></div></div>;
  if (info === null) return <div className="publico"><div className="tarjeta"><div className="aviso atencion">Este enlace ya no es válido. Pídele uno nuevo a tu coordinador.</div></div></div>;

  return (
    <div className="publico">
      <div className="cabecera">
        <h1>Hola, {info.nombre}</h1>
        <p>{info.campana} · Testigo en {info.eleccion}</p>
      </div>
      <div className="tarjeta">
        <p><strong>{info.puesto}</strong><br /><span className="ayuda">{info.localidad}{info.direccion ? ` · ${info.direccion}` : ''}</span></p>
        <p className="ayuda">{info.mesas.length ? `Tus mesas: ${info.mesas.join(', ')}` : 'Cubres todo el puesto.'}</p>
        {info.llego_en ? (
          <div className="aviso ok" role="status" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <CheckCircle2 className="icono" aria-hidden /> Marcaste que llegaste a las {hora(info.llego_en)}
          </div>
        ) : (
          <button className="boton primario bloque" onClick={llegue}><ShieldCheck className="icono" aria-hidden />Ya llegué a mi mesa</button>
        )}
      </div>
      <form className="tarjeta formulario" style={{ marginTop: '1rem' }} onSubmit={reportar} noValidate>
        {aviso && <div className="aviso ok" role="status">{aviso}</div>}
        <h2 style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', margin: 0 }}><Siren className="icono" aria-hidden />Reportar una incidencia</h2>
        <p className="ayuda" style={{ margin: 0 }}>Si algo no está bien en tu puesto, cuéntalo aquí. Si es urgente, también llama a tu coordinador.</p>
        <FormIncidencia d={d} setD={setD} mesasTotal={info.mesas_total} />
        {error && <div className="aviso error" role="alert">{error}</div>}
        <button className="boton primario bloque" disabled={enviando}>{enviando ? 'Enviando…' : 'Reportar'}</button>
      </form>
    </div>
  );
}
