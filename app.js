'use strict';

const ceremony = Date.parse('2027-05-08T18:00:00+02:00');
const clock = document.querySelector('#countdown');
const units = ['días', 'horas', 'minutos', 'segundos'];
const digits = units.map(unit => {
  const box = document.createElement('span');
  const digit = document.createElement('b');
  box.append(digit, unit);
  clock.append(box);
  return digit;
});

function updateCountdown() {
  const remaining = Math.max(0, Math.floor((ceremony - Date.now()) / 1000));
  const values = [Math.floor(remaining / 86400), Math.floor(remaining / 3600) % 24, Math.floor(remaining / 60) % 60, remaining % 60];
  digits.forEach((digit, index) => {
    digit.textContent = String(values[index]).padStart(2, '0');
  });
  if (!remaining) document.querySelector('#count-title').textContent = '¡Llegó el gran día!';
}
updateCountdown();
setInterval(updateCountdown, 1000);

const form = document.querySelector('#rsvp');
const fields = form.elements;
const details = document.querySelector('#guest-details');
const voteWrap = document.querySelector('#vote-wrap');
const result = document.querySelector('#result');
const submit = form.querySelector('button');
let attempt;

function reflectAttendance() {
  const attending = fields.attendance.value === 'yes';
  const notAttending = fields.attendance.value === 'no';
  const riding = !notAttending && fields.bus.value === 'yes';
  details.hidden = notAttending;
  details.disabled = notAttending;
  fields.bus.required = attending;
  voteWrap.hidden = !riding;
  fields.vote.disabled = !riding;
  fields.stop.disabled = !riding;
  reflectAllergies(notAttending);
}

function reflectAllergies(notAttending) {
  const wantsDetail = !notAttending && fields.allergyMode.value === 'indicate';
  const options = [...form.querySelectorAll('input[name="allergyOption"]')];
  const otherSelected = wantsDetail && options.some(option => option.value === 'Otros' && option.checked);
  document.querySelector('#allergy-detail').hidden = !wantsDetail;
  document.querySelector('#allergy-other-wrap').hidden = !otherSelected;
  options.forEach(option => { option.disabled = !wantsDetail; });
  fields.allergyOther.disabled = !otherSelected;
  fields.allergyOther.required = otherSelected;
  options[0].setCustomValidity(wantsDetail && !options.some(option => option.checked)
    ? 'Selecciona al menos una opción alimentaria.' : '');
}

form.addEventListener('change', reflectAttendance);
reflectAttendance();
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled || !form.reportValidity()) return;
  const attending = fields.attendance.value === 'yes';
  const riding = attending && fields.bus.value === 'yes';
  const response = {
    nombre: fields.namedItem('name').value.trim(),
    apellidos: fields.surname.value.trim(),
    asistira: attending,
    alergias: attending ? (fields.allergyMode.value === 'none' ? 'Ninguna' :
      [...form.querySelectorAll('input[name="allergyOption"]:checked')].map(option =>
        option.value === 'Otros' ? 'Otros: ' + fields.allergyOther.value.trim() : option.value
      ).join(', ')) : '',
    usaraAutobus: riding,
    parada: riding ? fields.stop.value.trim() : '',
    cancion: attending ? fields.song.value.trim() : '',
    comentarios: fields.comments.value.trim(),
    voto: riding ? fields.vote.value : ''
  };
  if (!response.nombre || !response.apellidos) {
    result.textContent = 'Escribe tu nombre y tus apellidos.';
    return;
  }
  const signature = JSON.stringify(response);
  if (!attempt || attempt.signature !== signature) {
    attempt = {signature, submissionId: crypto.randomUUID(), fechaCliente: new Date().toISOString()};
  }
  submit.disabled = true;
  result.textContent = 'Enviando tu respuesta…';
  try {
    if (location.protocol === 'file:') {
      throw new Error('backend');
    }
    const reply = await fetch('/api/rsvp', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...response, submissionId: attempt.submissionId, fechaCliente: attempt.fechaCliente}),
      signal: AbortSignal.timeout(20000)
    });
    if (reply.status === 404 || reply.status === 405 ||
        !(reply.headers.get('content-type') || '').includes('application/json')) {
      throw new Error('backend');
    }
    const data = await reply.json();
    if (!reply.ok || data.ok !== true) throw new Error('service');
    for (const element of fields) element.disabled = true;
    result.textContent = attending ? '¡Gracias! Hemos recibido tu confirmación. Nos vemos en mayo.' : 'Gracias por avisarnos. Hemos recibido tu respuesta.';
  } catch (error) {
    submit.disabled = false;
    const message = error.message === 'backend'
      ? 'El servicio de confirmaciones no está disponible en esta dirección. Contacta con los novios para confirmar tu asistencia.'
      : 'No hemos podido guardar tu respuesta en este momento. Contacta con los novios si el problema continúa.';
    result.textContent = message + ' Tus datos siguen en el formulario.';
  }
});
const heroImage = new Image();
heroImage.addEventListener('load', () => {
  document.querySelector('.hero-content').classList.add('has-hero-art');
});
heroImage.src = 'assets/bormujos.jpg';
