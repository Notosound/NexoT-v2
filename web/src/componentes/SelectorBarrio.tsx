import { useEffect, useMemo, useState } from 'react';
import { useSesion } from '../lib/sesion';
import type { Barrio, Localidad } from '../lib/tipos';
import { normalizar } from '../lib/utilidades';

interface Props {
  localidades: Localidad[];
  elegido: Barrio | null;
  onElegir: (b: Barrio | null) => void;
}

/** Barrio donde vive la persona: lista oficial fija, se busca escribiendo. */
export default function SelectorBarrio({ localidades, elegido, onElegir }: Props) {
  const { api } = useSesion();
  const [barrios, setBarrios] = useState<Barrio[] | null>(null);
  const [texto, setTexto] = useState('');

  useEffect(() => { api.barrios().then(setBarrios).catch(() => setBarrios([])); }, [api]);

  const nombreLoc = useMemo(() => new Map(localidades.map((l) => [l.id, l.nombre])), [localidades]);
  const filtrados = useMemo(() => {
    const t = normalizar(texto);
    if (!barrios || t.length < 2) return [];
    const empieza = barrios.filter((b) => normalizar(b.nombre).startsWith(t));
    const contiene = barrios.filter((b) => !normalizar(b.nombre).startsWith(t) && normalizar(b.nombre).includes(t));
    return [...empieza, ...contiene];
  }, [barrios, texto]);

  const detalle = (b: Barrio) => [nombreLoc.get(b.localidad_id), b.upz && `UPZ ${b.upz}`].filter(Boolean).join(' · ');

  if (elegido) {
    return (
      <div className="campo">
        <span>Barrio donde vive</span>
        <div className="elegido">
          <div><strong>{elegido.nombre}</strong><small>{detalle(elegido)}</small></div>
          <button type="button" className="boton chico" onClick={() => { onElegir(null); setTexto(''); }}>Cambiar</button>
        </div>
      </div>
    );
  }

  return (
    <div className="campo">
      <span id="etq-barrio">Barrio donde vive <span className="opcional">(opcional)</span></span>
      <div className="buscador-lista">
        <input type="search" placeholder="Escribe el nombre del barrio…" value={texto}
          onChange={(e) => setTexto(e.target.value)} aria-labelledby="etq-barrio" />
        {normalizar(texto).length >= 2 && (
          <ul role="listbox" aria-labelledby="etq-barrio">
            {barrios === null && <li className="vacio">Cargando barrios…</li>}
            {filtrados.slice(0, 40).map((b) => (
              <li key={b.id}>
                <button type="button" role="option" aria-selected={false} onClick={() => onElegir(b)}>
                  {b.nombre}<small>{detalle(b)}</small>
                </button>
              </li>
            ))}
            {barrios && filtrados.length === 0 && <li className="vacio">Ningún barrio coincide con “{texto}”. Prueba con otra parte del nombre.</li>}
          </ul>
        )}
      </div>
    </div>
  );
}
