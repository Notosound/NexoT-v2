export type Rol = 'admin' | 'coordinador' | 'lider' | 'digitador' | 'candidato';
export type Sexo = 'femenino' | 'masculino' | 'otro' | 'no_informa';
export type EstadoUbicacion = 'completa' | 'sin_mesa' | 'por_revisar' | 'sin_dato';

export const ROLES: Record<Rol, string> = {
  admin: 'Administrador',
  coordinador: 'Coordinador',
  lider: 'Líder',
  digitador: 'Digitador E14',
  candidato: 'Candidato',
};

export const SEXOS: Record<Sexo, string> = {
  femenino: 'Femenino',
  masculino: 'Masculino',
  otro: 'Otro',
  no_informa: 'Prefiere no decir',
};

export const ESTADOS_UBICACION: Record<EstadoUbicacion, string> = {
  completa: 'Ubicado',
  sin_mesa: 'Falta mesa',
  por_revisar: 'Puesto por revisar',
  sin_dato: 'Sin lugar de votación',
};

// Texto del aviso que acepta cada persona. Si cambia el texto, cambia la versión.
/** Versión del aviso legal que se acepta antes de importar una lista */
export const AVISO_IMPORTAR_VERSION = 'importar-2026-11';
/** Marca de la plantilla oficial de registros (hoja Control) */
export const PLANTILLA_REGISTROS = 'NEXOT-PLANTILLA-REGISTROS-V1';
export const AVISO_VERSION = 'aviso-2026-10';
export const AVISO_TEXTO =
  'La persona autoriza el tratamiento de sus datos personales, incluido el dato sensible de su preferencia política, ' +
  'con fines logísticos y de conteo de la campaña, conforme a la Ley 1581 de 2012 y la política de tratamiento de datos. ' +
  'Sabe que su autorización es voluntaria y que puede consultar, corregir o pedir que se eliminen sus datos.';

export interface Sesion {
  usuarioId: string;
  email: string;
  perfil: { nombre: string; rol: Rol; organizacionId: string } | null;
  organizacion: string | null;
  /** Inició sesión con contraseña pero le falta el código de verificación */
  faltaCodigo?: boolean;
  /** Para enlazar la política de datos pública */
  organizacionSlug?: string | null;
  /** Versión de los términos de uso que aceptó (null = ninguna) */
  terminos?: string | null;
}

// Términos de uso del equipo: si cambia el texto, cambia la versión y todos aceptan de nuevo
export const TERMINOS_VERSION = 'terminos-2026-11';

// Protección de datos (Ley 1581)
export type TipoSolicitud = 'consulta' | 'correccion' | 'supresion' | 'revocatoria';
export const TIPOS_SOLICITUD: Record<TipoSolicitud, string> = {
  consulta: 'Saber qué datos tienen de mí',
  correccion: 'Corregir o actualizar mis datos',
  supresion: 'Que borren mis datos',
  revocatoria: 'Retirar la autorización que di',
};
export interface Politica {
  campana: string; responsable: string; documento: string | null; correo: string | null;
  telefono: string | null; direccion: string | null; actualizada: string | null;
}
export interface SolicitudDatos {
  id: string; radicado: string; tipo: TipoSolicitud; cedula: string; nombre: string; contacto: string;
  detalle: string | null; estado: 'pendiente' | 'atendida' | 'rechazada'; respuesta: string | null;
  personas_suprimidas: number | null; creado_en: string; vence_en: string; atendida_en: string | null;
}
export interface DatoTitular {
  persona_id: string; nombres: string; apellidos: string; telefono: string | null; lider: string; puesto: string | null;
  origen: string; creado_en: string; autorizacion_en: string | null; autorizacion_canal: string | null; eliminado: boolean;
}
export interface AccionSensible {
  id: number; en: string; accion: 'EXPORT' | 'VER_COMO' | 'SUPRESION' | 'UPDATE'; tabla: string; registro_id: string | null;
  detalle: Record<string, unknown> | null; usuario: string;
}
// Resultados históricos y potencial por puesto
export interface Historico { id: string; nombre: string; anio: number | null; cargado_en: string; puestos: number; votos: number; validos: number | null }
export interface PotencialPuesto {
  historico_id: string; localidad_id: number; localidad: string; puesto_id: number; puesto: string; habilitados: number | null;
  votos_antes: number; validos_antes: number | null; simpatizantes: number; confirmados: number;
}
export interface FilaHistoricoResultado { fila: number; estado: 'ok' | 'error' | 'vacia'; mensaje: string | null; puesto_id: number | null; votos: number | null }

// Metas por líder
export type Semaforo = 'verde' | 'amarillo' | 'rojo' | 'cumplida' | 'sin_meta';
export interface MetaLider {
  lider_id: string; nombre: string; meta: number; coordinador: string; registrados: number; confirmados: number;
  esta_semana: number; semana_anterior: number; ultimo_registro: string | null; esperado_hoy: number | null; semaforo: Semaforo;
}
export interface FechasMeta { inicio: string | null; fin: string | null; esperado: number | null }
export interface RankingFila { posicion: number; lider_id: string; nombre: string; registros: number; soy_yo: boolean }

// Eventos con asistencia por QR
export interface Evento {
  id: string; nombre: string; fecha: string; lugar: string | null; activo: boolean; token: string; lider_id: string; lider: string;
  localidad: string | null; asistentes: number; nuevos: number;
}
export interface Asistente { persona_id: string; nombres: string; apellidos: string; telefono: string | null; lider: string | null; nueva: boolean; en: string }
export interface DatosAsistencia { cedula: string; nombres: string; apellidos: string; telefono: string; sexo: Sexo | ''; edad: string; acepta: boolean; barrioId?: number | null }
/** Resultado del registro en la entrada */
export type ResultadoPuerta = 'marcada' | 'ya_estaba' | 'nueva' | 'faltan_datos';
/** Analítica de eventos: cifras agregadas por evento */
export interface FilaAnaliticaEvento {
  evento_id: string; sexo: string; rango_edad: string; barrio: string | null; localidad_barrio: string | null;
  hora: number; nueva: boolean; canal: 'qr' | 'puerta'; repite: boolean; compromiso: Compromiso; personas: number;
}


// Lectura automática de E14
export type EstadoLectura = 'automatica' | 'por_revisar' | 'revisada' | 'descartada';
export interface LecturaE14 {
  id: number; eleccion_id: string; mesa_id: number; localidad: string; puesto: string; zona: string; codigo_puesto: string; mesa: number;
  votos_leidos: number | null; alternativa: number | null; confianza: number | null; estado: EstadoLectura; motivo: string | null;
  recorte: string | null; documento_url: string | null; votos_revisados: number | null; simpatizantes: number; estado_mesa: EstadoMesa | null;
}
export interface ResultadoLectura { fila: number; estado: 'automatica' | 'por_revisar' | 'error' | 'omitida'; mensaje: string | null; mesa_id: number | null }

export interface FactorDosPasos { id: string; nombre: string; verificado: boolean; creado: string }

export interface Localidad { id: number; codigo: string; nombre: string }

export interface Puesto {
  id: number;
  localidad_id: number;
  nombre: string;
  direccion: string | null;
  mesas_total: number | null;
}

export interface Sugerencia {
  puesto_id: number;
  nombre: string;
  direccion: string | null;
  mesas_total: number | null;
  metodo: string;
  confianza: 'alta' | 'media';
}

export interface Lider {
  id: string;
  nombre: string;
  cedula: string | null;
  telefono: string | null;
  meta_votos: number;
  coordinador_id: string | null;
  perfil_id: string | null;
  registrados: number;
}

export interface NuevaPersona {
  liderId: string;
  cedula: string;
  nombres: string;
  apellidos: string;
  sexo: Sexo;
  fechaNacimiento: string | null;
  edad: number | null;
  telefono: string | null;
  localidadId: number | null;
  puestoId: number | null;
  puestoReportado: string | null;
  direccionReportada: string | null;
  mesa: number | null;
  /** Barrio donde vive (lista oficial), opcional */
  barrioId?: number | null;
  /** Cuándo se capturó (registros guardados sin señal y enviados después) */
  capturadoEn?: string;
}

export interface ResultadoRegistro {
  ubicacion_estado: EstadoUbicacion;
  puesto: string | null;
}

export interface PersonaFila {
  id: string;
  cedula: string;
  nombres: string;
  apellidos: string;
  sexo: Sexo | null;
  edad: number | null;
  telefono: string | null;
  lider: string | null;
  localidad: string | null;
  puesto: string | null;
  puesto_reportado: string | null;
  mesa: number | null;
  ubicacion_estado: EstadoUbicacion;
  creado_en: string;
  compromiso: Compromiso;
  contactos_n: number;
  lider_id: string | null;
  necesita_transporte?: boolean;
  barrio?: string | null;
}

export interface FiltroPersonas {
  texto: string;
  estado: EstadoUbicacion | '';
  desde: number;
  compromiso?: Compromiso | '';
  liderId?: string;
}

// ── Seguimiento, Día D, testigos y alertas ──
export type Compromiso = 'sin_contactar' | 'confirmado' | 'dudoso' | 'no_apoya' | 'numero_errado';
export type ResultadoContacto = Exclude<Compromiso, 'sin_contactar'> | 'no_contesta';
export const COMPROMISOS: Record<Compromiso, string> = {
  sin_contactar: 'Sin contactar', confirmado: 'Confirmado', dudoso: 'Dudoso', no_apoya: 'No apoya', numero_errado: 'Número equivocado',
};
export interface SeguimientoLider { lider_id: string; nombre: string; total: number; sin_contactar: number; confirmados: number; dudosos: number; no_apoya: number; numero_errado: number; contactados: number }
export interface DiaDFila { lider_id: string; lider: string; localidad_id: number | null; localidad: string; personas: number; recordados: number }
/** Día D: semáforo por puesto */
export interface PuestoDiaD { localidad_id: number; localidad: string; puesto_id: number; puesto: string; inscritos: number; testigos: number; llegaron: number; incidencias_abiertas: number; incidencias_graves: number }
export type TipoIncidencia = 'material' | 'jurados' | 'orden_publico' | 'presion' | 'conteo' | 'otro';
export const TIPOS_INCIDENCIA: Record<TipoIncidencia, string> = {
  material: 'Falta material o tarjetones', jurados: 'Problema con los jurados', orden_publico: 'Orden público o seguridad',
  presion: 'Presión o compra de votos', conteo: 'Irregularidad en el conteo', otro: 'Otra cosa',
};
export interface Incidencia { id: number; localidad_id: number; localidad: string; puesto_id: number; puesto: string; mesa: number | null; tipo: TipoIncidencia; grave: boolean; detalle: string | null; de_testigo: boolean; en: string; resuelta_en: string | null }
export interface NuevaIncidencia { puestoId: number; mesa: number | null; tipo: TipoIncidencia | ''; grave: boolean; detalle: string }
export interface InfoTestigo { nombre: string; campana: string; eleccion: string; puesto: string; direccion: string | null; localidad: string; mesas: number[]; mesas_total: number | null; llego_en: string | null }
export interface Testigo { id: number; persona_id: string; nombres: string; apellidos: string; cedula: string; telefono: string | null; puesto_id: number; puesto: string; localidad: string; mesas: number[]; lider: string | null; token: string; llego_en: string | null }
export interface CoberturaMesa { localidad_id: number; localidad: string; puesto_id: number; puesto: string; mesa: number; simpatizantes: number; cubierta: boolean }
export interface AlertaCalidad { tipo: 'celular_repetido' | 'nombre_repetido' | 'rafaga'; titulo: string; lideres: string; personas: number; persona_ids: string[] }

export interface GrupoRevision {
  localidad_id: number | null;
  localidad: string | null;
  puesto_reportado: string | null;
  direccion_reportada: string | null;
  personas: number;
  persona_ejemplo: string;
  sugerencia_puesto_id: number | null;
  sugerencia_puesto: string | null;
  sugerencia_direccion: string | null;
  sugerencia_metodo: string | null;
}

export interface Importacion {
  id: string;
  estado: 'cargando' | 'validada' | 'confirmada' | 'cancelada';
  total_filas: number;
  filas_validas: number;
  filas_con_errores: number;
  filas_duplicadas: number;
  filas_importadas: number;
}

export interface FilaImportacion {
  fila: number;
  datos: Record<string, string>;
  estado: 'pendiente' | 'valida' | 'con_errores' | 'duplicada' | 'importada';
  errores: string[];
  advertencias: string[];
}

export interface MiembroEquipo {
  id: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
  email: string;
  creado_en: string;
  ultimo_ingreso: string | null;
  acepto: boolean;
  lider_id: string | null;
}

/** A quién puede "ver como" el admin */
export interface OpcionVerComo { id: string; nombre: string; rol: Rol; lider_id: string | null }
/** Vista activa: 'rol:candidato' o el id de un perfil */
export interface VistaComo { objetivo: string; nombre: string; rol: Rol }

export interface EnlaceLider { token: string | null; activo: boolean; registros_enlace: number }
export interface DatosFormularioPublico {
  cedula: string; nombres: string; apellidos: string; sexo: Sexo | ''; fecha_nacimiento: string; edad: string;
  telefono: string; localidad_id: number | null; puesto_id: number | null; puesto_reportado: string;
  direccion_reportada: string; mesa: string; acepta: boolean;
}

export interface Resumen {
  personas: number;
  porRevisar: number;
  sinUbicacion: number;
}

export interface Demografia {
  localidad_id: number | null;
  localidad: string;
  puesto_id: number | null;
  puesto: string | null;
  rango_edad: string;
  sexo: string;
  personas: number;
}

/** Barrio oficial de Bogotá (sectores catastrales UAECD) */
export interface Barrio {
  id: number;
  localidad_id: number;
  nombre: string;
  upz: string | null;
}

/** Simpatizantes por barrio donde viven (solo cifras) */
export interface FilaBarrio {
  barrio_id: number;
  barrio: string;
  upz: string | null;
  localidad_id: number;
  localidad: string;
  rango_edad: string;
  sexo: string;
  personas: number;
}

export interface PuestoCenso {
  id: number;
  localidad_id: number;
  nombre: string;
  latitud: number | null;
  longitud: number | null;
  censo_mujeres: number;
  censo_hombres: number;
  censo_total: number;
  /** UPZ donde queda el puesto (Bogotá); null en zona rural */
  upz: string | null;
}

export interface Tendencia { dia: string; nuevos: number }

// ── E14 ──
export type ModoDigitacion = 'simple' | 'doble';
export type EstadoMesa = 'pendiente' | 'una_digitacion' | 'en_revision' | 'verificado';
export interface Eleccion { id: string; nombre: string; fecha: string; modo_digitacion: ModoDigitacion }
export interface AvanceE14 { mesas: number; pendientes: number; una_digitacion: number; en_revision: number; verificadas: number }
export interface MesaPendiente { mesa_id: number; localidad: string; puesto: string; mesa: number; estado: EstadoMesa }
export interface MiDigitacion { id: number; mesa_id: number; localidad: string; puesto: string; mesa: number; votos: number; en: string; estado: EstadoMesa }
export interface MesaEnRevision { mesa_id: number; localidad: string; puesto: string; mesa: number; digitaciones: { votos: number; por: string; en: string }[]; recorte?: string | null }
export interface TotalesE14 { esperados: number; confirmados: number; faltantes: number; adicionales: number; votos_reales: number; mesas: number; mesas_verificadas: number }
export interface LocalidadE14 extends TotalesE14 { localidad_id: number; localidad: string }
export interface PuestoE14 extends TotalesE14 { puesto_id: number; puesto: string; localidad_id: number; localidad: string }
export interface MesaE14 { mesa_id: number; mesa: number; puesto_id: number; estado: EstadoMesa; esperados: number; votos_reales: number | null; confirmados: number | null; faltantes: number | null; adicionales: number | null }
export interface FilaPlantillaE14 { localidad: string; zona: string; codigo_puesto: string; puesto: string; mesa: number }
export interface PuestoCodigos { id: number; localidad: string; zona: string; codigo: string; nombre: string; direccion: string | null; mesas_total: number }
export interface ResultadoFilaE14 { fila: number; estado: 'nueva' | 'cambia' | 'sin_cambios' | 'vacia' | 'error'; mensaje: string | null; mesa_id: number | null; votos: number | null }
export interface RegistrosMesa { localidad_id: number; localidad: string; puesto_id: number; puesto: string; mesa_id: number; mesa: number; personas: number }
export interface CalidadLider {
  lider_id: string; nombre: string; meta_votos: number; total: number; ubicados: number; sin_mesa: number; por_revisar: number;
  sin_lugar: number; sin_sexo: number; sin_edad: number; sin_telefono: number; sin_consentimiento: number; importados: number;
  ultimo_registro: string | null;
}
export interface PersonaExport extends PersonaFila { barrio: string | null; origen: string; mesa_confirmada: boolean }
export interface LiderE14 { lider_id: string; nombre: string; esperados: number; esperados_verificados: number | null; confirmados: number; mesas_pendientes: number; cumplimiento: number | null }

export interface Api {
  modo: 'real' | 'demo';
  // sesión
  sesion(): Promise<Sesion | null>;
  alCambiarSesion(cb: () => void): () => void;
  iniciarSesion(email: string, clave: string, rolDemo?: Rol): Promise<void>;
  cerrarSesion(): Promise<void>;
  cambiarClave(clave: string): Promise<void>;
  recuperarClave(email: string): Promise<void>;
  // catálogo
  localidades(): Promise<Localidad[]>;
  puestos(localidadId: number): Promise<Puesto[]>;
  sugerirPuesto(localidadId: number | null, nombre: string, direccion: string): Promise<Sugerencia | null>;
  barrios(): Promise<Barrio[]>;
  // líderes
  lideres(): Promise<Lider[]>;
  crearLider(d: { nombre: string; cedula: string | null; telefono: string | null; meta: number; coordinadorId: string | null }): Promise<void>;
  coordinadores(): Promise<{ id: string; nombre: string }[]>;
  // personas
  registrarPersona(p: NuevaPersona): Promise<ResultadoRegistro>;
  personas(f: FiltroPersonas): Promise<{ filas: PersonaFila[]; total: number }>;
  eliminarPersona(id: string): Promise<void>;
  resumen(): Promise<Resumen>;
  demografia(): Promise<Demografia[]>;
  simpatizantesPorBarrio(): Promise<FilaBarrio[]>;
  censoPuestos(): Promise<PuestoCenso[]>;
  tendencia(): Promise<Tendencia[]>;
  // revisión de puestos
  porRevisar(): Promise<GrupoRevision[]>;
  resolverUbicacion(personaId: string, puestoId: number): Promise<number>;
  // importación
  crearImportacion(d: { archivo: string; liderId: string | null; fechaDatos: string; consentimiento: boolean; plantilla: string | null; avisoAceptadoEn: string | null }): Promise<string>;
  cargarFilas(importacionId: string, filas: { fila: number; datos: Record<string, string> }[], progreso?: (n: number) => void): Promise<void>;
  validarImportacion(id: string): Promise<Importacion>;
  filasImportacion(id: string): Promise<FilaImportacion[]>;
  confirmarImportacion(id: string): Promise<Importacion>;
  cancelarImportacion(id: string): Promise<void>;
  // E14
  elecciones(): Promise<Eleccion[]>;
  crearEleccion(d: { nombre: string; fecha: string; modo: ModoDigitacion }): Promise<void>;
  avanceE14(eleccionId: string): Promise<AvanceE14 | null>;
  pendientesE14(eleccionId: string): Promise<MesaPendiente[]>;
  digitarE14(eleccionId: string, mesaId: number, votos: number): Promise<void>;
  misDigitaciones(eleccionId: string): Promise<MiDigitacion[]>;
  corregirDigitacion(id: number, votos: number): Promise<void>;
  revisionE14(eleccionId: string): Promise<MesaEnRevision[]>;
  resolverE14(eleccionId: string, mesaId: number, votos: number): Promise<void>;
  resultadosE14(eleccionId: string): Promise<{ localidades: LocalidadE14[]; puestos: PuestoE14[]; lideres: LiderE14[] }>;
  mesasE14(eleccionId: string, puestoId: number): Promise<MesaE14[]>;
  plantillaE14(eleccionId: string): Promise<FilaPlantillaE14[]>;
  puestosConCodigos(): Promise<PuestoCodigos[]>;
  importarE14(eleccionId: string, archivo: string, filas: Record<string, string | number>[], confirmar: boolean): Promise<ResultadoFilaE14[]>;
  // análisis y exportes
  registrosMesa(): Promise<RegistrosMesa[]>;
  calidadLideres(): Promise<CalidadLider[]>;
  personasTodas(f: Omit<FiltroPersonas, 'desde'>): Promise<PersonaFila[]>;
  registrarExportacion(tipo: string, filas: number, filtros?: Record<string, unknown>): Promise<void>;
  // equipo
  equipo(): Promise<MiembroEquipo[]>;
  vincularUsuario(email: string, nombre: string, rol: Rol, liderId: string | null): Promise<void>;
  desactivarUsuario(id: string): Promise<void>;
  reactivarUsuario(id: string): Promise<void>;
  cambiarRol(id: string, rol: Rol): Promise<void>;
  /** Envía el correo de invitación (función del servidor). Devuelve el mensaje para mostrar. */
  invitarUsuario(d: { email: string; nombre: string; rol: Rol; liderId: string | null }): Promise<string>;
  reenviarAcceso(id: string): Promise<string>;
  // ver como (solo admin)
  opcionesVerComo(): Promise<OpcionVerComo[]>;
  /** Activa o quita la vista de solo lectura; null = volver a ser admin */
  usarVistaComo(objetivo: string | null): Promise<void>;
  // seguimiento
  registrarContacto(personaId: string, resultado: ResultadoContacto, canal: 'llamada' | 'whatsapp' | 'visita' | 'otro', nota?: string): Promise<void>;
  seguimientoLideres(): Promise<SeguimientoLider[]>;
  // día D
  recordados(eleccionId: string): Promise<Set<string>>;
  marcarRecordado(eleccionId: string, personaId: string, recordado: boolean): Promise<void>;
  diaD(eleccionId: string): Promise<DiaDFila[]>;
  puestosDiaD(eleccionId: string): Promise<PuestoDiaD[]>;
  incidencias(eleccionId: string): Promise<Incidencia[]>;
  reportarIncidencia(eleccionId: string, d: NuevaIncidencia): Promise<void>;
  resolverIncidencia(id: number, resuelta: boolean): Promise<void>;
  marcarLlegadaTestigo(id: number, llego: boolean): Promise<void>;
  // página del testigo (enlace personal, sin sesión)
  testigoInfo(token: string): Promise<InfoTestigo | null>;
  testigoLlegue(token: string): Promise<void>;
  testigoIncidencia(token: string, d: Omit<NuevaIncidencia, 'puestoId'>): Promise<void>;
  // testigos
  testigos(eleccionId: string): Promise<Testigo[]>;
  coberturaTestigos(eleccionId: string): Promise<CoberturaMesa[]>;
  asignarTestigo(eleccionId: string, personaId: string, puestoId: number, mesas: number[]): Promise<void>;
  quitarTestigo(id: number): Promise<void>;
  // alertas de calidad
  alertasCalidad(): Promise<AlertaCalidad[]>;
  personasPorIds(ids: string[]): Promise<PersonaFila[]>;
  // en vivo: avisa cuando cambian registros o E14 en la organización
  alCambiarDatos(cb: (tema: 'registros' | 'e14') => void, alConectar?: (ok: boolean) => void): () => void;
  // enlace de registro del líder
  enlaceLider(liderId: string): Promise<EnlaceLider>;
  configurarEnlace(liderId: string, activo: boolean, regenerar: boolean): Promise<void>;
  enlaceInfo(token: string): Promise<{ lider: string; campana: string; slug: string } | null>;
  registrarPorEnlace(token: string, d: DatosFormularioPublico): Promise<void>;
  // protección de datos
  politica(slug: string): Promise<Politica | null>;
  /** Datos del responsable de la organización actual (para configurarlos) */
  miPolitica(): Promise<Politica & { slug: string }>;
  configurarPolitica(d: { responsable: string; documento: string; correo: string; telefono: string; direccion: string }): Promise<void>;
  /** Radica una solicitud del titular; devuelve el número de radicado */
  solicitarDatos(slug: string, d: { tipo: TipoSolicitud; cedula: string; nombre: string; contacto: string; detalle: string }): Promise<string>;
  solicitudesDatos(): Promise<SolicitudDatos[]>;
  datosDelTitular(solicitudId: string): Promise<DatoTitular[]>;
  atenderSolicitud(id: string, estado: 'atendida' | 'rechazada', respuesta: string, suprimir: boolean): Promise<number>;
  accionesSensibles(): Promise<AccionSensible[]>;
  // verificación en dos pasos
  factoresDosPasos(): Promise<FactorDosPasos[]>;
  inscribirDosPasos(): Promise<{ factorId: string; qr: string; secreto: string }>;
  confirmarDosPasos(factorId: string, codigo: string): Promise<void>;
  quitarDosPasos(factorId: string): Promise<void>;
  /** Al entrar: escribe el código de la app */
  verificarCodigo(codigo: string): Promise<void>;
  equipoDosPasos(): Promise<Record<string, boolean>>;
  // resultados históricos
  historicos(): Promise<Historico[]>;
  potencial(historicoId: string): Promise<PotencialPuesto[]>;
  importarHistorico(nombre: string, anio: number | null, filas: Record<string, string>[], confirmar: boolean): Promise<FilaHistoricoResultado[]>;
  eliminarHistorico(id: string): Promise<void>;
  // metas
  metasLideres(): Promise<MetaLider[]>;
  fechasMeta(): Promise<FechasMeta>;
  configurarFechasMeta(inicio: string, fin: string): Promise<void>;
  cambiarMeta(liderId: string, meta: number): Promise<void>;
  rankingSemanal(): Promise<RankingFila[]>;
  // informe semanal por correo
  recibeInforme(): Promise<boolean>;
  cambiarRecibeInforme(recibe: boolean): Promise<void>;
  probarInforme(): Promise<string>;
  aceptarTerminos(version: string): Promise<void>;
  // lectura automática de E14
  lecturasE14(eleccionId: string): Promise<LecturaE14[]>;
  /** Sube los recortes (imágenes) y carga las lecturas del lector */
  cargarLecturasE14(eleccionId: string, filas: Record<string, string>[], imagenes: File[], alAvanzar?: (hechas: number, total: number) => void): Promise<ResultadoLectura[]>;
  revisarLecturaE14(id: number, votos: number): Promise<EstadoMesa | null>;
  /** Dirección temporal para ver un recorte */
  urlRecorte(ruta: string): Promise<string | null>;
  recorteMesa(eleccionId: string, mesaId: number): Promise<string | null>;
  // eventos
  eventos(): Promise<Evento[]>;
  crearEvento(d: { nombre: string; fecha: string; lugar: string; localidadId: number | null; liderId: string }): Promise<string>;
  cerrarEvento(id: string, activo: boolean): Promise<void>;
  asistentes(eventoId: string): Promise<Asistente[]>;
  eventoInfo(token: string): Promise<{ evento: string; campana: string; fecha: string; lugar: string | null; slug: string } | null>;
  registrarAsistencia(token: string, d: DatosAsistencia): Promise<void>;
  /** Registro en la entrada por el equipo. Sin datos de persona (solo cédula) devuelve 'faltan_datos' si es nueva. */
  registrarAsistenciaPuerta(eventoId: string, d: Partial<DatosAsistencia> & { cedula: string }): Promise<ResultadoPuerta>;
  analiticaEventos(): Promise<FilaAnaliticaEvento[]>;
  // transporte el Día D
  marcarTransporte(personaId: string, necesita: boolean): Promise<void>;
  personasTransporte(): Promise<PersonaFila[]>;
  quitarDosPasosDe(usuarioId: string): Promise<string>;
}
