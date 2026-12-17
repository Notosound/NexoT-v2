// Prueba de punta a punta del panel en MODO DEMO (sin Supabase).
// Compila la demo, la sirve localmente y recorre los flujos con un navegador
// real. Guarda capturas en pruebas/capturas/.
//
//   npm run test:e2e
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Playwright puede estar instalado global (NODE_PATH) o en el proyecto
const { chromium } = createRequire(import.meta.url)('playwright');

const web = new URL('..', import.meta.url).pathname;
const dist = join(web, 'dist-demo');
const capturas = join(web, 'pruebas', 'capturas');
await mkdir(capturas, { recursive: true });

execSync('npx vite build --mode demo --outDir dist-demo', { cwd: web, stdio: 'ignore' });

const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const servidor = createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const archivo = join(dist, ruta);
  const final = existsSync(archivo) && extname(archivo) ? archivo : join(dist, 'index.html');
  res.setHeader('content-type', tipos[extname(final)] ?? 'application/octet-stream');
  res.end(await readFile(final));
}).listen(0);
const base = `http://localhost:${servidor.address().port}`;

// Excel de prueba con datos inventados
const require = createRequire(join(web, '..', 'package.json'));
const ExcelJS = require('exceljs');
const excel = join(capturas, 'prueba.xlsx');
{
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet('Datos');
  hoja.addRow(['Nombre', 'Cédula', 'Teléfono', 'Localidad', 'Puesto', 'Mesa', 'Estado']);
  hoja.addRow(['Prueba Uno', '1.000.111', '3001234567', 'Usaquen', 'SERVITA', '3', 'Confirmado']);
  hoja.addRow(['Prueba Dos', '1000222', '', 'Kennedy', 'Colegio que no existe', '1', 'Confirmado']);
  hoja.addRow(['Prueba Tres', '12345+6-', '', 'Suba', '', '', 'Confirmado']);
  hoja.addRow(['Prueba Repetida', '1000111', '', '', '', '', 'Confirmado']);
  hoja.addRow(['Prueba Cuatro', '1000444', '123', 'Bosa', '', '', 'Confirmado']);
  await libro.xlsx.writeFile(excel);
}

async function leerDescarga(page, accion) {
  const [descarga] = await Promise.all([page.waitForEvent('download'), accion()]);
  const ruta = join(capturas, descarga.suggestedFilename());
  await descarga.saveAs(ruta);
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(ruta);
  return { ruta, libro, nombre: descarga.suggestedFilename() };
}

const navegador = await chromium.launch();
const erroresConsola = [];
let pasos = 0;
let paginaActual = null;  // para la captura cuando un paso falla
async function paso(nombre, fn) {
  try {
    await fn();
    pasos++;
    console.log(`  ✓ ${nombre}`);
  } catch (e) {
    if (process.env.DEPURAR) console.error(e);
    console.error(`  ✗ ${nombre}\n    ${e.message.split('\n').slice(0, 4).join('\n    ')}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=${nombre}::${e.message.split('\n').slice(0, 6).join(' | ').replace(/\x1b\[[0-9;]*m/g, '')}`);
    process.exitCode = 1;
    const archivo = `falla-${nombre.normalize('NFD').replace(/[^\w]+/g, '-').slice(0, 50)}.png`;
    await paginaActual?.screenshot({ path: join(capturas, archivo), fullPage: true }).catch(() => {});
  }
}

async function sesion(rol, viewport, encabezado = /Hola/) {
  const ctx = await navegador.newContext({ viewport, locale: 'es-CO' });
  const page = await ctx.newPage();
  paginaActual = page;
  // Menú con todas las secciones abiertas (para administrador y coordinador arrancan cerradas)
  await page.addInitScript(() => {
    try { if (!localStorage.getItem('menu-estado')) localStorage.setItem('menu-estado', JSON.stringify({ Simpatizantes: true, 'Movilización': true, Resultados: true, 'Organización': true, Cuenta: true })); } catch { /* */ }
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (/Failed to load resource/.test(m.text()) && /openstreetmap/.test(m.location()?.url ?? '')) return;
    erroresConsola.push(`[${rol}] ${m.text()} ${m.location()?.url ?? ''}`);
  });
  page.on('pageerror', (e) => erroresConsola.push(`[${rol}] ${e.message}`));
  page.on('dialog', (d) => d.accept());
  await page.goto(base);
  await page.getByLabel('Correo').fill(`${rol}@demo.co`);
  await page.getByLabel('Contraseña').fill('x');
  await page.getByLabel('Ver como').selectOption(rol);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByRole('heading', { name: encabezado }).waitFor();
  return { ctx, page };
}

const movil = { width: 390, height: 844 };
const escritorio = { width: 1280, height: 860 };

console.log('Líder (móvil)');
{
  const { ctx, page } = await sesion('lider', movil);
  await page.locator('.cifra-tarjeta .valor').first().waitFor();
  await page.screenshot({ path: join(capturas, '01-lider-inicio.png'), fullPage: true });

  await paso('el líder ve su meta a cumplir en el inicio', async () => {
    await page.locator('.mi-meta').getByText(/Tu meta/).waitFor();
    assert.match(await page.locator('.mi-meta').innerText(), /registradas|Todavía no tienes una meta/);
  });
  await paso('el menú del líder no muestra secciones de administración', async () => {
    const menu = await page.getByRole('navigation', { name: 'Secciones' }).innerText();
    assert.match(menu, /Mis registros/);
    assert.doesNotMatch(menu, /Equipo|Importar Excel|revisar/);
  });

  await page.getByRole('link', { name: 'Registrar persona' }).first().click();
  await page.getByRole('heading', { name: 'Registrar persona' }).waitFor();

  await paso('sin datos: muestra los errores y no guarda', async () => {
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    for (const t of ['La cédula debe tener', 'Escribe el nombre', 'Elige una opción', 'fecha de nacimiento', 'Elige la localidad', 'Sin la autorización']) {
      await page.getByText(t, { exact: false }).first().waitFor({ timeout: 2000 });
    }
    await page.screenshot({ path: join(capturas, '02-registro-errores.png'), fullPage: true });
  });

  await paso('el lugar de votación es obligatorio y "no encuentra su puesto" va primero', async () => {
    assert.equal(await page.getByText('Todavía no sabe dónde vota').count(), 0);
    await page.getByLabel('Localidad').selectOption({ label: 'Usaquén' });
    const primero = page.locator('.buscador-lista li').first();
    await primero.getByRole('button', { name: /No encuentra su puesto/ }).waitFor();
    await page.getByPlaceholder('Busca por nombre o dirección…').fill('zzzz');
    await page.locator('.buscador-lista li').first().getByRole('button', { name: /No encuentra su puesto/ }).waitFor();
    await page.getByPlaceholder('Busca por nombre o dirección…').fill('');
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByText(/Elige el puesto\. Si no está en la lista/).waitFor();
    await page.getByLabel('Localidad').selectOption('');
  });

  await paso('registro completo con puesto de la lista oficial', async () => {
    await page.getByLabel('Cédula').fill('80.123.456');
    await page.getByLabel('Nombres').fill('María Fernanda');
    await page.getByText('Escribe el nombre.').waitFor({ state: 'detached', timeout: 2000 });
    await page.getByLabel('Apellidos').fill('Prueba Demo');
    await page.getByRole('button', { name: 'Femenino' }).click();
    await page.getByRole('button', { name: 'Solo la edad' }).click();
    await page.getByLabel('Edad en años').fill('34');
    // Barrio donde vive: lista oficial, se busca escribiendo
    await page.getByPlaceholder('Escribe el nombre del barrio…').fill('cedri');
    await page.getByRole('option', { name: /^Cedritos.*Usaquén/ }).click();
    await page.locator('.elegido', { hasText: 'Cedritos' }).waitFor();
    await page.getByLabel('Localidad').selectOption({ label: 'Usaquén' });
    await page.getByPlaceholder('Busca por nombre o dirección…').fill('servita');
    await page.getByRole('option', { name: /SERVITA/ }).click();
    await page.getByLabel(/^Mesa/).fill('5');
    await page.getByLabel(/La persona autoriza/).check();
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByText('Escribe el celular: es obligatorio.').waitFor();
    await page.getByLabel('Celular').fill('6011234567');
    await page.getByText('El celular debe tener 10 dígitos y empezar por 3.').waitFor();
    await page.getByLabel('Celular').fill('300 123 4567');
    await page.screenshot({ path: join(capturas, '03-registro-lleno.png'), fullPage: true });
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByText('quedó registrada').waitFor();
    await page.getByText('Lugar de votación confirmado: SERVITA').waitFor();
    assert.equal(await page.getByLabel('Cédula').inputValue(), '', 'el formulario se limpia');
    assert.equal(await page.locator('.elegido', { hasText: 'Cedritos' }).count(), 0, 'el barrio se limpia');
    assert.equal(await page.getByLabel('Localidad').inputValue() !== '', true, 'conserva la localidad');
    await page.screenshot({ path: join(capturas, '04-registro-ok.png') });
  });

  await paso('la misma cédula no se puede registrar dos veces', async () => {
    await page.getByLabel('Cédula').fill('80123456');
    await page.getByLabel('Nombres').fill('Otra');
    await page.getByRole('button', { name: 'Masculino' }).click();
    await page.getByRole('button', { name: 'Fecha de nacimiento' }).click();
    await page.getByLabel('Fecha de nacimiento').fill('1980-02-02');
    await page.getByLabel('Celular').fill('3001234568');
    await page.getByLabel('Localidad').selectOption({ label: 'Usaquén' });
    if (await page.getByRole('button', { name: 'Cambiar', exact: true }).count() === 0) {
      await page.getByPlaceholder('Busca por nombre o dirección…').fill('servita');
      await page.getByRole('option', { name: /SERVITA/ }).click();
    }
    await page.getByLabel(/La persona autoriza/).check();
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByText('Esta cédula ya está registrada.').waitFor();
  });

  await paso('menor de edad: no deja registrar', async () => {
    await page.getByLabel('Cédula').fill('99999991');
    const hace15 = new Date(Date.now() - 15 * 365.25 * 864e5).toISOString().slice(0, 10);
    await page.getByLabel('Fecha de nacimiento').fill(hace15);
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByText('Debe ser mayor de edad.').waitFor();
  });

  await paso('"Otro" con el nombre oficial: sugiere el puesto correcto', async () => {
    await page.getByLabel('Localidad').selectOption({ label: 'Usaquén' });
    if (await page.getByRole('button', { name: 'Cambiar', exact: true }).count()) await page.getByRole('button', { name: 'Cambiar', exact: true }).click();
    await page.getByRole('button', { name: /No encuentra su puesto/ }).click();
    await page.getByLabel('Nombre del puesto como le aparece').fill('Servita');
    await page.getByText('¿Es').waitFor();
    await page.screenshot({ path: join(capturas, '05-otro-sugerencia.png'), fullPage: true });
    await page.getByRole('button', { name: 'Sí, es ese' }).click();
    await page.locator('.elegido').getByText('SERVITA').waitFor();
  });

  await paso('"Otro" con un nombre desconocido: queda para revisión', async () => {
    await page.getByRole('button', { name: 'Cambiar', exact: true }).click();
    await page.getByRole('button', { name: /No encuentra su puesto/ }).click();
    await page.getByLabel('Nombre del puesto como le aparece').fill('Colegio de las Palmas Sede Norte');
    await page.getByLabel(/^Mesa/).fill('2');
    await page.getByLabel('Cédula').fill('99999992');
    await page.getByLabel('Celular').fill('3001234569');
    await page.getByLabel('Fecha de nacimiento').fill('1975-05-05');
    await page.getByLabel(/La persona autoriza/).check();
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByText('El puesto quedó para revisión del administrador.').waitFor();
  });

  await paso('importar mi lista: solo plantilla oficial, con aviso legal y todo a su nombre', async () => {
    await page.getByRole('link', { name: 'Importar mi lista' }).click();
    await page.getByRole('heading', { name: 'Importar mi lista' }).waitFor();
    const { libro } = await leerDescarga(page, () => page.getByRole('button', { name: 'Descargar la plantilla' }).click());
    assert.deepEqual(libro.worksheets.map((h) => h.name), ['Registros', 'Instrucciones', 'Puestos oficiales', 'Control', 'Listas']);
    const hoja = libro.getWorksheet('Registros');
    assert.equal(hoja.getRow(1).values.slice(1).includes('Cédula del líder'), false, 'el líder no asigna a otros');
    // Un Excel cualquiera no sirve
    await page.getByRole('button', { name: 'Elegir el archivo' }).click();
    await page.getByRole('dialog', { name: /aviso legal/ }).waitFor();
    assert.ok(await page.getByRole('button', { name: 'Aceptar y elegir el archivo' }).isDisabled(), 'sin aceptar no sigue');
    await page.getByLabel(/Leí el aviso y declaro/).check();
    let [selector] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Aceptar y elegir el archivo' }).click()]);
    await selector.setFiles(excel);
    await page.getByText(/no es la plantilla oficial/).waitFor();
    // La plantilla con títulos cambiados tampoco
    hoja.spliceRows(2, 1);
    hoja.getRow(1).getCell(2).value = 'Nombre completo';
    const mala = join(capturas, 'mi-lista-mala.xlsx');
    await libro.xlsx.writeFile(mala);
    [selector] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Elegir el archivo' }).click()]);
    await selector.setFiles(mala);
    await page.getByText(/títulos de las columnas de la plantilla fueron cambiados/).waitFor();
    // La plantilla bien llena
    hoja.getRow(1).getCell(2).value = 'Nombres';
    hoja.addRow(['52111222', 'Lucía', 'Gómez', 'Femenino', '', 44, '3005556677', 'Usaquén', 'Usaquén', 'SERVITA', '', 2]);
    hoja.addRow(['52111223', 'Sin', 'Puesto', 'Masculino', '', 50, '3005556678', '', '', '', '', '']);
    const buena = join(capturas, 'mi-lista.xlsx');
    await libro.xlsx.writeFile(buena);
    [selector] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Elegir el archivo' }).click()]);
    await selector.setFiles(buena);
    await page.getByText('Todas estas personas quedarán registradas a tu nombre.').waitFor();
    assert.equal(await page.getByLabel(/Líder al que se asignan/).count(), 0);
    await page.screenshot({ path: join(capturas, '07-lider-importar.png'), fullPage: true });
    await page.getByRole('button', { name: /^Revisar 2 filas$/ }).click();
    await page.getByText('falta el puesto de votación (columna Puesto)').waitFor();
    await page.getByRole('button', { name: 'Importar 1 personas' }).click();
    await page.getByText('1 personas importadas.').waitFor();
  });

  await paso('mis registrados: búsqueda por cédula', async () => {
    await page.getByRole('link', { name: 'Mis registros', exact: true }).click();
    await page.getByLabel('Buscar').fill('80123456');
    await page.getByText('María Fernanda Prueba Demo').waitFor();
    await page.screenshot({ path: join(capturas, '06-mis-registrados.png'), fullPage: true });
  });

  await paso('el líder no puede abrir secciones de administración', async () => {
    await page.goto(`${base}/equipo`);
    await page.getByRole('heading', { name: /Hola/ }).waitFor();
  });
  await ctx.close();
}

console.log('Administrador (escritorio)');
{
  const { ctx, page } = await sesion('admin', escritorio);
  await page.locator('.barra-h').first().waitFor();
  await page.screenshot({ path: join(capturas, '10-admin-inicio.png'), fullPage: true });

  await paso('bandeja de revisión: agrupa y resuelve aprendiendo el nombre', async () => {
    await page.getByRole('link', { name: /Puestos por revisar/ }).click();
    await page.getByRole('heading', { name: 'Puestos por revisar' }).waitFor();
    await page.locator('.tarjeta h2').first().waitFor();
    await page.screenshot({ path: join(capturas, '11-revision.png'), fullPage: true });
    // La demo guarda los datos por pestaña: se usa un grupo de los datos de ejemplo
    const primera = page.locator('.tarjeta', { has: page.locator('h2') }).filter({ has: page.getByRole('button', { name: /Elegir puesto|Es otro puesto/ }) }).first();
    const titulo = await primera.locator('h2').innerText();
    const tarjeta = page.locator('.tarjeta', { has: page.getByRole('heading', { name: titulo, exact: true }) });
    await tarjeta.getByRole('button', { name: /Elegir puesto|Es otro puesto/ }).click();
    await tarjeta.getByRole('option').first().click();
    const elegido = (await tarjeta.locator('.elegido strong').innerText()).trim();
    await tarjeta.getByRole('button', { name: 'Confirmar' }).click();
    await page.getByText(new RegExp(`ubicadas? en ${elegido.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\. Nombre aprendido\\.`)).waitFor();
    await page.getByRole('heading', { name: titulo, exact: true }).waitFor({ state: 'detached', timeout: 5000 });
    await page.waitForTimeout(500);  // tras recargar la bandeja, el grupo no vuelve
    assert.equal(await page.getByRole('heading', { name: titulo, exact: true }).count(), 0, 'el grupo desaparece');
  });

  await paso('importar Excel: lee, valida y reporta sin guardar', async () => {
    await page.getByRole('link', { name: 'Importar Excel' }).click();
    await page.getByLabel('Archivo de Excel (.xlsx)').setInputFiles(excel);
    await page.getByText('5 filas con datos').waitFor();
    await page.getByText(/Cédula → Cédula/).waitFor();
    await page.getByLabel(/Líder al que se asignan/).selectOption({ label: 'Germán Ríos' });
    await page.screenshot({ path: join(capturas, '12-importar-leido.png'), fullPage: true });
    await page.getByRole('button', { name: 'Revisar 5 filas' }).click();
    await page.getByText('entrarán').waitFor();
    const cifra = async (etiqueta) => Number((await page.locator('.cifra', { hasText: etiqueta }).locator('.valor').innerText()).replace(/\D/g, ''));
    assert.equal(await cifra('entrarán'), 3);
    assert.equal(await cifra('con errores'), 1);
    assert.equal(await cifra('duplicadas'), 1);
    await page.getByText('cédula inválida: "12345+6-"').waitFor();
    await page.screenshot({ path: join(capturas, '13-importar-reporte.png'), fullPage: true });
  });

  await paso('importar Excel: confirma solo las válidas', async () => {
    await page.getByRole('button', { name: 'Importar 3 personas' }).click();
    await page.getByText('3 personas importadas.').waitFor();
  });

  await paso('crear líder', async () => {
    await page.getByRole('link', { name: 'Líderes' }).click();
    await page.getByRole('button', { name: 'Nuevo líder' }).click();
    await page.getByLabel('Nombre').fill('Líder Nuevo Prueba');
    await page.getByLabel(/Meta de personas/).fill('30');
    await page.getByRole('button', { name: 'Crear líder' }).click();
    await page.getByText('Líder Nuevo Prueba quedó creado.').waitFor();
    await page.screenshot({ path: join(capturas, '14-lideres.png'), fullPage: true });
  });

  await paso('equipo: dar acceso a un líder existente', async () => {
    await page.getByRole('link', { name: 'Equipo' }).click();
    await page.getByRole('button', { name: 'Invitar a alguien' }).click();
    await page.getByLabel('Correo').fill('nuevo.lider@demo.co');
    await page.getByLabel('Nombre', { exact: true }).fill('Líder Nuevo Prueba');
    await page.getByRole('radio', { name: /^Líder/ }).check();
    await page.getByLabel('Ficha de líder').selectOption({ label: 'Líder Nuevo Prueba (ya existe, sin usuario)' });
    await page.getByRole('button', { name: 'Enviar invitación' }).click();
    await page.getByText('Invitación enviada a nuevo.lider@demo.co').waitFor();
    const fila = page.locator('tr', { hasText: 'nuevo.lider@demo.co' });
    assert.match(await fila.innerText(), /Invitación enviada/);
    await page.screenshot({ path: join(capturas, '15-equipo.png'), fullPage: true });
  });
  await paso('ver como líder: su panel, sus datos y solo lectura', async () => {
    await page.locator('.barra').getByRole('button', { name: 'Ver como' }).click();
    await page.locator('.lista-opciones button', { hasText: 'Líder Demo' }).click();
    await page.getByText(/Estás viendo el panel como/).waitFor();
    const menu = await page.getByRole('navigation', { name: 'Secciones' }).innerText();
    assert.match(menu, /Mis registros/);
    assert.match(menu, /Mi enlace y QR/);
    assert.doesNotMatch(menu, /Equipo|Importar Excel/);
    await page.screenshot({ path: join(capturas, '16-ver-como-lider.png'), fullPage: true });
    // Intentar registrar: la vista no deja escribir
    await page.getByRole('link', { name: 'Registrar persona' }).first().click();
    await page.getByLabel('Líder que registra').selectOption({ label: 'Líder Demo' }).catch(() => {});
    await page.getByLabel('Cédula').fill('99999995');
    await page.getByLabel('Celular').fill('3001234570');
    await page.getByLabel('Nombres').fill('No');
    await page.getByRole('button', { name: 'Femenino' }).click();
    await page.getByLabel('Fecha de nacimiento').fill('1980-01-01');
    await page.getByLabel('Localidad').selectOption({ label: 'Usaquén' });
    if (await page.getByRole('button', { name: 'Cambiar', exact: true }).count() === 0) {
      await page.getByPlaceholder('Busca por nombre o dirección…').fill('servita');
      await page.getByRole('option', { name: /SERVITA/ }).click();
    }
    await page.getByLabel(/La persona autoriza/).check();
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByText(/solo lectura/).first().waitFor();
    await page.getByRole('button', { name: 'Volver a mi panel' }).click();
    await page.getByRole('heading', { name: 'Equipo' }).waitFor();
    assert.equal(await page.getByText(/Estás viendo el panel como/).count(), 0);
  });
  await ctx.close();
}

console.log('Enlace del líder y formulario público (móvil)');
{
  const { ctx, page } = await sesion('lider', movil);
  let url;
  await paso('el líder ve su enlace con QR', async () => {
    await page.getByRole('link', { name: /Mi enlace y QR/ }).first().click();
    await page.locator('.qr svg').waitFor();
    url = (await page.locator('.caja-enlace').innerText()).trim();
    assert.match(url, /\/r\/\w+/);
    await page.screenshot({ path: join(capturas, '17-mi-enlace.png'), fullPage: true });
  });
  await ctx.close();
  const publico = await navegador.newContext({ viewport: movil, locale: 'es-CO' });
  const p = await publico.newPage();
  p.on('pageerror', (e) => erroresConsola.push(`[publico] ${e.message}`));
  await paso('formulario público: valida y registra sin iniciar sesión', async () => {
    await p.goto(base + new URL(url).pathname);
    await p.getByText('Te invita').waitFor();
    await p.getByRole('button', { name: 'Registrarme' }).click();
    await p.getByRole('alert').waitFor();
    await p.getByLabel('Cédula').fill('99999996');
    await p.getByLabel('Celular').fill('3001234571');
    await p.getByLabel('Nombres').fill('Persona');
    await p.getByLabel('Apellidos').fill('Del Enlace');
    await p.getByRole('button', { name: 'Masculino' }).click();
    await p.getByLabel('Fecha de nacimiento').fill('1990-03-03');
    await p.getByLabel(/Autorizo el tratamiento/).check();
    await p.getByRole('button', { name: 'Registrarme' }).click();
    await p.getByText('Elige la localidad donde votas.').waitFor();
    await p.getByLabel('Localidad').selectOption({ label: 'Usaquén' });
    await p.locator('.buscador-lista li').first().getByRole('button', { name: /No encuentras tu puesto/ }).click();
    await p.getByLabel('Nombre del puesto como te aparece').fill('Colegio del barrio');
    await p.screenshot({ path: join(capturas, '18-formulario-publico.png'), fullPage: true });
    await p.getByRole('button', { name: 'Registrarme' }).click();
    await p.getByText('¡Gracias! Tu registro quedó listo.').waitFor();
  });
  await paso('evento público: un asistente nuevo se registra con el QR', async () => {
    await p.goto(base + '/e/demoevento1');
    await p.getByRole('heading', { name: 'Registra tu asistencia' }).waitFor();
    await p.getByLabel('Cédula').fill('99999997');
    await p.getByLabel('Celular').fill('3001234572');
    await p.getByLabel('Nombres').fill('Asistente');
    await p.getByLabel('Apellidos').fill('Nuevo');
    await p.getByRole('button', { name: 'Femenino' }).click();
    await p.getByLabel('Edad').fill('29');
    await p.getByLabel(/Autorizo el tratamiento/).check();
    await p.screenshot({ path: join(capturas, '53-evento-publico.png'), fullPage: true });
    await p.getByRole('button', { name: 'Registrar asistencia' }).click();
    await p.getByText('¡Gracias por venir!').waitFor();
  });
  await paso('política de datos pública: el titular radica una solicitud', async () => {
    await p.goto(base + '/privacidad/demo');
    await p.getByRole('heading', { name: 'Tus derechos' }).waitFor();
    await p.getByRole('button', { name: 'Que borren mis datos' }).click();
    await p.getByLabel('Cédula').fill('99999996');
    await p.getByLabel('Nombre completo').fill('Persona Del Enlace');
    await p.getByLabel(/Celular o correo/).fill('3001234571');
    await p.screenshot({ path: join(capturas, '19-privacidad.png'), fullPage: true });
    await p.getByRole('button', { name: 'Enviar solicitud' }).click();
    assert.match(await p.locator('.radicado').innerText(), /^[0-9A-F]{8}$/);
  });
  await publico.close();
}

console.log('Candidato (móvil)');
{
  const { ctx, page } = await sesion('candidato', movil, 'Así va tu campaña');
  await paso('"Mi campaña": una sola página simple y un menú mínimo', async () => {
    const menu = await page.getByRole('navigation', { name: 'Secciones' }).innerText();
    assert.doesNotMatch(menu, /Personas|Registrar|Líderes|Análisis|Metas|Eventos|E14/);
    assert.match(menu, /Mi campaña/);
    await page.locator('.mc-grande').waitFor();
    assert.match(await page.locator('.mc-grande').innerText(), /\d/);
    await page.getByRole('heading', { name: 'Donde eres más fuerte' }).waitFor();
    for (const t of ['Total acumulado', '¿Con quién contamos?', 'Quiénes te apoyan', 'Simpatizantes por localidad', 'Cómo van los líderes']) {
      await page.getByRole('heading', { name: t }).waitFor();
    }
    await page.screenshot({ path: join(capturas, '19-candidato-mi-campana.png'), fullPage: true });
  });
  await paso('vista avanzada: un toque agrega análisis, metas y E14; se puede volver', async () => {
    await page.getByRole('button', { name: 'Activar la vista avanzada' }).click();
    const menu = page.getByRole('navigation', { name: 'Secciones' });
    await menu.getByRole('link', { name: 'Análisis' }).waitFor();
    assert.match(await menu.innerText(), /Metas[\s\S]*Resultados E14/);
    assert.ok(await page.locator('.mc-mas-enlace').count() >= 5);
    assert.doesNotMatch(await menu.innerText(), /Personas|Registrar/);
    await page.screenshot({ path: join(capturas, '19b-candidato-avanzada.png'), fullPage: true });
    await menu.getByRole('button', { name: 'Simple' }).click();
    await menu.getByRole('link', { name: 'Análisis' }).waitFor({ state: 'detached' });
  });
  await paso('el mapa sigue a un toque y solo ve agregados', async () => {
    await page.getByRole('link', { name: 'Mapa y detalle' }).first().click();
    await page.getByRole('heading', { name: 'Resumen de la campaña' }).waitFor();
    await page.locator('.leaflet-interactive').first().waitFor();
    assert.ok(await page.locator('.leaflet-interactive').count() > 10, 'hay puestos en el mapa');
    assert.equal(await page.locator('.piramide-fila').count(), 6);
    await page.locator('.en-vivo').waitFor();
    assert.ok(await page.locator('.app.ejecutivo').count(), 'el candidato usa el tema ejecutivo');
    await page.screenshot({ path: join(capturas, '20-candidato-tablero.png'), fullPage: true });
  });
  await paso('filtros: sexo y localidad cambian las cifras', async () => {
    const total = async () => Number((await page.locator('.cifra-tarjeta .valor').first().innerText()).replace(/\D/g, ''));
    const todos = await total();
    await page.getByRole('button', { name: 'Mujeres', exact: true }).click();
    const mujeres = await total();
    assert.ok(mujeres > 0 && mujeres < todos, `${mujeres} < ${todos}`);
    await page.getByLabel('Localidad').selectOption({ label: 'Kennedy' });
    await page.getByRole('heading', { name: 'Simpatizantes por UPZ' }).waitFor();
    const barrasUpz = await page.locator('.tarjeta', { has: page.getByRole('heading', { name: 'Simpatizantes por UPZ' }) }).locator('.barra-h').count();
    assert.ok(barrasUpz > 1, `barras UPZ: ${barrasUpz}`);
    const tarjetaBarrios = page.locator('.tarjeta', { has: page.getByRole('heading', { name: /Barrios con más simpatizantes/ }) });
    assert.ok(await tarjetaBarrios.locator('.barra-h').count() > 1, 'barrios de Kennedy');
    const enKennedy = await total();
    assert.ok(enKennedy < mujeres, `${enKennedy} < ${mujeres}`);
    await page.screenshot({ path: join(capturas, '21-candidato-filtros.png'), fullPage: true });
    // UPZ: solo las de la localidad elegida, y reduce las cifras
    const opciones = await page.locator('label.campo', { hasText: 'UPZ' }).locator('select').locator('option').allTextContents();
    assert.ok(opciones.includes('Kennedy Central') && !opciones.includes('Usaquen'), `opciones: ${JSON.stringify(opciones)}`);
    await page.locator('label.campo', { hasText: 'UPZ' }).locator('select').selectOption({ label: 'Kennedy Central' });
    await page.waitForFunction((n) => Number(document.querySelector('.cifra-tarjeta .valor').textContent.replace(/\D/g, '')) < n, enKennedy);
    await page.screenshot({ path: join(capturas, '21b-candidato-upz.png'), fullPage: true });
    await page.getByRole('button', { name: 'Quitar filtros' }).click();
    assert.equal(await total(), todos);
  });
  await paso('no puede abrir el listado de personas', async () => {
    await page.goto(`${base}/personas`);
    await page.getByRole('heading', { name: 'Así va tu campaña' }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Personas' }).count(), 0);
  });
  await ctx.close();
}

console.log('Coordinador (escritorio)');
{
  const { ctx, page } = await sesion('coordinador', escritorio);
  await paso('el coordinador abre el tablero desde el menú', async () => {
    await page.getByRole('link', { name: 'Tablero' }).click();
    await page.locator('.leaflet-interactive').first().waitFor();
    await page.screenshot({ path: join(capturas, '22-tablero-escritorio.png'), fullPage: true });
  });
  await ctx.close();
}

console.log('E14: digitador (móvil)');
{
  const { ctx, page } = await sesion('digitador', movil);
  await paso('el digitador solo ve la pestaña de digitar', async () => {
    await page.getByRole('link', { name: /Digitar mesas/ }).click();
    await page.getByRole('heading', { name: /^Avance:/ }).waitFor();
    assert.deepEqual(await page.getByRole('tab').allInnerTexts(), ['¿Cómo funciona?', 'Digitar', 'Lectura automática', 'Subir Excel']);
    assert.equal(await page.getByRole('tab', { selected: true }).innerText(), 'Digitar');
    const menu = await page.getByRole('navigation', { name: 'Secciones' }).innerText();
    assert.doesNotMatch(menu, /Personas|Registrar|Tablero/);
  });
  await paso('digita como un formulario: localidad, puesto, mesa y votos', async () => {
    // Busca un puesto con al menos dos mesas pendientes para ver que pasa a la siguiente
    await page.getByLabel('1. Localidad').locator('option').nth(1).waitFor({ state: 'attached' });
    const opciones = (await page.getByLabel('1. Localidad').locator('option').allInnerTexts()).filter((o) => /\(\d+ mesas?\)/.test(o))
      .sort((a, b) => Number(b.match(/\((\d+)/)[1]) - Number(a.match(/\((\d+)/)[1]));
    let puesto = null;
    for (const o of opciones) {
      await page.getByLabel('1. Localidad').selectOption({ label: o });
      await page.locator('.buscador-lista li button').first().waitFor();
      const candidato = page.locator('.buscador-lista li button').filter({ hasText: /([2-9]|\d{2,}) mesas pendientes/ });
      if (await candidato.count()) { puesto = candidato.first(); break; }
    }
    assert.ok(puesto, 'hay un puesto con varias mesas pendientes');
    await puesto.click();
    const elegida = (await page.locator('.opcion[aria-pressed=true]').innerText()).trim();
    await page.getByLabel(/^4\. Votos/).fill('7');
    await page.getByLabel(/^4\. Votos/).press('Enter');
    await page.getByText(`${elegida} de`).first().waitFor();
    await page.getByText('7 votos guardados').waitFor();
    const siguiente = (await page.locator('.opcion[aria-pressed=true]').innerText()).trim();
    assert.notEqual(siguiente, elegida, 'pasó a la siguiente mesa del puesto');
    assert.equal(await page.evaluate(() => document.activeElement?.type), 'number');
    await page.screenshot({ path: join(capturas, '30-e14-digitar.png'), fullPage: true });
  });
  await paso('no acepta valores inválidos', async () => {
    await page.getByLabel(/^4\. Votos/).fill('5000');
    await page.getByRole('button', { name: 'Guardar y seguir' }).click();
    await page.getByText(/Escribe los votos: un número de 0 a 1000/).waitFor();
    await page.getByLabel(/^4\. Votos/).fill('');
  });
  await paso('corrige lo que digitó', async () => {
    await page.getByRole('button', { name: 'Ver y corregir' }).click();
    await page.getByRole('button', { name: 'Corregir' }).first().click();
    await page.getByLabel('Votos corregidos').fill('8');
    await page.getByRole('button', { name: 'Guardar' }).last().click();
    await page.getByRole('cell', { name: '8', exact: true }).first().waitFor();
  });
  await ctx.close();
}

console.log('E14: lectura automática (digitador)');
{
  const { ctx, page } = await sesion('digitador', escritorio);
  await page.goto(`${base}/e14?vista=lecturas`);
  await paso('ve las cifras y la cola con el recorte de la mesa', async () => {
    await page.getByRole('heading', { name: 'Revisar con la imagen' }).waitFor();
    await page.locator('.lectura-imagen img').waitFor();
    assert.equal(await page.getByRole('button', { name: /Subir/ }).count(), 0, 'el digitador no sube lecturas');
    await page.screenshot({ path: join(capturas, '35-e14-lecturas.png'), fullPage: true });
  });
  await paso('confirma una lectura y pasa a la siguiente', async () => {
    const quedan = async () => Number((await page.getByText(/^quedan \d+/).innerText()).match(/\d+/)[0]);
    const antes = await quedan();
    const donde = await page.locator('.lectura-donde strong').innerText();
    await page.getByLabel('Votos que se ven en la imagen').fill('12');
    await page.getByLabel('Votos que se ven en la imagen').press('Enter');
    await page.getByText(/12 votos guardados/).waitFor();
    assert.equal(await quedan(), antes - 1);
    assert.notEqual(await page.locator('.lectura-donde strong').innerText(), donde);
  });
  await ctx.close();
}

console.log('E14 por Excel (digitador)');
{
  const { ctx, page } = await sesion('digitador', escritorio);
  await page.goto(`${base}/e14?vista=excel`);
  let plantilla;
  await paso('descarga la plantilla con las mesas y sus códigos oficiales', async () => {
    const { libro, nombre } = await leerDescarga(page, () => page.getByRole('button', { name: 'Plantilla: mesas con simpatizantes' }).click());
    assert.match(nombre, /^Plantilla_E14_mesas_con_simpatizantes_/);
    const hoja = libro.getWorksheet('E14');
    assert.deepEqual(hoja.getRow(1).values.slice(1), ['Localidad', 'Zona', 'Código de puesto', 'Puesto', 'Mesa', 'Votos E14', 'Observación']);
    assert.ok(hoja.rowCount > 20, `${hoja.rowCount} filas`);
    assert.ok(libro.getWorksheet('Instrucciones'));
    plantilla = libro;
  });
  await paso('sube la plantilla llena: revisión fila por fila y luego guarda', async () => {
    const hoja = plantilla.getWorksheet('E14');
    hoja.getRow(2).getCell(6).value = 3;
    hoja.getRow(3).getCell(6).value = 0;
    hoja.getRow(4).getCell(6).value = 'muchos';           // error
    hoja.getRow(5).getCell(6).value = 2;
    hoja.addRow(['Usaquén', '01', '01', '', 999, 4]);      // mesa inexistente (por códigos)
    hoja.addRow(['Kennedy', '08', '01', 'COLEGIO EL FERROL LA PAZ IED', 1, 2]); // el código no es de ese puesto (El Ferrol es 08-B4)
    const ruta = join(capturas, 'e14-lleno.xlsx');
    await plantilla.xlsx.writeFile(ruta);
    await page.getByLabel('Archivo de Excel (.xlsx)').setInputFiles(ruta);
    await page.getByText(/Votos E14 → votos/).waitFor();
    await page.getByRole('button', { name: /^Revisar \d+ filas$/ }).click();
    await page.getByRole('heading', { name: '3. Revisa y confirma' }).waitFor();
    const cifra = async (t) => Number((await page.locator('.cifra', { hasText: t }).locator('.valor').innerText()).replace(/\D/g, ''));
    assert.equal(await cifra('mesas nuevas'), 3);
    assert.equal(await cifra('con error'), 3);
    await page.getByText('votos inválidos: "muchos"').waitFor();
    await page.getByText(/la mesa 999 no existe/).waitFor();
    await page.getByText(/el código 08-01 es "COLEGIO DISTRITAL CLASS SEDE A", no "COLEGIO EL FERROL LA PAZ IED"/).waitFor();
    await page.screenshot({ path: join(capturas, '34-e14-excel-reporte.png'), fullPage: true });
    await page.getByRole('button', { name: 'Guardar 3 mesas' }).click();
    await page.getByText(/^Guardado\./).waitFor();
  });
  await paso('subir el mismo archivo otra vez no cuenta como segunda verificación', async () => {
    await page.getByLabel('Archivo de Excel (.xlsx)').setInputFiles(join(capturas, 'e14-lleno.xlsx'));
    await page.getByRole('button', { name: /^Revisar \d+ filas$/ }).click();
    await page.getByRole('heading', { name: '3. Revisa y confirma' }).waitFor();
    const nuevas = Number((await page.locator('.cifra', { hasText: 'mesas nuevas' }).locator('.valor').innerText()).replace(/\D/g, ''));
    assert.equal(nuevas, 0);
    assert.ok(await page.getByRole('button', { name: 'Guardar 0 mesas' }).isDisabled());
  });
  await ctx.close();
}

console.log('E14: administrador (escritorio)');
{
  const { ctx, page } = await sesion('admin', escritorio);
  await page.getByRole('link', { name: 'E14' }).click();
  await paso('resultados: cumplimiento, líderes y detalle por mesa', async () => {
    await page.locator('.cifra-tarjeta', { hasText: 'de cumplimiento' }).waitFor();
    assert.ok(await page.locator('tbody tr').count() >= 3, 'hay líderes');
    await page.getByRole('tab', { name: 'Por puesto' }).click();
    const enlace = page.locator('tbody .enlace').first();
    const nombre = await enlace.innerText();
    await enlace.click();
    try {
      await page.locator('table table th', { hasText: 'Votos E14' }).waitFor({ timeout: 10000 });
    } catch (e) {
      const texto = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
      const i = texto.indexOf(nombre);
      throw new Error(`No apareció el detalle de "${nombre}". Pantalla: ${texto.slice(Math.max(0, i - 100), i + 400)}`);
    }
    await page.screenshot({ path: join(capturas, '31-e14-resultados.png'), fullPage: true });
  });
  await paso('¿cómo funciona?: recorrido con imágenes de ejemplo y descargas', async () => {
    await page.getByRole('tab', { name: '¿Cómo funciona?' }).click();
    await page.getByRole('heading', { name: 'El recorrido de una mesa' }).waitFor();
    assert.equal(await page.locator('.e14-flujo > li').count(), 5);
    await page.waitForFunction(() => [...document.querySelectorAll('.e14-flujo img')].every((i) => i.complete && i.naturalWidth > 0));
    assert.ok(await page.getByRole('link', { name: /Paquete del lector/ }).count());
    await page.screenshot({ path: join(capturas, '36-e14-como-funciona.png'), fullPage: true });
    await page.getByRole('button', { name: 'Ir a Lectura automática' }).click();
    await page.getByRole('heading', { name: /Subir lecturas del lector/ }).waitFor();
  });
  await paso('lectura automática: el admin sube el CSV del lector', async () => {
    await page.getByRole('button', { name: 'Subir', exact: true }).click();
    const csv = join(capturas, 'lecturas.csv');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(csv, 'zona,codigo_puesto,mesa,votos,alterno,confianza,metodo,documento,recorte,motivo\n01,01,1,14,,0.97,svm,,,\n01,01,2,3,8,0.6,svm,,,dígito dudoso\n');
    await page.getByLabel(/1\. Archivo de lecturas/).setInputFiles(csv);
    await page.getByRole('button', { name: 'Cargar' }).click();
    await page.getByText(/^Listo: \d+ claras/).waitFor();
  });
  await paso('diferencias: el admin elige el valor correcto', async () => {
    const pestana = page.getByRole('tab', { name: /^Diferencias/ });
    const antes = Number(((await pestana.innerText()).match(/\((\d+)\)/) ?? [0, 0])[1]);
    assert.ok(antes > 0, 'hay mesas con diferencia en los datos de ejemplo');
    await pestana.click();
    await page.locator('.tarjeta h3').first().waitFor();
    await page.screenshot({ path: join(capturas, '32-e14-diferencias.png'), fullPage: true });
    await page.locator('.tarjeta', { has: page.locator('h3') }).first().getByRole('button', { name: /votos/ }).first().click();
    await page.getByText(/quedó con \d+ votos/).waitFor();
    await page.waitForTimeout(300);
    const despues = Number(((await page.getByRole('tab', { name: /^Diferencias/ }).innerText()).match(/\((\d+)\)/) ?? [0, 0])[1]);
    assert.equal(despues, antes - 1);
  });
  await paso('crear una elección nueva', async () => {
    await page.getByRole('tab', { name: 'Elecciones' }).click();
    await page.getByLabel('Nombre').fill('Cámara 2026 prueba');
    await page.getByRole('button', { name: 'Simple' }).click();
    await page.getByRole('button', { name: 'Crear elección' }).click();
    await page.getByText('Elección “Cámara 2026 prueba” creada.').waitFor();
    await page.getByLabel('Elección').waitFor();
  });
  await ctx.close();
}

console.log('Análisis y exportes (administrador)');
{
  const { ctx, page } = await sesion('admin', escritorio);
  await page.getByRole('link', { name: 'Análisis' }).click();
  await paso('jerarquía: localidad → puesto → mesa, cruzado con E14', async () => {
    await page.getByRole('tab', { name: 'Territorio' }).click();
    await page.getByRole('navigation', { name: 'Nivel' }).waitFor();
    // Las barras llevan al detalle; las tablas largas están plegadas
    assert.equal(await page.locator('details.plegable-simple[open]').count(), 0);
    await page.locator('.barra-h.elegible').first().click();
    await page.getByText(/puestos con simpatizantes$/).waitFor();
    await page.locator('.barra-h.elegible').first().click();
    await page.locator('th', { hasText: 'Votos E14' }).first().waitFor();
    await page.screenshot({ path: join(capturas, '40-analisis-mesas.png'), fullPage: true });
    const { libro } = await leerDescarga(page, () => page.getByRole('button', { name: 'Exportar a Excel' }).click());
    assert.equal(libro.worksheets[0].getRow(1).getCell(1).value, 'Mesa');
  });
  await paso('calidad de datos y rendimiento de líderes', async () => {
    await page.getByRole('tab', { name: 'Calidad de los datos' }).click();
    await page.getByText(/con puesto y mesa confirmados/).waitFor();
    await page.getByRole('tab', { name: 'Líderes', exact: true }).click();
    await page.getByText('Tabla de líderes').click();
    await page.getByLabel('Ordenar por').selectOption('cumplimiento');
    await page.screenshot({ path: join(capturas, '41-analisis-lideres.png'), fullPage: true });
  });
  await paso('simulación: el escenario cambia la proyección', async () => {
    await page.getByRole('tab', { name: 'Simulación' }).click();
    const proyectado = async () => Number((await page.locator('.sim-numero', { hasText: 'proyectados' }).locator('span').first().innerText()).replace(/\D/g, ''));
    const moderado = await proyectado();
    await page.getByRole('button', { name: 'Optimista' }).click();
    assert.ok(await proyectado() > moderado);
    await page.getByText('Ajustar los supuestos').click();
    await page.getByLabel('Gente nueva por su cuenta (%)').fill('0');
    assert.equal(await page.getByRole('button', { name: 'Personalizado' }).getAttribute('aria-pressed'), 'true');
    // Las tablas de detalle suman exactamente el total proyectado
    await page.getByText('Ver el detalle por localidad y por líder').click();
    const totales = await page.locator('tr', { hasText: /^Total/ }).allInnerTexts();
    const proyectadoAhora = await proyectado();
    for (const t of totales) assert.equal(Number(t.split('\t')[2].replace(/\D/g, '')), proyectadoAhora);
    const futuro = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    await page.getByLabel('Fecha límite').fill(futuro);
    await page.getByText(/A ese ritmo, en \d+ días/).waitFor();
    await page.screenshot({ path: join(capturas, '42-simulacion.png'), fullPage: true });
  });
  await paso('plantilla de registros con instrucciones y puestos oficiales', async () => {
    await page.getByRole('link', { name: 'Importar Excel' }).click();
    const { libro } = await leerDescarga(page, () => page.getByRole('button', { name: 'Descargar plantilla de registros' }).click());
    assert.deepEqual(libro.worksheets.map((h) => h.name), ['Registros', 'Instrucciones', 'Puestos oficiales', 'Control', 'Listas']);
    assert.equal(libro.getWorksheet('Puestos oficiales').rowCount, 1084);
  });
  await paso('exportar personas a Excel', async () => {
    await page.getByRole('link', { name: 'Personas' }).click();
    await page.locator('tbody tr').first().waitFor();
    const { libro } = await leerDescarga(page, () => page.getByRole('button', { name: 'Exportar a Excel' }).click());
    assert.equal(libro.worksheets[0].getRow(1).getCell(1).value, 'Cédula');
    assert.ok(libro.worksheets[0].rowCount > 100);
  });
  await ctx.close();
}

console.log('E14: candidato');
{
  const { ctx, page } = await sesion('candidato', movil, 'Así va tu campaña');
  await paso('el candidato ve resultados, no digitación ni diferencias', async () => {
    await page.evaluate(() => { history.pushState({}, '', '/e14'); dispatchEvent(new PopStateEvent('popstate')); });
    await page.locator('.cifra-tarjeta', { hasText: 'de cumplimiento' }).waitFor();
    assert.deepEqual(await page.getByRole('tablist').first().getByRole('tab').allInnerTexts(), ['¿Cómo funciona?', 'Resultados']);
    assert.equal(await page.getByRole('tab', { name: /Digitar|Diferencias|Elecciones/ }).count(), 0);
    await page.screenshot({ path: join(capturas, '33-e14-candidato.png'), fullPage: true });
  });
  await ctx.close();
}

console.log('Campaña: seguimiento, Día D, testigos y alertas');
{
  const { ctx, page } = await sesion('lider', movil);
  await paso('sin señal: el registro queda guardado en el celular y se envía al volver', async () => {
    await page.getByRole('link', { name: 'Registrar persona' }).first().click();
    await page.getByRole('heading', { name: 'Registrar persona' }).waitFor();
    await ctx.setOffline(true);
    await page.getByText(/Sin señal: lo que registres/).waitFor();
    await page.getByLabel('Cédula').fill('80999111');
    await page.getByLabel('Nombres').fill('Sin');
    await page.getByLabel('Apellidos').fill('Señal');
    await page.getByRole('button', { name: 'Masculino' }).click();
    await page.getByRole('button', { name: 'Solo la edad' }).click();
    await page.getByLabel('Edad en años').fill('41');
    await page.getByLabel('Localidad').selectOption({ label: 'Usaquén' });
    await page.getByPlaceholder('Busca por nombre o dirección…').fill('servita');
    await page.getByRole('option', { name: /SERVITA/ }).click();
    await page.getByLabel('Celular').fill('3009991111');
    await page.getByLabel(/La persona autoriza/).check();
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByText('quedó guardada en este celular').waitFor();
    await page.screenshot({ path: join(capturas, '50-sin-senal.png'), fullPage: true });
    await ctx.setOffline(false);
    await page.getByText(/Se envió 1 registro guardado sin señal/).waitFor();
  });
  await paso('el líder anota que una persona confirmó su apoyo', async () => {
    await page.getByRole('link', { name: 'Seguimiento', exact: true }).click();
    const primero = page.locator('.contacto').first();
    await primero.waitFor();
    const nombre = (await primero.locator('strong').textContent()).split(' ')[0];
    await primero.getByRole('button', { name: /Llamar a/ }).click();
    assert.match(await primero.locator('.llamada-num strong').innerText(), /^3\d{2} \d{3} \d{4}$/);
    await primero.getByRole('button', { name: /Transporte/ }).click();
    await primero.locator('.transporte.activo').waitFor();
    // Llamar ya abre las opciones para anotar el resultado
    await page.screenshot({ path: join(capturas, '40-seguimiento.png') });
    await primero.getByRole('button', { name: 'Confirmó' }).click();
    await page.locator('.aviso.ok', { hasText: nombre }).waitFor();
  });
  await paso('Día D: el líder le recuerda a su gente y lo deja anotado', async () => {
    await page.getByRole('link', { name: 'Día D' }).click();
    assert.equal(await page.getByText(/ya votó|Marcar que votó/i).count(), 0, 'sin "ya votó"');
    const boton = page.getByRole('button', { name: 'Marcar como recordado' }).first();
    await boton.waitFor();
    await boton.click();
    await page.getByRole('button', { name: 'Ya les recordé' }).click();
    await page.getByRole('button', { name: 'Ya le recordé' }).first().waitFor();
    await page.getByText('Transporte').first().click();
    await page.locator('.grupo-transporte').first().waitFor();
    await page.screenshot({ path: join(capturas, '41-dia-d.png'), fullPage: true });
  });
  await ctx.close();
}
{
  const { ctx, page } = await sesion('admin', escritorio);
  await paso('menú: las secciones se pueden cerrar y abrir', async () => {
    const titulo = page.getByRole('button', { name: /Organización/ });
    await titulo.click();
    assert.equal(await page.getByRole('link', { name: 'Equipo' }).isVisible(), false);
    await page.screenshot({ path: join(capturas, '44-menu-colapsado.png') });
    await titulo.click();
    assert.equal(await page.getByRole('link', { name: 'Equipo' }).isVisible(), true);
  });
  await paso('Día D: semáforo, incidencias y testigos en vivo', async () => {
    await page.getByRole('link', { name: 'Día D' }).click();
    await page.getByRole('heading', { name: /Semáforo por puesto/ }).waitFor();
    await page.locator('.lista-semaforo .punto-semaforo.rojo').first().waitFor();
    // Reportar una incidencia desde el panel
    await page.getByRole('button', { name: 'Reportar incidencia' }).click();
    await page.locator('.ventana').getByLabel('Localidad').selectOption({ label: 'Usaquén' });
    await page.getByPlaceholder('Busca por nombre o dirección…').fill('servita');
    await page.getByRole('option', { name: /SERVITA/ }).click();
    await page.getByLabel('¿Qué pasó?').selectOption({ label: 'Falta material o tarjetones' });
    await page.locator('.ventana').getByLabel(/^Mesa/).fill('2');
    await page.getByLabel(/Es grave/).check();
    await page.locator('.ventana').getByRole('button', { name: 'Reportar' }).click();
    const nueva = page.locator('.lista-incidencias li', { hasText: 'SERVITA' });
    await nueva.waitFor();
    await nueva.getByRole('button', { name: 'Resuelta' }).click();
    await page.locator('.lista-incidencias li.resuelta', { hasText: 'SERVITA' }).waitFor();
    // Testigos: marcar la llegada desde el panel
    const testigos = page.locator('details', { has: page.locator('summary', { hasText: /^Testigos/ }) });
    await testigos.locator('summary').click();
    const antes = await testigos.locator('summary .cuenta').innerText();
    await testigos.getByRole('button', { name: 'Marcar que llegó' }).first().click();
    await page.waitForFunction(([t]) => [...document.querySelectorAll('details.plegable > summary')].some((x) => /^Testigos/.test(x.textContent) && !x.textContent.includes(t)), [antes]);
    await page.screenshot({ path: join(capturas, '43-dia-d-admin.png'), fullPage: true });
  });
  await paso('Día D: el testigo abre su enlace, marca que llegó y reporta', async () => {
    const p = await ctx.newPage();
    await p.goto(base + '/t/demotestigo3');
    await p.getByRole('heading', { name: /^Hola/ }).waitFor();
    await p.getByRole('button', { name: 'Ya llegué a mi mesa' }).click();
    await p.getByText(/Marcaste que llegaste/).waitFor();
    await p.getByRole('button', { name: 'Reportar', exact: true }).click();
    await p.getByText('Elige qué pasó.').waitFor();
    await p.getByLabel('¿Qué pasó?').selectOption({ label: 'Presión o compra de votos' });
    await p.getByLabel(/^Detalle/).fill('Están ofreciendo mercados a la entrada');
    await p.getByRole('button', { name: 'Reportar', exact: true }).click();
    await p.getByText(/tu coordinador ya ve la incidencia/).waitFor();
    await p.screenshot({ path: join(capturas, '43b-testigo-enlace.png'), fullPage: true });
    await p.goto(base + '/t/inventado');
    await p.getByText(/ya no es válido/).waitFor();
    await p.close();
  });
  await paso('datos personales: atender una solicitud de supresión', async () => {
    await page.getByRole('link', { name: 'Datos personales' }).click();
    await page.locator('.solicitud').first().waitFor();
    await page.screenshot({ path: join(capturas, '45-datos-personales.png'), fullPage: true });
    await page.getByRole('button', { name: 'Atender', exact: true }).first().click();
    await page.locator('.titular-datos li').first().waitFor();
    await page.getByRole('button', { name: 'Usar texto sugerido' }).click();
    await page.getByRole('button', { name: /Borrar y marcar atendida/ }).click();
    await page.getByRole('alert').filter({ hasText: 'Confirma que entiendes' }).waitFor();  // exige confirmar
    await page.getByLabel(/no se puede deshacer/).check();
    await page.screenshot({ path: join(capturas, '46-atender-solicitud.png') });
    await page.getByRole('button', { name: /Borrar y marcar atendida/ }).click();
    await page.getByText('No hay solicitudes por atender.').waitFor();
    await page.getByRole('tab', { name: 'Registro de acciones' }).click();
    await page.getByText(/Borró los datos de un titular/).waitFor();
  });
  await paso('mi cuenta: activar la verificación en dos pasos', async () => {
    await page.getByRole('link', { name: 'Mi cuenta' }).first().click();
    await page.getByRole('button', { name: 'Activar verificación en dos pasos' }).click();
    await page.locator('.qr-2fa').waitFor();
    await page.screenshot({ path: join(capturas, '47-dos-pasos.png'), fullPage: true });
    await page.getByLabel(/código de 6 dígitos/).fill('123456');
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await page.getByText(/quedó activa/).waitFor();
    await page.getByRole('button', { name: 'Enviármelo ahora' }).click();
    await page.getByText(/Te enviamos el informe/).waitFor();
  });
  await paso('testigos: cobertura de mesas visible', async () => {
    await page.getByRole('link', { name: 'Testigos' }).click();
    await page.getByRole('heading', { name: 'Testigos electorales' }).waitFor();
    await page.locator('.cifra-tarjeta', { hasText: 'mesas sin testigo' }).locator('text=/^[1-9]/').first().waitFor();
    // Mesas con más inscritos: ordenadas de mayor a menor
    const plegable = page.locator('details', { has: page.locator('summary', { hasText: 'Mesas con más inscritos' }) });
    await plegable.locator('.cuenta').waitFor();  // ya cargaron las mesas
    await plegable.locator('summary').click();
    const celdas = plegable.locator('tbody tr td:nth-child(3)');
    await celdas.first().waitFor({ timeout: 10000 }).catch(async (e) => {
      const abierto = await plegable.evaluate((d) => d.open);
      throw new Error(`${e.message.split('\n')[0]} | abierto=${abierto} | ${(await plegable.innerText()).slice(0, 200)}`);
    });
    const inscritos = (await celdas.allTextContents()).map(Number);
    assert.ok(inscritos.length > 0 && inscritos.every((n, i) => i === 0 || n <= inscritos[i - 1]), inscritos.join(','));
    await page.screenshot({ path: join(capturas, '42-testigos.png'), fullPage: true });
  });
  await paso('eventos: crear con QR y ver asistentes', async () => {
    await page.getByRole('link', { name: 'Eventos' }).click();
    await page.locator('.evento').first().waitFor();
    await page.getByRole('button', { name: 'Nuevo evento' }).click();
    await page.getByLabel('Nombre').fill('Caravana Kennedy');
    await page.getByLabel('Fecha y hora').fill('2026-11-21T10:00');
    await page.getByLabel(/quedan con el líder/).selectOption({ label: 'Marcela Pinto' });
    await page.getByRole('button', { name: 'Crear y ver el QR' }).click();
    await page.locator('.qr-evento svg').waitFor();
    assert.match(await page.locator('.caja-enlace').innerText(), /\/e\/\w+/);
    await page.screenshot({ path: join(capturas, '51-evento-qr.png') });
    await page.keyboard.press('Escape');
    await page.locator('.velo').click({ position: { x: 5, y: 5 } });
    await page.locator('.evento', { hasText: 'Reunión en Suba' }).getByRole('button', { name: 'Asistentes' }).click();
    await page.getByText(/23 asistentes/).waitFor();
    await page.locator('.velo').click({ position: { x: 5, y: 5 } });
    await page.screenshot({ path: join(capturas, '52-eventos.png'), fullPage: true });
  });
  await paso('eventos: registro en la entrada y análisis del evento', async () => {
    const suba = page.locator('.evento', { hasText: 'Reunión en Suba' });
    await suba.getByRole('button', { name: 'Registrar asistente' }).click();
    // Alguien que ya está en la base: basta la cédula
    await page.getByLabel('Cédula').fill('52000000');
    await page.getByRole('button', { name: 'Marcar asistencia' }).click();
    await page.getByRole('status').filter({ hasText: /quedó marcada|ya tenía/ }).waitFor();
    // Una persona nueva: pide sus datos y el barrio
    await page.getByLabel('Cédula').fill('99887766');
    await page.getByRole('button', { name: 'Marcar asistencia' }).click();
    await page.getByText('Es una persona nueva').waitFor();
    await page.getByLabel('Nombres').fill('Rosa');
    await page.getByLabel('Celular').fill('3105551234');
    await page.getByLabel('Edad').fill('41');
    await page.locator('.ventana').getByRole('button', { name: 'Femenino' }).click();
    await page.getByPlaceholder('Escribe el nombre del barrio…').fill('cedri');
    await page.getByRole('option', { name: /^Cedritos.*Usaquén/ }).click();
    await page.locator('.ventana .casilla input').check();
    await page.screenshot({ path: join(capturas, '52b-evento-entrada.png') });
    await page.getByRole('button', { name: 'Registrar y marcar asistencia' }).click();
    await page.getByRole('status').filter({ hasText: 'quedó registrada' }).waitFor();
    await page.getByRole('button', { name: 'Terminar' }).click();
    await suba.getByText(/^24|25$/).first().waitFor();
    // Análisis: solo cifras
    await suba.getByRole('button', { name: 'Análisis' }).click();
    await page.getByRole('heading', { name: 'De qué barrios vienen' }).waitFor();
    assert.ok(await page.locator('.ventana .barra-h').count() > 5, 'barras del análisis');
    assert.match(await page.locator('.ventana').innerText(), /registrados en la entrada/);
    assert.match(await page.locator('.ventana').innerText(), /ya habían ido a otro evento/);
    await page.screenshot({ path: join(capturas, '52c-evento-analisis.png'), fullPage: true });
    await page.locator('.velo').click({ position: { x: 5, y: 5 } });
    await page.locator('.velo').waitFor({ state: 'detached' });
    const comparar = page.locator('details', { has: page.locator('summary', { hasText: 'Comparar eventos' }) });
    await comparar.locator('summary').click();
    await comparar.locator('th', { hasText: 'Ya habían ido a otro' }).waitFor({ state: 'attached' });
    const tabla = await comparar.locator('table').evaluate((t) => t.textContent);
    assert.match(tabla, /Reunión en Suba.*Caravana en Kennedy|Caravana en Kennedy.*Reunión en Suba/s, tabla);
  });
  await paso('metas: fechas, semáforo, cambiar meta y ranking', async () => {
    await page.getByRole('link', { name: 'Metas' }).click();
    await page.locator('.meta-fila').first().waitFor();
    await page.getByRole('button', { name: 'Definir fechas' }).click();
    const hoy = new Date();
    const iso = (d) => d.toISOString().slice(0, 10);
    await page.getByLabel('Desde').fill(iso(new Date(hoy.getTime() - 60 * 86400000)));
    await page.getByLabel('Hasta').fill(iso(new Date(hoy.getTime() + 60 * 86400000)));
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.getByText(/hoy cada líder debería llevar el/).waitFor();
    await page.getByRole('button', { name: /Cambiar la meta de Germán Ríos/ }).click();
    await page.getByLabel(/Nueva meta de Germán Ríos/).fill('900');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.locator('.meta-fila', { hasText: 'Germán Ríos' }).getByText('de 900').waitFor();
    await page.locator('.lista-ranking li').first().waitFor();
    await page.screenshot({ path: join(capturas, '49-metas.png'), fullPage: true });
  });
  await paso('análisis: potencial por puesto frente a una elección anterior', async () => {
    await page.getByRole('link', { name: 'Análisis' }).click();
    await page.getByRole('tab', { name: 'Potencial' }).click();
    await page.getByRole('heading', { name: /Dónde hay más votos por ganar/ }).waitFor();
    await page.locator('.barras-h').first().waitFor();
    await page.screenshot({ path: join(capturas, '48-potencial.png'), fullPage: true });
    await page.getByRole('button', { name: 'Subir resultados' }).click();
    await page.getByRole('dialog').getByText('Descargar plantilla').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Cancelar' }).click();
  });
  await paso('análisis: alertas de datos sospechosos', async () => {
    await page.getByRole('link', { name: 'Análisis' }).click();
    await page.getByRole('tab', { name: 'Calidad' }).click();
    await page.getByRole('heading', { name: /Datos sospechosos/ }).waitFor();
    await page.screenshot({ path: join(capturas, '43-alertas.png'), fullPage: true });
  });
  await ctx.close();
}

console.log('Términos de uso y guía de cada página');
{
  const ctx = await navegador.newContext({ viewport: escritorio, locale: 'es-CO' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erroresConsola.push(`[terminos] ${e.message}`));
  await paso('al entrar por primera vez hay que aceptar los términos', async () => {
    await page.goto(base + '/?terminos');
    await page.getByLabel('Correo').fill('coord@demo.co');
    await page.getByLabel('Contraseña').fill('x');
    await page.getByLabel('Ver como').selectOption('coordinador');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Aceptar y entrar' }).isDisabled(), true);
    await page.screenshot({ path: join(capturas, '54-terminos.png') });
    await page.getByLabel(/Leí y acepto/).check();
    await page.getByRole('button', { name: 'Aceptar y entrar' }).click();
    await page.getByRole('heading', { name: /Hola/ }).waitFor();
  });
  await paso('guía: dice para qué sirve, se cierra y vuelve con Ayuda', async () => {
    await page.getByText('Para qué sirve:').waitFor();
    await page.getByRole('button', { name: 'Cómo se usa' }).click();
    await page.locator('.guia ol li').first().waitFor();
    await page.locator('.pie').getByText(/Ley 1581/).waitFor();
    await page.screenshot({ path: join(capturas, '55-guia-inicio.png'), fullPage: true });
    await page.getByRole('button', { name: 'Cerrar la guía de esta página' }).click();
    assert.equal(await page.locator('.guia').count(), 0);
    await page.getByRole('button', { name: 'Ayuda' }).click();
    await page.locator('.guia ol li').first().waitFor();
    await page.getByRole('link', { name: 'Términos de uso' }).click();
    await page.getByRole('heading', { name: /Datos personales y confidencialidad/ }).waitFor();
  });
  await ctx.close();
}

await paso('sin errores en la consola del navegador', async () => {
  if (erroresConsola.length) console.log(erroresConsola.join('\n'));
  assert.deepEqual(erroresConsola, []);
});

await navegador.close();
servidor.close();
console.log(`\n${pasos} pasos correctos${process.exitCode ? ', con fallas' : ''}. Capturas en pruebas/capturas/`);
