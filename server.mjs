import http from 'node:http';
import path from 'node:path';
import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { addGuest, listGuests, updateGuest } from './sheets.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const production = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || (production ? '0.0.0.0' : '127.0.0.1');
const origin = new URL(process.env.PUBLIC_ORIGIN || 'http://localhost:' + port).origin;
if (production && !origin.startsWith('https://')) throw Error('Configura PUBLIC_ORIGIN con HTTPS.');
const hash = value => createHash('sha256').update(value).digest();
const password = process.env.ADMIN_PASSWORD ? hash(process.env.ADMIN_PASSWORD) : null;
const sessions = new Map();
const attempts = new Map();
const cookieName = production ? '__Host-gestion' : 'gestion';
const cookie = (value, seconds) => cookieName + '=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + seconds + (production ? '; Secure' : '');
const states = ['Pendiente','Revisado'];
const covers = ['Adulto','Adolescente','Cubierto niño'];
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.avif':'image/avif','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.mp3':'audio/mpeg','.mp4':'video/mp4'};
const publicFiles = new Set(['index.html','styles.css','app.js','gestion.html','gestion.js','gestion.css','favicon.ico','confirmacion.html']);

function fail(status, message) { throw Object.assign(new Error(message), {status}); }
function json(res, body) {
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}
function limit(key, maximum, windowMs) {
  let slot = attempts.get(key);
  if (!slot || slot.until <= Date.now()) {
    slot = {count:0, until:Date.now()+windowMs};
    attempts.set(key,slot);
  }
  if (++slot.count > maximum) fail(429,'Demasiados intentos. Espera unos minutos.');
}
setInterval(() => {
  for (const [k,v] of attempts) if (v.until <= Date.now()) attempts.delete(k);
  for (const [k,v] of sessions) if (v <= Date.now()) sessions.delete(k);
}, 60000).unref();

async function body(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415,'Se requiere JSON.');
  let size = 0;
  const parts = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16000) fail(413,'Los datos son demasiado largos.');
    parts.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {}
  fail(400,'Datos de formulario incorrectos.');
}
function clean(data, key, max, required = false) {
  const value = data[key] ?? '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(400,'Revisa el campo ' + key + '.');
  return value.trim();
}
function guest(data) {
  const nombre = clean(data,'nombre',120,true), apellidos = clean(data,'apellidos',160,true);
  const submissionId = clean(data,'submissionId',64,true);
  const fechaCliente = clean(data,'fechaCliente',40,true);
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(submissionId) || !Number.isFinite(Date.parse(fechaCliente))) fail(400,'Identificador o fecha incorrectos.');
  if (typeof data.asistira !== 'boolean' || typeof data.usaraAutobus !== 'boolean') fail(400,'Revisa asistencia y transporte.');
  const bus = data.asistira && data.usaraAutobus;
  const requestedTrip = clean(data,'trayectoAutobus',20);
  if (!['','no','ida','vuelta','ida_vuelta'].includes(requestedTrip)) fail(400,'Revisa el trayecto de autobús.');
  if (requestedTrip && ((requestedTrip !== 'no') !== bus)) fail(400,'Revisa el trayecto de autobús.');
  const trayectoAutobus = requestedTrip || (bus ? '' : 'no');
  const voto = bus && trayectoAutobus !== 'ida' ? clean(data,'voto',1) : '';
  if (!['','A','B','C'].includes(voto)) fail(400,'Voto incorrecto.');
  let pareja;
  if (data.pareja !== undefined && data.pareja !== null) {
    if (!data.asistira || typeof data.pareja !== 'object' || Array.isArray(data.pareja)) fail(400,'Revisa los datos de la pareja.');
    pareja = {nombre:clean(data.pareja,'nombre',120,true), apellidos:clean(data.pareja,'apellidos',160,true),
      alergias:clean(data.pareja,'alergias',500)};
  }
  return {nombre,apellidos,submissionId,fechaCliente,asistencia:data.asistira?'Sí':'No',autobus:bus?'Sí':'No',
    alergias:data.asistira?clean(data,'alergias',500):'',parada:bus?clean(data,'parada',200):'',
    cancion:clean(data,'cancion',250),comentarios:clean(data,'comentarios',1500),voto,estado:'Pendiente',cubierto:data.asistira?'Adulto':'',trayectoAutobus,pareja};
}
function session(req) {
  const value = (req.headers.cookie || '').split('; ').find(x => x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  if (!value || !(sessions.get(value) > Date.now())) fail(401,'Inicia sesión.');
  return value;
}
async function handle(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('X-Frame-Options','DENY');
  const route = new URL(req.url,'http://localhost').pathname;
  const ip = req.socket.remoteAddress;
  if (req.method === 'POST') {
    const sender = req.headers.origin;
    const localOrigin = !production && (sender === 'http://127.0.0.1:'+port || sender === 'http://localhost:'+port);
    if (sender && sender !== origin && !localOrigin || req.headers['sec-fetch-site'] === 'cross-site') fail(403,'Origen no autorizado.');
    if (route === '/api/rsvp') {
      limit('rsvp:'+ip,100,10*60000);
      await addGuest(guest(await body(req)));
      return json(res,{ok:true});
    }
    if (route === '/api/login') {
      if (!password) fail(503,'La contraseña del panel está pendiente de configuración.');
      limit('login:'+ip,5,15*60000);
      limit('login:all',25,15*60000);
      const data = await body(req);
      if (typeof data.password !== 'string' || !timingSafeEqual(hash(data.password),password)) fail(401,'Contraseña incorrecta.');
      const token = randomBytes(32).toString('hex');
      sessions.set(token,Date.now()+3600*1000);
      res.setHeader('Set-Cookie',cookie(token,3600));
      return json(res,{ok:true});
    }
    if (route === '/api/logout') {
      sessions.delete(session(req));
      res.setHeader('Set-Cookie',cookie('',0));
      return json(res,{ok:true});
    }
    if (route === '/api/guest') {
      session(req);
      const data = await body(req);
      const id = clean(data,'submissionId',120,true);
      if (!states.includes(data.estado) || !['',...covers].includes(data.cubierto)) fail(400,'Estado o cubierto incorrectos.');
      if (!await updateGuest(id,data.estado,data.cubierto)) fail(404,'Respuesta no encontrada.');
      return json(res,{ok:true});
    }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') fail(405,'Método no permitido.');
  if (route === '/api/guests') {
    session(req);
    return json(res,{ok:true,guests:await listGuests()});
  }
  const file = route === '/' ? 'index.html' : decodeURIComponent(route.slice(1));
  if (!publicFiles.has(file) && !/^assets\/(?:[\w-]+\/)*[\w .-]+$/i.test(file)) fail(404,'Página no encontrada.');
  const type = mime[path.extname(file).toLowerCase()];
  if (!type) fail(404,'Archivo no disponible.');
  let data;
  try {
    const target = await realpath(path.join(root,file));
    if (!target.startsWith(root+path.sep)) fail(404,'Página no encontrada.');
    data = await readFile(target);
  } catch { fail(404,'Archivo no disponible.'); }
  res.setHeader('Content-Type',type);
  if (file.startsWith('gestion')) res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.end(req.method === 'HEAD' ? undefined : data);
}
export const server = http.createServer({requestTimeout:30000,headersTimeout:15000},(req,res) => {
  handle(req,res).catch(err => {
    res.statusCode = err.status || 503;
    json(res,{ok:false,error:err.status ? err.message : 'No se ha podido contactar con la hoja de invitados.',
      ...(err.code === 'couple_not_ready' ? {code:err.code} : {})});
  });
}).listen(port,host,() => console.log('Servidor de la boda disponible en '+origin));
