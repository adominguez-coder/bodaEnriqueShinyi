'use strict';
const byId = id => document.getElementById(id);
const schedules = {A:'2:30 y 6:00',B:'1:30, 3:30 y 6:00',C:'3:00 y 6:00'};
const node = (tag, text) => {
  const item = document.createElement(tag);
  item.textContent = text || '';
  return item;
};
let guests = [];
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
  const options = payload === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)};
  const response = await fetch('/api/'+path,{...options,cache:'no-store'});
  if (response.status === 401) signedIn(false);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error),{status:response.status});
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
const normalize = str => str.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function render() {
  const yes = field => guests.filter(g => normalize(g[field]) === 'si').length;
  byId('metrics').replaceChildren(...[
    guests.length+' respuestas',yes('asistencia')+' asistentes',yes('autobus')+' en autobús',
    guests.filter(g => g.alergias).length+' con alergias o intolerancias'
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
        byId('status').textContent = 'Cambios guardados para '+g.nombre+' '+g.apellidos+'.';
      } catch(err) { byId('status').textContent = err.message; }
      finally { save.disabled = false; }
    });
    card.append(form);
    return card;
  });
  byId('guests').replaceChildren(...(items.length ? items : [node('p',filter?'Ninguna respuesta coincide con la búsqueda.':'Todavía no hay respuestas.')]));
}
async function refresh() {
  const data = await request('guests');
  guests = data.guests;
  signedIn(true);
  render();
  byId('status').textContent = '';
}
byId('login').addEventListener('submit',async e => {
  e.preventDefault();
  const button = byId('login').querySelector('button');
  button.disabled = true;
  try {
    await request('login',{password:byId('password').value});
    byId('password').value = '';
    await refresh();
  } catch(err) { byId('status').textContent = err.message; }
  finally { button.disabled = false; }
});
byId('logout').addEventListener('click',async () => {
  try {
    await request('logout',{});
    signedIn(false);
    byId('status').textContent = 'Sesión cerrada.';
  } catch(err) { byId('status').textContent = err.message; }
});
byId('refresh').addEventListener('click',() => refresh().catch(err => { byId('status').textContent = err.message; }));
byId('search').addEventListener('input',render);
refresh().catch(err => { if(err.status !== 401) byId('status').textContent = err.message; });
