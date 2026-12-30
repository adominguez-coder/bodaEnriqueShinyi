/**
 * API privada de invitados para la boda de Enrique y Shinyi.
 * Configurar API_SECRET en Propiedades del script antes de desplegar.
 * Las llamadas deben realizarse exclusivamente desde el servidor autorizado.
 */
const SPREADSHEET_ID = '1klyAyBD1vmn8LgoX7HwSIhoMBK4o5GQUNR9Jx-weqG8';
const SHEET_NAME = 'Invitados';
const GUEST_FIELDS = [
  'nombre', 'apellidos', 'asistencia', 'alergias', 'autobus', 'parada',
  'cancion', 'comentarios', 'submissionId', 'fechaCliente', 'estado',
  'cubierto', 'voto'
];
const ALL_GUEST_FIELDS = [...GUEST_FIELDS, 'grupoId', 'trayectoAutobus'];

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function authenticate_(secret) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_SECRET');
  if (!expected || expected.length < 32 || typeof secret !== 'string') {
    throw new Error('Servicio no autorizado');
  }
  const suppliedHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, secret);
  const expectedHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, expected);
  let difference = 0;
  for (let i = 0; i < expectedHash.length; i++) {
    difference |= suppliedHash[i] ^ expectedHash[i];
  }
  if (difference !== 0) throw new Error('Servicio no autorizado');
}

function safeText_(value, maxLength) {
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new Error('Datos no válidos');
  }
  // SpreadsheetApp interpreta los valores que empiezan por '=' como fórmulas.
  // El prefijo apostrofo garantiza que todos los datos del invitado sean texto.
  return /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
}

function sheet_() {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Falta la hoja de invitados');
  return sheet;
}

function rows_(sheet) {
  const lastRow = sheet.getLastRow();
  return lastRow < 2 ? [] : sheet.getRange(2, 2, lastRow - 1, ALL_GUEST_FIELDS.length).getValues();
}

function findGuest_(rows, id) {
  return rows.findIndex(row => String(row[8]) === id);
}

function validateId_(id) {
  if (typeof id !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
    throw new Error('Identificador no válido');
  }
}

function guestValues_(guest) {
  if (!guest || typeof guest !== 'object' || Array.isArray(guest)) {
    throw new Error('Datos no válidos');
  }
  validateId_(guest.submissionId);
  const maxLengths = {
    nombre: 120, apellidos: 160, asistencia: 2, alergias: 500, autobus: 2,
    parada: 200, cancion: 250, comentarios: 1500, submissionId: 64,
    fechaCliente: 40, estado: 20, cubierto: 30, voto: 1
  };
  if (!guest.nombre || !guest.apellidos || !['Sí', 'No'].includes(guest.asistencia) ||
      !['Sí', 'No'].includes(guest.autobus) || !['', 'A', 'B', 'C'].includes(guest.voto) ||
      !Number.isFinite(Date.parse(guest.fechaCliente))) {
    throw new Error('Datos no válidos');
  }
  if (!['', 'no', 'ida', 'vuelta', 'ida_vuelta'].includes(guest.trayectoAutobus || '') ||
      (guest.trayectoAutobus && (guest.trayectoAutobus !== 'no') !== (guest.autobus === 'Sí'))) {
    throw new Error('Trayecto de autobús no válido');
  }
  return GUEST_FIELDS.map(field => safeText_(guest[field] || '', maxLengths[field]));
}

function prepareTripColumn_(sheet) {
  const heading = sheet.getRange(1, 16).getValue();
  if (heading && heading !== 'trayectoAutobus') throw new Error('La columna de trayecto ya está ocupada');
  if (!heading) sheet.getRange(1, 16).setValue('trayectoAutobus');
}

function addGuest_(sheet, guest) {
  const values = guestValues_(guest);
  const rows = rows_(sheet);
  const index = findGuest_(rows, guest.submissionId);
  if (index >= 0) {
    if (String(rows[index][14] || '') !== (guest.trayectoAutobus || '')) throw new Error('El trayecto guardado no coincide');
    return { ok: true, duplicate: true, schema:'bus-trip-v1' };
  }
  prepareTripColumn_(sheet);
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, 16)
    .setValues([[new Date(), ...values, '', guest.trayectoAutobus || '']]);
  SpreadsheetApp.flush();
  return { ok: true, schema:'bus-trip-v1' };
}

function addGuests_(sheet, payload) {
  if (!payload || payload.version !== 'couple-v1' || !Array.isArray(payload.guests) || payload.guests.length !== 2) throw new Error('Datos no validos');
  const [first, second] = payload.guests;
  const firstValues = guestValues_(first);
  const secondValues = guestValues_(second);
  validateId_(first.grupoId);
  if (first.grupoId !== first.submissionId || second.grupoId !== first.grupoId || first.submissionId === second.submissionId ||
      first.asistencia !== second.asistencia || first.autobus !== second.autobus || first.parada !== second.parada || first.trayectoAutobus !== second.trayectoAutobus ||
      second.voto || second.cancion || second.comentarios) throw new Error('Datos de pareja no validos');
  const rows = rows_(sheet);
  const exists = [first, second].map(g => findGuest_(rows, g.submissionId) >= 0);
  if (exists.every(Boolean)) {
    if ([first, second].some(g => String(rows[findGuest_(rows, g.submissionId)][14] || '') !== (g.trayectoAutobus || ''))) {
      throw new Error('El trayecto guardado no coincide');
    }
    return {ok:true, duplicate:true, version:'couple-v1', schema:'bus-trip-v1'};
  }
  if (exists.some(Boolean)) throw new Error('Respuesta de pareja incompleta');
  const heading = sheet.getRange(1,15).getValue();
  if (heading && heading !== 'grupoId') throw new Error('La columna de grupo ya esta ocupada');
  if (!heading) sheet.getRange(1,15).setValue('grupoId');
  prepareTripColumn_(sheet);
  const now = new Date();
  sheet.getRange(sheet.getLastRow()+1,1,2,16).setValues([
    [now,...firstValues,first.grupoId,first.trayectoAutobus || ''], [now,...secondValues,second.grupoId,second.trayectoAutobus || '']
  ]);
  SpreadsheetApp.flush();
  return {ok:true, version:'couple-v1', schema:'bus-trip-v1'};
}

function listGuests_(sheet) {
  const guests = rows_(sheet).map((cells, index) => {
    const guest = { row: index + 2 };
    ALL_GUEST_FIELDS.forEach((field, position) => {
      const value = cells[position];
      guest[field] = value instanceof Date ? value.toISOString() : String(value || '');
    });
    return guest;
  }).filter(guest => guest.nombre || guest.apellidos);
  return { ok: true, guests };
}

function updateGuest_(sheet, data) {
  validateId_(data.submissionId);
  if (!['Pendiente', 'Revisado'].includes(data.estado) ||
      !['', 'Adulto', 'Adolescente', 'Cubierto niño'].includes(data.cubierto)) {
    throw new Error('Datos no válidos');
  }
  const rowIndex = findGuest_(rows_(sheet), data.submissionId);
  if (rowIndex < 0) return { ok: false, code: 'not_found' };
  sheet.getRange(rowIndex + 2, 12, 1, 2).setValues([[data.estado, data.cubierto]]);
  SpreadsheetApp.flush();
  return { ok: true };
}

function doPost(event) {
  try {
    if (!event || !event.postData || typeof event.postData.contents !== 'string' ||
        event.postData.contents.length > 20000) throw new Error('Solicitud no válida');
    const data = JSON.parse(event.postData.contents);
    authenticate_(data.secret);
    if (!['capabilities', 'addGuest', 'addGuests', 'listGuests', 'updateGuest'].includes(data.action)) {
      throw new Error('Operación no válida');
    }
    if (data.action === 'capabilities') return json_({ok:true, schema:'bus-trip-v1', couples:'couple-v1'});

    // El bloqueo también protege la comprobación de duplicados y la escritura.
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw new Error('Servicio ocupado');
    try {
      const sheet = sheet_();
      if (data.action === 'addGuest') return json_(addGuest_(sheet, data.payload));
      if (data.action === 'addGuests') return json_(addGuests_(sheet, data.payload));
      if (data.action === 'listGuests') return json_(listGuests_(sheet));
      return json_(updateGuest_(sheet, data.payload || {}));
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    console.error('Error al procesar solicitud: ' + error.message);
    return json_({ ok: false, code: 'request_failed' });
  }
}
