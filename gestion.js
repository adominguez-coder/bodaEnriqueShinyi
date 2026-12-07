'use strict';
const byId = id => document.getElementById(id);
const schedules = {A:'2:30 y 6:00', B:'1:30, 3:30 y 6:00', C:'3:00 y 6:00'};
const node = (tag, text) => {
  const item = document.createElement(tag);
  item.textContent = text || '';
  return item;
};
let guests = [];
function message(text) {
  const status = byId('status');
  const localPage = 'http://localhost:3000/gestion.html';
  status.textContent = text.replace(' y abre ' + localPage, '');
  if (text.includes(localPage)) {
    const link = node('a', 'Abrir gestión');
    link.href = 'http://127.0.0.1:3000/gestion.html';
    status.append(' ', link);
  }
  status.hidden = !text;
}
function signedIn(active) {
  byId('login').hidden = active;
  byId('panel').hidden = !active;
  byId('logout').hidden = !active;
  if (!active) {
    guests = [];
    byId('guests').replaceChildren();
    byId('metrics').replaceChildren();
    byId('votes').replaceChildren();
    byId('password').value = '';
  }
}
async function request(path, payload) {
  if (location.protocol === 'file:') {
    throw new Error('Para acceder, inicia el servidor del proyecto y abre http://localhost:3000/gestion.html.');
  }
  const options = payload === undefined ? {} : {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)};
  let response;
  try {
    response = await fetch('/api/' + path, {...options, cache:'no-store'});
  } catch {
    throw new Error('No se puede conectar con el servidor de la boda. Comprueba que esté iniciado.');
  }
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Esta página necesita el servidor de la boda. Inícialo y abre http://localhost:3000/gestion.html.');
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error('El servidor ha enviado una respuesta inesperada. Vuelve a intentarlo.'); }
  if (response.status === 401 && path !== 'login') signedIn(false);
  if (!response.ok) throw Object.assign(new Error(data.error || 'No se ha podido completar la operación.'), {status:response.status});
  return data;
}
function choice(form, label, options, value) {
  const wrapper = node('label',label);
  const select = node('select');
  for (const option of new Set([value,...options])) select.add(new Option(option || 'Sin asignar',option));
  select.value = value;
  wrapper.append(select);
  form.append(wrapper);
  return select;
}
const normalize = str => String(str || '').toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function render() {
  const yes = field => guests.filter(g => normalize(g[field]) === 'si').length;
  const allergies = guests.filter(g => g.alergias && normalize(g.alergias) !== 'ninguna').length;
  byId('metrics').replaceChildren(...[
    guests.length+' respuestas', yes('asistencia')+' asistentes', yes('autobus')+' en autobús',
    allergies+' con necesidades alimentarias'
  ].map(text => node('span',text)));
  byId('votes').replaceChildren(...Object.entries(schedules).map(([k,v]) => node('li','Opción '+k+' · '+v+' · '+guests.filter(g => g.voto === k).length+' votos')));
  const filter = normalize(byId('search').value.trim());
  const result = guests.filter(g => normalize(g.nombre+' '+g.apellidos).includes(filter));
  const items = result.map(g => {
    const card = node('details');
    card.append(node('summary',g.nombre+' '+g.apellidos+' · '+(g.asistencia || 'Sin confirmar')));
    const info = node('dl');
    for (const [label, value] of Object.entries({'Asistencia':g.asistencia,'Alergias':g.alergias,'Autobús':g.autobus,'Parada':g.parada,'Preferencia de vuelta':schedules[g.voto],'Canción':g.cancion,'Comentarios':g.comentarios,'Estado':g.estado,'Cubierto':g.cubierto,'Fecha de respuesta':g.fechaCliente})) {
      if (value) info.append(node('dt',label),node('dd',value));
    }
    card.append(info);
    if (!g.submissionId) return card;
    const form = node('form');
    form.className = 'edit';
    const state = choice(form,'Estado',['Pendiente','Revisado'],g.estado || 'Pendiente');
    const cover = choice(form,'Tipo de cubierto',['','Adulto','Adolescente','Cubierto niño'],g.cubierto);
    const save = node('button','Guardar');
    form.append(save);
    form.addEventListener('submit',async e => {
      e.preventDefault();
      save.disabled = true;
      try {
        await request('guest',{submissionId:g.submissionId,estado:state.value,cubierto:cover.value});
        await refresh();
        message('Cambios guardados para '+g.nombre+' '+g.apellidos+'.');
      } catch(err) { message(err.message); }
      finally { save.disabled = false; }
    });
    card.append(form);
    return card;
  });
  byId('guests').replaceChildren(...(items.length ? items : [node('p',filter?'Ninguna respuesta coincide con la búsqueda.':'Todavía no hay respuestas.')]));
}
async function refresh() {
  const data = await request('guests');
  if (!Array.isArray(data.guests)) throw new Error('No se han podido leer las respuestas de la hoja.');
  guests = data.guests;
  signedIn(true);
  render();
  message('');
}
byId('login').addEventListener('submit',async e => {
  e.preventDefault();
  const button = byId('login').querySelector('button');
  button.disabled = true;
  message('Comprobando acceso...');
  try {
    await request('login',{password:byId('password').value});
    byId('password').value = '';
    signedIn(true);
    byId('guests').replaceChildren(node('p','Las respuestas aún no se han cargado.'));
    message('Acceso correcto. Cargando respuestas...');
    try { await refresh(); }
    catch (err) {
      if (err.status === 401) throw err;
      message('Has accedido, pero no se han podido cargar las respuestas. Comprueba la conexión del servidor con Google Sheets y pulsa «Actualizar respuestas».');
    }
  } catch(err) { message(err.message); }
  finally { button.disabled = false; }
});
byId('logout').addEventListener('click',async () => {
  try {
    await request('logout',{});
    signedIn(false);
    message('Sesión cerrada.');
  } catch(err) { message(err.message); }
});
byId('refresh').addEventListener('click',async () => {
  const button = byId('refresh');
  button.disabled = true;
  message('Actualizando respuestas...');
  try { await refresh(); }
  catch(err) { message(err.message); }
  finally { button.disabled = false; }
});
byId('search').addEventListener('input',render);
if (location.protocol === 'file:') {
  message('Para acceder, inicia el servidor del proyecto y abre http://localhost:3000/gestion.html.');
} else {
  refresh().catch(err => { if(err.status !== 401) message(err.message); });
}

