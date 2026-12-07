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

const fields = ['nombre','apellidos','asistencia','alergias','autobus','parada','cancion','comentarios','submissionId','fechaCliente','estado','cubierto','voto'];
export async function listGuests() {
  if (appsScript.isConfigured()) return appsScript.listGuests();
  const {values = []} = await sheets('B2:N');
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

export function addGuest(guest) {
  if (appsScript.isConfigured()) return appsScript.addGuest(guest);
  return serialize(async () => {
    const {values = []} = await sheets('J2:J');
    if (values.some(([id]) => id === guest.submissionId)) return;
    const sheetId = await getSheetId();
    const rowValues = [new Date().toISOString(), ...fields.map(key => guest[key] || '')];
    const appendCells = {sheetId, fields:'userEnteredValue', rows:[{
      values:rowValues.map(stringValue => ({userEnteredValue:{stringValue}}))
    }]};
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
        if (marker.metadataKey === metadataKey && marker.metadataValue === metadataValue) return;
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
