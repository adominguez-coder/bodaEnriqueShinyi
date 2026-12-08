import * as appsScript from './apps-script.mjs';
import { readFile } from 'node:fs/promises';
import { createHash, createSign } from 'node:crypto';

const scope = 'https://www.googleapis.com/auth/spreadsheets';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const spreadsheet = process.env.SPREADSHEET_ID || '1klyAyBD1vmn8LgoX7HwSIhoMBK4o5GQUNR9Jx-weqG8';
const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(spreadsheet);
let token = '';
let expires = 0;

async function accessToken() {
  if (Date.now() < expires) return token;
  const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || await readFile(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = {iss: credentials.client_email, scope, aud: tokenUrl, iat: now, exp: now + 3600};
  const payload = encode({alg:'RS256',typ:'JWT'}) + '.' + encode(claims);
  const signature = createSign('RSA-SHA256').update(payload).sign(credentials.private_key, 'base64url');
  const response = await fetch(tokenUrl, {
    method:'POST', signal:AbortSignal.timeout(12000),
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion:payload+'.'+signature})
  });
  if (!response.ok) throw new Error('Google no ha autenticado la cuenta de servicio.');
  const result = await response.json();
  token = result.access_token;
  expires = Date.now() + (result.expires_in - 60) * 1000;
  return token;
}

async function request(endpoint, method = 'GET', body) {
  const response = await fetch(base + endpoint, {
    method, signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer ' + await accessToken(), 'Content-Type':'application/json'},
    body:body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) throw new Error('Google Sheets ha rechazado la operaci�n.');
  return response.json();
}

function sheets(range, suffix = '', method = 'GET', body) {
  return request('/values/' + encodeURIComponent('Invitados!' + range) + suffix, method, body);
}

let guestSheetId;
async function getSheetId() {
  if (guestSheetId === undefined) {
    const {sheets: tabs} = await request('?fields=sheets(properties(sheetId,title))');
    guestSheetId = tabs.find(tab => tab.properties.title === 'Invitados')?.properties.sheetId;
    if (guestSheetId === undefined) throw new Error('Falta la pestaña Invitados.');
  }
  return guestSheetId;
}

const fields = ['nombre','apellidos','asistencia','alergias','autobus','parada','cancion','comentarios','submissionId','fechaCliente','estado','cubierto','voto','grupoId','trayectoAutobus'];
export async function listGuests() {
  if (appsScript.isConfigured()) return appsScript.listGuests();
  const {values = []} = await sheets('B2:P');
  return values.map((cells, i) => ({
    row:i + 2, ...Object.fromEntries(fields.map((key, j) => [key, cells[j] || '']))
  })).filter(guest => guest.nombre || guest.apellidos);
}

let pending = Promise.resolve();
function serialize(fn) {
  const operation = pending.then(fn);
  pending = operation.catch(() => {});
  return operation;
}

function guestsForSubmission(guest) {
  const {pareja, ...first} = guest;
  if (!pareja) return [first];
  const bytes = createHash('sha256').update('pareja:' + first.submissionId).digest().subarray(0,16);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  const partnerId = hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  const grupoId = first.submissionId;
  return [{...first, grupoId}, {...first, ...pareja, submissionId:partnerId, grupoId, voto:'', cancion:'', comentarios:''}];
}

export function addGuest(guest) {
  const guests = guestsForSubmission(guest);
  if (appsScript.isConfigured()) return guests.length === 1 ? appsScript.addGuest(guests[0]) : appsScript.addGuests(guests);
  return serialize(async () => {
    const {values: headings = []} = await sheets('P1');
    const heading = headings[0]?.[0] || '';
    if (heading && heading !== 'trayectoAutobus') throw new Error('La columna de trayecto de autobús ya está ocupada.');
    if (!heading) await sheets('P1', '?valueInputOption=RAW', 'PUT', {values:[['trayectoAutobus']]});
    const {values = []} = await sheets('J2:P');
    const existing = guests.map(person => values.find(row => row[0] === person.submissionId));
    if (existing.every(Boolean)) {
      if (existing.some((row, i) => (row[6] || '') !== (guests[i].trayectoAutobus || ''))) throw new Error('El trayecto guardado no coincide.');
      return;
    }
    if (existing.some(Boolean)) throw new Error('La respuesta de pareja esta incompleta.');
    const sheetId = await getSheetId();
    const now = new Date().toISOString();
    const appendCells = {sheetId, fields:'userEnteredValue', rows:guests.map(person => ({
      values:[now, ...fields.map(key => person[key] || '')].map(stringValue => ({userEnteredValue:{stringValue}}))
    }))};
    // El identificador único y la nueva fila se confirman juntos en Sheets.
    // Una colisión de 31 bits entre dos UUID distintos usa otro identificador.
    for (let probe = 0; probe < 8; probe++) {
      const digest = createHash('sha256').update(guest.submissionId + ':' + probe).digest();
      const metadataId = (digest.readUInt32BE() & 0x7fffffff) || 1;
      const metadataKey = 'rsvp', metadataValue = guest.submissionId;
      const developerMetadata = {metadataId,metadataKey,metadataValue,visibility:'DOCUMENT',location:{sheetId}};
      try {
        await request(':batchUpdate','POST',{requests:[{createDeveloperMetadata:{developerMetadata}},{appendCells}]});
        return;
      } catch (error) {
        let marker;
        try { marker = await request('/developerMetadata/' + metadataId); }
        catch { throw error; }
        if (marker.metadataKey === metadataKey && marker.metadataValue === metadataValue) {
          const {values: saved = []} = await sheets('J2:P');
          if (guests.every(person => saved.some(row => row[0] === person.submissionId && (row[6] || '') === (person.trayectoAutobus || '')))) return;
          throw new Error('No se pudo verificar la respuesta completa.');
        }
      }
    }
    throw new Error('No se pudo reservar el identificador de respuesta.');
  });
}

export function updateGuest(id, estado, cubierto) {
  if (appsScript.isConfigured()) return appsScript.updateGuest(id, estado, cubierto);
  return serialize(async () => {
    const guest = (await listGuests()).find(row => row.submissionId === id);
    if (!guest) return false;
    await sheets('L' + guest.row + ':M' + guest.row, '?valueInputOption=RAW', 'PUT', {values:[[estado,cubierto]]});
    return true;
  });
}
