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
  const riding = attending && fields.bus.value === 'yes';
  details.hidden = !attending;
  details.disabled = !attending;
  fields.bus.required = attending;
  voteWrap.hidden = !riding;
  fields.vote.disabled = !riding;
  fields.stop.disabled = !riding;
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
    alergias: attending ? fields.diet.value.trim() : '',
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
    const reply = await fetch('/api/rsvp', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...response, submissionId: attempt.submissionId, fechaCliente: attempt.fechaCliente}),
      signal: AbortSignal.timeout(20000)
    });
    const data = await reply.json();
    if (!reply.ok || data.ok !== true) throw new Error('Unconfirmed');
    for (const element of fields) element.disabled = true;
    result.textContent = attending ? '¡Gracias! Hemos recibido tu confirmación. Nos vemos en mayo.' : 'Gracias por avisarnos. Hemos recibido tu respuesta.';
  } catch {
    submit.disabled = false;
    result.textContent = 'No hemos podido confirmar la recepción. Conservamos tus datos en este formulario para que puedas volver a enviarlo.';
  }
});