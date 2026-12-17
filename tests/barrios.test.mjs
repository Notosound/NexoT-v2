// Barrios oficiales de Bogotá (sectores catastrales UAECD) y el barrio
// donde vive cada simpatizante.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { crearBase, cargarCatalogo } from './entorno.mjs';

let base, org, admin, cand, lider, ficha;

before(async () => {
  base = await crearBase();
  await cargarCatalogo(base);
  [{ id: org }] = await base.sistema(`insert into organizaciones(nombre, slug) values ('Barrios', 'barrios') returning id`);
  admin = await base.crearUsuario(org, 'Admin', 'admin');
  cand = await base.crearUsuario(org, 'Cand', 'candidato');
  lider = await base.crearUsuario(org, 'Ana', 'lider');
  [{ id: ficha }] = await base.sistema(`insert into lideres(organizacion_id, perfil_id, nombre) values ($1,$2,'Ana') returning id`, [org, lider]);
});

const barrioId = async (nombre, loc) => (await base.sistema(
  `select b.id from barrios b join localidades l on l.id = b.localidad_id where b.nombre = $1 and l.codigo = $2`, [nombre, loc]))[0].id;

const nueva = async (cedula, extra) => {
  const cols = Object.keys(extra);
  const [r] = await base.sistema(
    `insert into personas(organizacion_id, lider_id, cedula, nombres, sexo, edad_declarada, edad_declarada_en, telefono${cols.map((c) => ', ' + c).join('')})
     values ($1,$2,$3,'Persona','femenino',30,current_date,'3001234567'${cols.map((_, i) => `, $${i + 4}`).join('')}) returning id, barrio, barrio_id`,
    [org, ficha, cedula, ...Object.values(extra)]);
  return r;
};

test('catálogo: 1204 barrios en las 20 localidades', async () => {
  const [r] = await base.sistema(`select count(*)::int n, count(distinct localidad_id)::int locs, count(upz)::int con_upz from barrios`);
  assert.deepEqual(r, { n: 1204, locs: 20, con_upz: 1074 });
  const [c] = await base.sistema(`select b.upz from barrios b join localidades l on l.id = b.localidad_id where b.nombre = 'Cedritos' and l.codigo = '01'`);
  assert.equal(c.upz, 'Los Cedros');
});

test('el catálogo lo puede leer cualquier usuario, pero no cambiarlo', async () => {
  const [r] = await base.como(lider, `select count(*)::int n from barrios`);
  assert.equal(r.n, 1204);
  await assert.rejects(base.como(lider, `insert into barrios(localidad_id, nombre) values (1, 'Inventado')`));
});

test('al elegir el barrio de la lista se guarda su nombre', async () => {
  const id = await barrioId('Cedritos', '01');
  const r = await nueva('71000001', { barrio_id: id });
  assert.deepEqual([r.barrio, r.barrio_id], ['Cedritos', id]);
});

test('el barrio escrito a mano se enlaza solo si no hay duda', async () => {
  const r1 = await nueva('71000002', { barrio: '  CEDRITOS ' });
  assert.equal(r1.barrio_id, await barrioId('Cedritos', '01'));
  // "Lisboa" existe en dos localidades: queda el texto, sin enlazar
  const r2 = await nueva('71000003', { barrio: 'Lisboa' });
  assert.deepEqual([r2.barrio, r2.barrio_id], ['Lisboa', null]);
  const r3 = await nueva('71000004', { barrio: 'Barrio que no existe' });
  assert.equal(r3.barrio_id, null);
});

test('v_barrios: solo cifras y solo para admin, coordinador y candidato', async () => {
  const deCand = await base.como(cand, `select barrio, localidad, sexo, rango_edad, personas from v_barrios`);
  assert.deepEqual(deCand, [{ barrio: 'Cedritos', localidad: 'Usaquén', sexo: 'femenino', rango_edad: '25-34', personas: 2 }]);
  assert.equal((await base.como(admin, `select * from v_barrios`)).length, 1);
  assert.equal((await base.como(lider, `select * from v_barrios`)).length, 0);
  const [v] = await base.como(cand, `select vista_completa('v_barrios') r`);
  assert.equal(v.r[0].personas, 2);
});
