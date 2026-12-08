const endpoint = process.env.APPS_SCRIPT_URL;
const secret = process.env.APPS_SCRIPT_SECRET;

export function isConfigured() {
  return Boolean(endpoint || secret);
}

async function call(action, payload) {
  if (!endpoint || !secret || secret.length < 32) {
    throw new Error('Configura APPS_SCRIPT_URL y APPS_SCRIPT_SECRET para conectar la hoja.');
  }
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('La URL de Apps Script no es válida.');
  }
  if (url.protocol !== 'https:' || url.hostname !== 'script.google.com' ||
      !/^\/macros\/s\/[^/]+\/exec$/.test(url.pathname) || url.search || url.hash) {
    throw new Error('La URL de Apps Script no es válida.');
  }
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret, action, payload }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error('Apps Script no ha respondido correctamente.');
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('La respuesta de Apps Script no es válida.');
  }
  if (!result || typeof result !== 'object') throw new Error('La respuesta de Apps Script no es válida.');
  return result;
}

export async function addGuest(guest) {
  await requireTripSupport();
  const result = await call('addGuest', guest);
  if (result.ok !== true || result.schema !== 'bus-trip-v1') throw new Error('Apps Script no ha confirmado el trayecto de autobús.');
}

export async function addGuests(guests) {
  if (process.env.APPS_SCRIPT_COUPLES_READY !== 'true') {
    throw Object.assign(new Error('La confirmacion conjunta aun no esta disponible.'), {status:503, code:'couple_not_ready'});
  }
  await requireTripSupport();
  const result = await call('addGuests', {version:'couple-v1', guests});
  if (result.ok !== true || result.version !== 'couple-v1' || result.schema !== 'bus-trip-v1') {
    throw new Error('El servicio de la hoja no admite todavia confirmaciones de pareja.');
  }
}

async function requireTripSupport() {
  const result = await call('capabilities');
  if (result.ok !== true || result.schema !== 'bus-trip-v1') {
    throw Object.assign(new Error('Actualiza la implementación de Apps Script antes de recibir trayectos.'), {status:503, code:'bus_trip_not_ready'});
  }
}

export async function listGuests() {
  const result = await call('listGuests');
  if (result.ok !== true || !Array.isArray(result.guests)) {
    throw new Error('Apps Script no ha devuelto las respuestas.');
  }
  return result.guests;
}

export async function updateGuest(submissionId, estado, cubierto) {
  const result = await call('updateGuest', { submissionId, estado, cubierto });
  if (result.ok === false && result.code === 'not_found') return false;
  if (result.ok !== true) throw new Error('Apps Script no ha actualizado la respuesta.');
  return true;
}
