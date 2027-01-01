'use strict';

const byId = id => document.getElementById(id);
const schedules = {A:'02:30 y 06:00', B:'01:30, 03:30 y 06:00', C:'03:00 y 06:00'};
const priceKey = 'boda-enrique-shinyi-precios-v1';
const normalize = value => String(value || '').toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const element = (tag, text, className) => {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
};
const yes = value => ['si','yes','true'].includes(normalize(value));
const no = value => ['no','false'].includes(normalize(value));
const hasNeeds = guest => guest.alergias && !['ninguna','no','no, ninguna','sin alergias','ninguno'].includes(normalize(guest.alergias));
const fullName = guest => [guest.nombre,guest.apellidos].filter(Boolean).join(' ') || 'Sin nombre';
const attending = guest => yes(guest.asistencia);
// Las respuestas antiguas con "S\u00ed" no identifican el trayecto.
const busTrip = guest => {
  const trip = String(guest.trayectoAutobus || '').trim();
  if (['ida','vuelta','ida_vuelta','no'].includes(trip)) return trip;
  if (yes(guest.autobus)) return 'unknown';
  if (no(guest.autobus)) return 'no';
  return 'unspecified';
};
const busLabel = guest => no(guest.asistencia) ? 'N/A' : ({ida:'Solo ida',vuelta:'Solo vuelta',ida_vuelta:'Ida y vuelta',no:'No',unknown:'S\u00ed, trayecto sin indicar',unspecified:'Sin indicar'})[busTrip(guest)];
const usingBus = guest => attending(guest) && ['ida','vuelta','ida_vuelta','unknown'].includes(busTrip(guest));
const needsOutbound = guest => attending(guest) && ['ida','ida_vuelta'].includes(busTrip(guest));
const needsReturn = guest => attending(guest) && ['vuelta','ida_vuelta'].includes(busTrip(guest));
const money = value => Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g,'.') + ' €';
let guests = [];
let sessionVersion = 0;
let logoutPending = false;
// Group members share transport preference, song and message; legacy rows have no group.
function companions(guest) {
  const group = String(guest.grupoId || '').trim();
  return group ? guests.filter(person => person !== guest && String(person.grupoId || '').trim() === group) : [];
}
function sharedValue(guest, key) {
  return guest[key] || companions(guest).map(person => person[key]).find(Boolean) || '';
}
function companionNames(guest) {
  return companions(guest).map(fullName).join(', ');
}
let page = 1;
let prices = {adulto:null,adolescente:null,nino:null,proveedor:60};
let providerCount = 0;

function message(text) {
  const status = byId('status');
  const localPage = 'http://localhost:3000/gestion.html';
  status.textContent = text.replace(' y abre ' + localPage, '');
  if (text.includes(localPage)) {
    const link = element('a','Abrir gestión');
    link.href = 'http://127.0.0.1:3000/gestion.html';
    status.append(' ',link);
  }
  status.hidden = !text;
}

function signedIn(active) {
  byId('login').hidden = active;
  byId('panel').hidden = !active;
  if (!active) {
    sessionVersion++;
    guests = [];
    if (byId('guest-dialog').open) byId('guest-dialog').close();
    byId('guest-dialog-title').textContent = '';
    byId('guest-dialog-details').replaceChildren();
    byId('password').value = '';
    byId('search').value = '';
    byId('updated').textContent = 'Sin actualizar';
    byId('list-count').textContent = '';
    byId('page-label').textContent = '';
    for (const id of ['metrics','attendance-summary','bus-summary','latest','transport','catering-counts','catering','guests','finance-summary','finance-guests']) byId(id).replaceChildren();
  }
}

async function request(path, payload) {
  const requestSession = sessionVersion;
  if (location.protocol === 'file:') {
    throw new Error('Para acceder, inicia el servidor del proyecto y abre http://localhost:3000/gestion.html.');
  }
  const options = payload === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)};
  const sessionChanged = () => path !== 'logout' && requestSession !== sessionVersion;
  const staleSessionError = () => Object.assign(new Error('La sesión ha cambiado.'), {sessionChanged:true});
  let response;
  try {
    response = await fetch('/api/' + path,{...options,cache:'no-store'});
  } catch {
    if (sessionChanged()) throw staleSessionError();
    throw new Error('No se puede conectar con el servidor de la boda. Comprueba que esté iniciado.');
  }
  if (sessionChanged()) throw staleSessionError();
  if (!(response.headers.get('content-type') || '').includes('application/json')) {
    throw new Error('Esta página necesita el servidor de la boda. Inícialo y abre http://localhost:3000/gestion.html.');
  }
  let data;
  try { data = await response.json(); }
  catch {
    if (sessionChanged()) throw staleSessionError();
    throw new Error('El servidor ha enviado una respuesta inesperada. Vuelve a intentarlo.');
  }
  if (sessionChanged()) throw staleSessionError();
  if (response.status === 401 && !['login','logout'].includes(path) && requestSession === sessionVersion) signedIn(false);
  if (!response.ok) throw Object.assign(new Error(data.error || 'No se ha podido completar la operación.'),{status:response.status});
  return data;
}

function openTab(name) {
  if (name === 'catering') { cateringGroup = 'adulto'; cateringNeed = ''; renderCatering(); }
  for (const button of document.querySelectorAll('[data-tab]')) {
    if (button.dataset.tab === name) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  for (const section of document.querySelectorAll('[data-panel]')) section.hidden = section.dataset.panel !== name;
}

function setFilters(attendance = '',bus = '',detail = '',cover = '') {
  byId('search').value = '';
  byId('attendance-filter').value = attendance;
  byId('bus-filter').value = bus;
  byId('detail-filter').value = detail;
  byId('cover-filter').value = cover;
  byId('vote-filter').value = '';
  byId('stop-filter').value = '';
  page = 1;
  openTab('listado');
  renderGuests();
}

function line(label, value) {
  const row = element('div',undefined,'metric-line');
  row.append(element('span',label),element('strong',String(value)));
  return row;
}

function personLine(guest, detail) {
  const row = element('div',undefined,'person-line');
  row.append(element('span',fullName(guest)),element('small',detail || ''));
  return row;
}

function showGuestDetails(guest) {
  const dialog = byId('guest-dialog');
  byId('guest-dialog-title').textContent = fullName(guest);
  const fields = [
    ['Confirmación conjunta con', companionNames(guest)],
    ['Nombre', guest.nombre],
    ['Apellidos', guest.apellidos],
    ['Asistencia', guest.asistencia],
    ['Alergias o necesidades alimentarias', guest.alergias],
    ['Autobús', busLabel(guest)],
    ['Parada preferida', guest.parada],
    ['Preferencia de vuelta', sharedValue(guest, 'voto') ? (schedules[sharedValue(guest, 'voto')] ? 'Opción ' + sharedValue(guest, 'voto') + ' · ' + schedules[sharedValue(guest, 'voto')] : sharedValue(guest, 'voto')) : ''],
    ['Canción', sharedValue(guest, 'cancion')],
    ['Comentarios', sharedValue(guest, 'comentarios')],
    ['Fecha de respuesta', guest.fechaCliente]
  ];
  const details = byId('guest-dialog-details');
  details.replaceChildren();
  for (const [label, value] of fields) {
    if (label === 'Confirmación conjunta con' && !value) continue;
    details.append(element('dt', label), element('dd', value || 'No indicado'));
  }
  dialog.showModal();
  byId('guest-dialog-close').focus();
}

byId('guest-dialog-close').addEventListener('click', () => byId('guest-dialog').close());
byId('guest-dialog').addEventListener('click', event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});

function noData(container, text) {
  if (!container.childElementCount) container.append(element('p',text,'empty'));
}

function category(guest) {
  const value = normalize(guest.cubierto);
  if (value === 'adulto') return 'adulto';
  if (value === 'adolescente') return 'adolescente';
  if (value === 'cubierto nino' || value === 'nino') return 'nino';
  return 'sin asignar';
}

function renderSummary() {
  const confirmed = guests.filter(attending);
  const items = [
    ['Personas registradas',guests.length,'','',''],
    ['Confirmados',confirmed.length,'yes','',''],
    ['No asistirán',guests.filter(g => no(g.asistencia)).length,'no','',''],
    ['Usarán autobús',guests.filter(usingBus).length,'yes','yes',''],
    ['Sin autobús',confirmed.filter(g => busTrip(g) === 'no').length,'yes','no',''],
    ['Necesidades alimentarias',confirmed.filter(hasNeeds).length,'yes','','allergies'],
    ['Canciones',guests.filter(g => String(g.cancion || '').trim()).length,'','','songs'],
    ['Mensajes',guests.filter(g => String(g.comentarios || '').trim()).length,'','','comments']
  ];
  const cards = items.map(([label,count,attendance,bus,detail]) => {
    const button = element('button',undefined,'metric');
    button.type = 'button';
    button.append(element('strong',String(count)),element('span',label));
    button.addEventListener('click',() => setFilters(attendance,bus,detail));
    return button;
  });
  byId('metrics').replaceChildren(...cards);
  byId('attendance-summary').replaceChildren(
    line('Asisten',confirmed.length),
    line('No asisten',guests.filter(g => no(g.asistencia)).length),
    line('Sin confirmar',guests.filter(g => !yes(g.asistencia) && !no(g.asistencia)).length)
  );
  const busCounts = [
    ['Solo ida','ida'],
    ['Solo vuelta','vuelta'],
    ['Ida y vuelta','ida_vuelta'],
    ['No usarán autobús','no']
  ];
  const busRows = busCounts.map(([label, trip]) => line(label, confirmed.filter(g => busTrip(g) === trip).length));
  const legacyBus = confirmed.filter(g => busTrip(g) === 'unknown').length;
  const unspecifiedBus = confirmed.filter(g => busTrip(g) === 'unspecified').length;
  if (legacyBus) busRows.push(line('Sí, trayecto sin indicar',legacyBus));
  if (unspecifiedBus) busRows.push(line('Sin indicar',unspecifiedBus));
  byId('bus-summary').replaceChildren(...busRows);
  const latest = byId('latest');
  latest.replaceChildren(...guests.slice(-10).reverse().map(guest => {
    const button = element('button', undefined, 'person-line latest-response');
    button.type = 'button';
    const attendanceLabel = yes(guest.asistencia) ? 'Sí asiste' : no(guest.asistencia) ? 'No asiste' : 'Sin confirmar';
    const badge = element('span', attendanceLabel, 'latest-attendance ' + (yes(guest.asistencia) ? 'is-attending' : no(guest.asistencia) ? 'is-declined' : 'is-pending'));
    const action = element('span', 'Ver detalles', 'latest-action');
    action.setAttribute('aria-hidden', 'true');
    button.append(element('span', fullName(guest), 'latest-name'), badge, action);
    button.setAttribute('aria-label', 'Ver detalles de ' + fullName(guest) + ', ' + attendanceLabel);
    button.addEventListener('click', () => showGuestDetails(guest));
    return button;
  }));
  noData(latest,'Todavía no hay respuestas.');
}

let transportView = 'trips';

function setTransportView(view) {
  transportView = view === 'votes' ? 'votes' : 'trips';
  for (const button of document.querySelectorAll('[data-transport-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.transportView === transportView));
  }
  renderTransport();
}

const transportPages = new Map();
const transportPageSize = 10;

function transportCard(key, title, eyebrow, group, note = '') {
  const card = element('article',undefined,'card transport-card');
  const header = element('div',undefined,'transport-card-header');
  const heading = element('div',undefined,'transport-card-heading');
  heading.append(element('p',eyebrow,'eyebrow'),element('h3',title));
  const badge = element('div',undefined,'transport-count');
  badge.append(element('strong',String(group.length)),element('span',group.length === 1 ? 'persona' : 'personas'));
  header.append(heading,badge);
  card.append(header);
  if (note) card.append(element('p',note,'empty'));

  const maxPage = Math.max(1,Math.ceil(group.length / transportPageSize));
  const currentPage = Math.max(1,Math.min(transportPages.get(key) || 1,maxPage));
  transportPages.set(key,currentPage);
  const start = (currentPage - 1) * transportPageSize;
  {
    const pagination = element('nav',undefined,'transport-pagination');
    pagination.setAttribute('aria-label','Páginas de '+title);
    const previous = element('button','‹','transport-page-button');
    previous.type = 'button';
    previous.setAttribute('aria-label','Página anterior de '+title);
    previous.disabled = currentPage === 1;
    const range = element('span',(group.length ? start + 1 : 0)+'–'+Math.min(start + transportPageSize,group.length)+' de '+group.length,'transport-page-range');
    range.setAttribute('aria-live','polite');
    range.tabIndex = -1;
    const next = element('button','›','transport-page-button');
    next.type = 'button';
    next.setAttribute('aria-label','Página siguiente de '+title);
    next.disabled = currentPage === maxPage;
    const changePage = (offset, direction) => {
      transportPages.set(key,currentPage + offset);
      const updatedCard = transportCard(key,title,eyebrow,group,note);
      card.replaceWith(updatedCard);
      const buttons = updatedCard.querySelectorAll('.transport-page-button');
      const focusTarget = buttons[direction === 'next' ? 1 : 0];
      if (focusTarget && !focusTarget.disabled) focusTarget.focus();
      else updatedCard.querySelector('.transport-page-range')?.focus();
    };
    previous.addEventListener('click',() => changePage(-1,'previous'));
    next.addEventListener('click',() => changePage(1,'next'));
    pagination.append(previous,range,next);
    card.append(pagination);
  }
  const people = element('div',undefined,'transport-person-list');
  for (const guest of group.slice(start,start + transportPageSize)) people.append(personLine(guest));
  if (!group.length) people.append(element('p','No hay invitados en esta opción.','empty'));
  card.append(people);
  return card;
}

function renderTransport() {
  const confirmed = guests.filter(attending);
  const busGuests = confirmed.filter(needsReturn);
  const pending = confirmed.filter(g => busTrip(g) === 'unknown');
  const container = byId('transport');
  container.replaceChildren();
  if (transportView === 'trips') {
    const groups = [['ida','Solo ida'],['ida_vuelta','Ida y vuelta'],['vuelta','Solo vuelta']];
    if (pending.length) groups.push(['unknown','Trayecto sin indicar']);
    for (const [trip,title] of groups) {
      const group = confirmed.filter(g => busTrip(g) === trip);
      const note = trip === 'unknown' ? 'Estas respuestas anteriores indican que usarán autobús, pero no especifican el trayecto.' : '';
      container.append(transportCard('trip:'+trip,title,'Personas por trayecto',group,note));
    }
    return;
  }
  // Las parejas comparten una respuesta, pero se muestran ambas personas.
  const countForms = list => new Set(list.map(guest => String(guest.grupoId || '').trim() || guest.submissionId || guest)).size;
  const voteGroup = (pool, vote) => pool.filter(g => vote ? sharedValue(g,'voto') === vote : !['A','B','C'].includes(sharedValue(g,'voto')));
  const addVoteCard = (pool, vote, historical = false) => {
    const group = voteGroup(pool, vote);
    const title = vote ? 'Opción '+vote+' · '+schedules[vote] : 'Sin voto';
    const count = countForms(group);
    const countLabel = vote ? (count === 1 ? 'voto' : 'votos') : (count === 1 ? 'formulario sin voto' : 'formularios sin voto');
    const historyNote = historical ? ' Estas respuestas no especifican si necesitan el trayecto de vuelta.' : '';
    const note = count+' '+countLabel+'.'+historyNote;
    const key = (historical ? 'historic:' : 'vote:')+(vote || 'none');
    container.append(transportCard(key,title,historical ? 'Respuestas anteriores · trayecto sin indicar' : 'Horarios de vuelta',group,note));
  };
  for (const vote of ['A','B','C']) addVoteCard(busGuests, vote);
  for (const vote of ['A','B','C']) {
    if (voteGroup(pending, vote).length) addVoteCard(pending, vote, true);
  }
}
let cateringGroup = 'adulto';
let cateringNeed = '';
const cateringOptions = ['Sin gluten','Lactosa','Menú vegetariano','Menú vegano','Otros'];

// El texto libre de «Otros» puede contener comas o nombres de otras opciones.
function cateringNeeds(guest) {
  if (!hasNeeds(guest)) return [];
  const text = String(guest.alergias).trim();
  if (!text) return [];
  const otherMarker = /(?:^|[,;\n]\s*)otros\s*:/i.exec(text);
  const prefix = otherMarker ? text.slice(0,otherMarker.index) : text;
  const parts = prefix.split(/[,;\n]+/).map(value => value.trim()).filter(Boolean);
  const selected = new Set();
  for (const part of parts) {
    const known = cateringOptions.slice(0,4).find(option => normalize(option) === normalize(part));
    selected.add(known || 'Otros');
  }
  if (otherMarker) selected.add('Otros');
  return [...selected];
}

function renderCatering() {
  const confirmed = guests.filter(attending);
  const special = confirmed.filter(guest => cateringNeeds(guest).length > 0);
  const choices = [
    ['adulto','Adultos',confirmed.filter(g => category(g) === 'adulto').length],
    ['adolescente','Adolescentes',confirmed.filter(g => category(g) === 'adolescente').length],
    ['nino','Niños',confirmed.filter(g => category(g) === 'nino').length],
    ['special','Necesidades especiales',special.length]
  ];
  byId('catering-counts').replaceChildren(...choices.map(([key,label,count]) => {
    const item = element('button',undefined,'mini-metric');
    item.type = 'button';
    item.setAttribute('aria-pressed',String(cateringGroup === key));
    item.setAttribute('aria-controls','catering');
    item.append(element('strong',String(count)),element('span',label));
    item.addEventListener('click',() => {
      cateringGroup = key;
      cateringNeed = '';
      renderCatering();
      byId('catering-counts').querySelectorAll('button')[choices.findIndex(choice => choice[0] === key)]?.focus();
    });
    return item;
  }));
  const container = byId('catering');
  container.replaceChildren();
  if (cateringGroup === 'special') {
    container.append(element('h3','Desglose de necesidades especiales','catering-section-title'));
    const breakdown = element('div',undefined,'catering-breakdown-grid');
    for (const option of [...cateringOptions,'Varios']) {
      const matchesNeed = guest => {
        const needs = cateringNeeds(guest);
        return option === 'Varios' ? needs.length > 1 : needs.includes(option);
      };
      const button = element('button',undefined,'catering-need-filter');
      button.type = 'button';
      button.setAttribute('aria-pressed',String(cateringNeed === option));
      button.setAttribute('aria-controls','catering-people');
      button.append(element('span',option),element('strong',String(special.filter(matchesNeed).length)));
      button.addEventListener('click',() => {
        cateringNeed = cateringNeed === option ? '' : option;
        renderCatering();
        [...byId('catering').querySelectorAll('.catering-need-filter')].find(item => item.firstChild.textContent === option)?.focus();
      });
      breakdown.append(button);
    }
    container.append(breakdown);
  }
  const people = cateringGroup === 'special' ? special.filter(guest => {
    if (!cateringNeed) return true;
    const needs = cateringNeeds(guest);
    return cateringNeed === 'Varios' ? needs.length > 1 : needs.includes(cateringNeed);
  }) : confirmed.filter(guest => category(guest) === cateringGroup);
  const titles = {adulto:'Adultos',adolescente:'Adolescentes',nino:'Niños',special:'Personas con necesidades especiales'};
  const title = cateringNeed ? cateringNeed + ' · ' + people.length : titles[cateringGroup] + ' · ' + people.length;
  container.append(element('h3',title,'catering-list-heading'));
  const list = element('div',undefined,'catering-list');
  list.id = 'catering-people';
  list.setAttribute('aria-live','polite');
  for (const guest of people) list.append(personLine(guest,cateringNeeds(guest).length ? guest.alergias : ''));
  if (!people.length) list.append(element('p','No hay personas en esta selección.','empty'));
  container.append(list);
}
let financePage = 1;

function renderFinance() {
  const confirmed = guests.filter(attending);
  const counts = {adulto:0,adolescente:0,nino:0,'sin asignar':0};
  for (const guest of confirmed) counts[category(guest)]++;
  const summary = byId('finance-summary');
  summary.replaceChildren(
    line('Adultos',counts.adulto),
    line('Adolescentes',counts.adolescente),
    line('Niños',counts.nino)
  );
  const keys = ['adulto','adolescente','nino'];
  const missing = keys.filter(key => counts[key] && prices[key] === null);
  const guestTotal = keys.reduce((sum,key) => sum + counts[key] * (prices[key] ?? 0),0);
  const providerTotal = (providerCount ?? 0) * (prices.proveedor ?? 0);
  const partial = missing.length > 0 || counts['sin asignar'] > 0 || providerCount === null || (providerCount > 0 && prices.proveedor === null);
  const breakdown = element('div',undefined,'finance-breakdown');
  for (const [label,amount] of [['Invitados',guestTotal],['Proveedores',providerTotal]]) {
    const tile = element('div',undefined,'finance-cost-tile');
    tile.append(element('span',label),element('strong',money(amount)));
    breakdown.append(tile);
  }
  summary.append(breakdown);
  const totalLine = line(partial ? 'Coste estimado (parcial)' : 'Coste estimado', money(guestTotal + providerTotal));
  totalLine.classList.add('finance-total');
  summary.append(totalLine);
  if (partial) {
    const labels = {adulto:'adulto',adolescente:'adolescente',nino:'niño'};
    const pending = [];
    if (missing.length) pending.push('Falta el precio de ' + missing.map(key => labels[key]).join(', '));
    if (providerCount === null) pending.push('indica una cantidad válida de proveedores');
    if (providerCount > 0 && prices.proveedor === null) pending.push('falta el precio del cubierto de proveedor');
    if (counts['sin asignar']) pending.push('faltan ' + counts['sin asignar'] + ' cubierto(s) por asignar');
    summary.append(element('p','Estimación parcial. ' + pending.join('; ') + '.','empty'));
  }
  renderFinanceGuests(confirmed);
}

function renderFinanceGuests(confirmed) {
  const list = byId('finance-guests');
  list.replaceChildren();
  if (!confirmed.length) {
    list.append(element('p','Todavía no hay asistentes confirmados.','empty'));
    return;
  }
  const order = {adulto:0,adolescente:1,nino:2,'sin asignar':3};
  const labels = {adulto:'Adulto',adolescente:'Adolescente',nino:'Niño','sin asignar':'Sin asignar'};
  const people = [...confirmed].sort((a,b) => order[category(a)] - order[category(b)] || fullName(a).localeCompare(fullName(b),'es',{sensitivity:'base'}));
  const pages = Math.ceil(people.length / 10);
  financePage = Math.max(1,Math.min(financePage,pages));

  const wrap = element('div',undefined,'finance-table-wrap');
  const table = element('table',undefined,'finance-list-table');
  const head = element('thead');
  const headings = element('tr');
  for (const label of ['Invitado','Tipo de cubierto','Importe aplicado']) {
    const cell = element('th',label);
    cell.scope = 'col';
    headings.append(cell);
  }
  head.append(headings);
  const body = element('tbody');
  for (const guest of people.slice((financePage - 1) * 10,financePage * 10)) {
    const key = category(guest);
    const row = element('tr');
    const name = element('td',fullName(guest),'finance-list-name');
    const type = element('td',undefined,'finance-list-type');
    type.append(element('span',labels[key] || 'Sin asignar','finance-list-badge'));
    const price = key !== 'sin asignar' ? prices[key] : null;
    const amount = element('td',price === null || price === undefined ? 'Sin definir' : money(price),'finance-list-amount');
    row.append(name,type,amount);
    body.append(row);
  }
  table.append(head,body);
  wrap.append(table);
  list.append(wrap);

  const nav = element('nav',undefined,'finance-list-pagination');
  nav.setAttribute('aria-label','Páginas del listado de cubiertos');
  const previous = element('button','Anterior','finance-page-button');
  previous.type = 'button';
  previous.disabled = financePage === 1;
  const info = element('span','Página '+financePage+' de '+pages,'finance-page-info');
  info.setAttribute('aria-live','polite');
  info.tabIndex = -1;
  const next = element('button','Siguiente','finance-page-button');
  next.type = 'button';
  next.disabled = financePage === pages;
  const changePage = offset => {
    financePage += offset;
    renderFinanceGuests(guests.filter(attending));
    const buttons = byId('finance-guests').querySelectorAll('.finance-page-button');
    const target = buttons[offset > 0 ? 1 : 0];
    if (target && !target.disabled) target.focus();
    else byId('finance-guests').querySelector('.finance-page-info')?.focus();
  };
  previous.addEventListener('click',() => changePage(-1));
  next.addEventListener('click',() => changePage(1));
  nav.append(previous,info,next);
  list.append(nav);
}

function matches(guest) {
  const search = normalize(byId('search').value);
  if (search && !normalize(fullName(guest)).includes(search)) return false;
  const attendance = byId('attendance-filter').value;
  if (attendance === 'yes' && !yes(guest.asistencia)) return false;
  if (attendance === 'no' && !no(guest.asistencia)) return false;
  if (attendance === 'other' && (yes(guest.asistencia) || no(guest.asistencia))) return false;
  const bus = byId('bus-filter').value;
  if (bus && !attending(guest)) return false;
  if (bus === 'yes' && !usingBus(guest)) return false;
  if (bus === 'no' && busTrip(guest) !== 'no') return false;
  if (bus === 'other' && busTrip(guest) !== 'unspecified') return false;
  if (['ida','vuelta','ida_vuelta','unknown'].includes(bus) && busTrip(guest) !== bus) return false;
  const vote = byId('vote-filter').value;
  const selectedVote = sharedValue(guest,'voto');
  // Los votos antiguos siguen siendo consultables sin asignarles un trayecto.
  if (vote && !needsReturn(guest) && !(busTrip(guest) === 'unknown' && ['A','B','C'].includes(selectedVote))) return false;
  if (vote === 'none' && ['A','B','C'].includes(selectedVote)) return false;
  if (vote && vote !== 'none' && selectedVote !== vote) return false;
  const stop = normalize(byId('stop-filter').value);
  if (stop && !normalize(guest.parada).includes(stop)) return false;
  const cover = byId('cover-filter').value;
  if (cover && category(guest) !== cover) return false;
  const detail = byId('detail-filter').value;
  if (detail === 'allergies' && !hasNeeds(guest)) return false;
  if (detail === 'songs' && !String(sharedValue(guest,'cancion')).trim()) return false;
  if (detail === 'comments' && !String(sharedValue(guest,'comentarios')).trim()) return false;
  return true;
}

function choice(form, label, options, value) {
  const wrapper = element('label',label);
  const select = element('select');
  for (const option of new Set([value,...options])) select.add(new Option(option || 'Sin asignar',option));
  select.value = value;
  wrapper.append(select);
  form.append(wrapper);
  return select;
}

function guestCard(guest, compact = false) {
  const card = element('details',undefined,compact ? 'guest-card compact' : 'guest-card');
  const summary = element('summary');
  if (compact) {
    summary.textContent = 'Ver';
    summary.setAttribute('aria-label','Ver detalles de ' + fullName(guest));
  } else {
    summary.append(element('span',fullName(guest)+' · '+(guest.asistencia || 'Sin confirmar'),'guest-summary-name'),element('span','Ver','guest-summary-action'));
  }
  card.append(summary);
  const content = element('div',undefined,'guest-content');
  const info = element('dl');
  for (const [label,value] of Object.entries({
    'Confirmación conjunta con':companionNames(guest),
    'Asistencia':guest.asistencia, 'Alergias o necesidades':guest.alergias, 'Autobús':busLabel(guest),
    'Parada':guest.parada, 'Preferencia de vuelta':schedules[sharedValue(guest,'voto')] || sharedValue(guest,'voto'),
    'Canción':sharedValue(guest,'cancion'), 'Comentarios':sharedValue(guest,'comentarios'),
    'Cubierto':guest.cubierto, 'Fecha de respuesta':guest.fechaCliente
  })) {
    if (value) info.append(element('dt',label),element('dd',value));
  }
  content.append(info);
  if (guest.submissionId) {
    const form = element('form',undefined,'edit');

    const cover = choice(form,'Tipo de cubierto',['','Adulto','Adolescente','Cubierto niño'],guest.cubierto || '');
    const save = element('button','Guardar cubierto','save-cover');
    save.type = 'submit';
    form.append(save);
    if (!['Pendiente', 'Revisado'].includes(guest.estado)) {
      save.disabled = true;
      form.append(element('p','Esta respuesta no admite edición desde el panel. Revisa los datos de su fila en la hoja.','edit-note'));
    }
    form.addEventListener('submit',async event => {
      event.preventDefault();
      save.disabled = true;
      try {
        const version = sessionVersion;
        await request('guest',{submissionId:guest.submissionId,estado:guest.estado,cubierto:cover.value});
        if (version !== sessionVersion) return;
        if (!await refresh()) return;
        message('Cambios guardados para '+fullName(guest)+'.');
      } catch(error) { if (!error.sessionChanged && !logoutPending) message(error.message); }
      finally { save.disabled = false; }
    });
    content.append(form);
  } else {
    content.append(element('p','Esta respuesta no tiene identificador y se puede consultar, pero no editar desde el panel.','empty'));
  }
  card.append(content);
  return card;
}

function renderGuests() {
  const selectedDetail = byId('detail-filter').value;
  const detailColumn = selectedDetail === 'comments' ? {label:'Mensaje',key:'comentarios'} :
    selectedDetail === 'songs' ? {label:'Canción',key:'cancion'} : {label:'Alimentación',key:'alergias'};
  const visibleDetail = guest => detailColumn.key === 'alergias' ? guest.alergias : sharedValue(guest,detailColumn.key);
  const filtered = guests.filter(matches);
  const limit = byId('page-size').value === 'all' ? Math.max(filtered.length,1) : Number(byId('page-size').value);
  const pages = Math.max(1,Math.ceil(filtered.length / limit));
  page = Math.min(page,pages);
  byId('list-count').textContent = filtered.length+' '+(filtered.length === 1 ? 'persona encontrada' : 'personas encontradas');
  const container = byId('guests');
  const current = filtered.slice((page-1)*limit,page*limit);
  container.replaceChildren();
  if (current.length) {
    const tableWrap = element('div',undefined,'table-wrap');
    const table = element('table',undefined,'guest-table');
    const head = element('thead');
    const headings = element('tr');
    for (const label of ['Invitado','Asistencia','Autobús',detailColumn.label,'Cubierto','Detalle']) headings.append(element('th',label));
    head.append(headings);
    const body = element('tbody');
    for (const guest of current) {
      const row = element('tr');
      for (const value of [fullName(guest),guest.asistencia || 'Sin confirmar',busLabel(guest),visibleDetail(guest) || '—',guest.cubierto || 'Sin asignar']) row.append(element('td',value));
      const detail = element('td');
      detail.append(guestCard(guest,true));
      row.append(detail);
      body.append(row);
    }
    table.append(head,body);
    tableWrap.append(table);
    const cards = element('div',undefined,'guest-cards-mobile');
    cards.append(...current.map(guest => {
      const entry = element('div',undefined,'guest-mobile-entry');
      entry.append(guestCard(guest));
      if (selectedDetail === 'comments' || selectedDetail === 'songs') {
        const preview = element('div',undefined,'guest-list-preview');
        preview.append(element('strong',detailColumn.label),element('p',visibleDetail(guest) || '—'));
        entry.append(preview);
      }
      return entry;
    }));
    container.append(tableWrap,cards);
  } else {
    noData(container,guests.length ? 'Ninguna respuesta coincide con los filtros.' : 'Todavía no hay respuestas.');
  }
  byId('page-label').textContent = 'Página '+page+' de '+pages;
  byId('previous').disabled = page <= 1;
  byId('next').disabled = page >= pages;
}

function render() {
  renderSummary();
  renderTransport();
  renderCatering();
  renderFinance();
  renderGuests();
}

async function refresh() {
  const version = sessionVersion;
  let data;
  try { data = await request('guests'); }
  catch (error) { if (version !== sessionVersion && error.status !== 401) return false; throw error; }
  if (version !== sessionVersion) return false;
  if (!Array.isArray(data.guests)) throw new Error('No se han podido leer las respuestas de la hoja.');
  guests = data.guests;
  signedIn(true);
  render();
  byId('updated').textContent = new Date().toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'});
  message('');
  return true;
}

let resetPromise;
function resetSession() {
  if (!resetPromise) {
    resetPromise = request('logout', {}).catch(error => {
      if (error.status === 401) return;
      resetPromise = null;
      throw error;
    });
  }
  return resetPromise;
}

window.addEventListener('pageshow', event => {
  if (event.persisted) {
    signedIn(false);
    resetPromise = undefined;
    resetSession().catch(error => message(error.message));
  }
});

byId('login').addEventListener('submit',async event => {
  event.preventDefault();
  const button = byId('login').querySelector('button');
  if (logoutPending) return;
  button.disabled = true;
  message('Comprobando acceso...');
  try {
    await resetSession();
    await request('login',{password:byId('password').value});
    byId('password').value = '';
    signedIn(true);
    message('Acceso correcto. Cargando respuestas...');
    try { await refresh(); }
    catch(error) {
      if (error.status === 401 || error.sessionChanged) throw error;
      if (logoutPending) return;
      message('Has accedido, pero no se han podido cargar las respuestas. Comprueba la conexión del servidor con Google Sheets y pulsa «Actualizar datos».');
    }
  } catch(error) { if (!error.sessionChanged && !logoutPending) message(error.message); }
  finally { button.disabled = logoutPending; }
});

byId('logout').addEventListener('click',async () => {
  if (logoutPending) return;
  logoutPending = true;
  // Start revocation while the adapter still holds the old session token.
  const revocation = request('logout',{});
  signedIn(false); // Immediately discard local guest data and hide the private panel.
  const version = sessionVersion;
  const button = byId('login').querySelector('button');
  button.disabled = true;
  message('Sesión cerrada en este navegador. Comprobando el cierre en el servidor…');
  try {
    await revocation;
    if (version === sessionVersion) message('Sesión cerrada.');
  } catch(error) {
    if (version === sessionVersion) {
      if (error.status === 401) message('Sesión cerrada.');
      else message('Sesión cerrada en este navegador. No se pudo confirmar el cierre en el servidor. Puedes volver a acceder.');
    }
  } finally {
    logoutPending = false;
    resetPromise = undefined;
    button.disabled = false;
  }
});

byId('refresh').addEventListener('click',async () => {
  const button = byId('refresh');
  button.disabled = true;
  message('Actualizando respuestas...');
  try { await refresh(); }
  catch(error) { if (!error.sessionChanged && !logoutPending) message(error.message); }
  finally { button.disabled = false; }
});

for (const button of document.querySelectorAll('[data-tab]')) {
  button.addEventListener('click',() => openTab(button.dataset.tab));
}
for (const button of document.querySelectorAll('[data-transport-view]')) {
  button.addEventListener('click',() => setTransportView(button.dataset.transportView));
}
for (const id of ['search','attendance-filter','bus-filter','detail-filter','vote-filter','stop-filter','cover-filter','page-size']) {
  byId(id).addEventListener('input',() => { page = 1; renderGuests(); });
}
byId('previous').addEventListener('click',() => { page--; renderGuests(); });
byId('next').addEventListener('click',() => { page++; renderGuests(); });

try {
  const stored = JSON.parse(localStorage.getItem(priceKey) || '{}');
  let hasFractionalPrices = false;
  for (const key of Object.keys(prices)) {
    const value = stored[key];
    if (key === 'proveedor' && Object.hasOwn(stored,key) && value === null) prices[key] = null;
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000000) {
      if (!Number.isInteger(value)) hasFractionalPrices = true;
      prices[key] = Math.round(value);
    }
  }
  if (Number.isInteger(stored.proveedorCount) && stored.proveedorCount >= 0 && stored.proveedorCount <= 1000000) providerCount = stored.proveedorCount;
  byId('price-rounding-note').hidden = !hasFractionalPrices;
} catch {}
for (const key of Object.keys(prices)) {
  byId('prices').elements[key].value = prices[key] === null ? '' : prices[key];
}
byId('provider-count').value = providerCount;

function currentPrices() {
  const next = {};
  for (const key of Object.keys(prices)) {
    const input = byId('prices').elements[key];
    const value = input.value === '' ? null : Number(input.value);
    next[key] = value !== null && Number.isInteger(value) && value >= 0 && value <= 1000000 ? value : null;
  }
  return next;
}

const priceForm = byId('prices');
const providerInput = byId('provider-count');
providerInput.addEventListener('input',() => {
  const value = providerInput.value === '' ? null : Number(providerInput.value);
  providerCount = value !== null && Number.isInteger(value) && value >= 0 && value <= 1000000 ? value : null;
  renderFinance();
});
priceForm.addEventListener('input',event => {
  if (event.target.matches('input[type="number"]')) {
    prices = currentPrices();
    renderFinance();
  }
});
priceForm.querySelectorAll('[data-price-step]').forEach(button => {
  button.addEventListener('click',() => {
    const input = button.closest('.price-control').querySelector('input');
    const current = input.value === '' ? 0 : Number(input.value);
    if (!Number.isFinite(current)) return;
    const next = Math.min(1000000, Math.max(0, Math.round(current) + Number(button.dataset.priceStep)));
    input.value = String(next);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
});
priceForm.addEventListener('submit',event => {
  event.preventDefault();
  if (!priceForm.reportValidity()) return;
  const next = currentPrices();
  try {
    const count = providerInput.value === '' ? null : Number(providerInput.value);
    if (count === null || !Number.isInteger(count) || count < 0 || count > 1000000) {
      message('Indica una cantidad válida de proveedores.');
      return;
    }
    localStorage.setItem(priceKey,JSON.stringify({...next,proveedorCount:count}));
    providerCount = count;
    byId('price-rounding-note').hidden = true;
    prices = next;
    renderFinance();
    message('Precios guardados en este navegador.');
  } catch {
    message('No se han podido guardar los precios en este navegador.');
  }
});

byId('copy-catering').addEventListener('click',async () => {
  const people = guests.filter(attending).filter(hasNeeds);
  if (!people.length) { message('No hay necesidades alimentarias para copiar.'); return; }
  const text = people.map(g => fullName(g)+' · '+g.alergias).join('\n');
  try {
    await navigator.clipboard.writeText(text);
    message('Listado de catering copiado.');
  } catch { message('No se ha podido copiar el listado. Comprueba los permisos del navegador.'); }
});

byId('export').addEventListener('click',() => {
  const fields = [['Nombre','nombre'],['Apellidos','apellidos'],['Pareja','__companion'],['Asistencia','asistencia'],['Alergias','alergias'],['Autobús','autobus'],['Trayecto de autobús','trayectoAutobus'],['Parada','parada'],['Voto','voto'],['Canción','cancion'],['Comentarios','comentarios'],['Cubierto','cubierto'],['Fecha','fechaCliente']];
  const csvValue = value => {
    let text = String(value || '');
    if (/^\s*[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"'+text.replace(/"/g,'""')+'"';
  };
  const rows = [fields.map(([label]) => csvValue(label)).join(';')];
  for (const guest of guests.filter(matches)) rows.push(fields.map(([,key]) => {
    const value = ['autobus','trayectoAutobus'].includes(key) && no(guest.asistencia) ? 'N/A' : key === '__companion' ? companionNames(guest) : ['voto','cancion','comentarios'].includes(key) ? sharedValue(guest,key) : guest[key];
    return csvValue(value);
  }).join(';'));
  const url = URL.createObjectURL(new Blob(['\ufeff'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link = element('a');
  link.href = url;
  link.download = 'invitados-enrique-shinyi.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
});

if (location.protocol === 'file:') {
  message('Para acceder, inicia el servidor del proyecto y abre http://localhost:3000/gestion.html.');
} else {
  resetSession().catch(error => message(error.message));
}


