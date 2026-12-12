'use strict';
const backToTopLink = document.querySelector('.back-to-top');
if (backToTopLink) {
  const updateBackToTop = () => { backToTopLink.hidden = window.scrollY < 320; };
  updateBackToTop();
  window.addEventListener('scroll', updateBackToTop, { passive: true });
}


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

// Keep the same id when retrying, even in browsers without crypto.randomUUID().
function newSubmissionId() {
  const cryptoApi = window.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== 'function') throw new Error('random');
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
}

function reflectAllergyGroup(prefix, enabled) {
  const partner = prefix === 'partner';
  const mode = partner ? fields.partnerAllergyMode : fields.allergyMode;
  const options = [...form.querySelectorAll(partner ? 'input[name="partnerAllergyOption"]' : 'input[name="allergyOption"]')];
  const other = partner ? fields.partnerAllergyOther : fields.allergyOther;
  const wantsDetail = enabled && mode.value === 'indicate';
  const otherSelected = wantsDetail && options.some(option => option.value === 'Otros' && option.checked);
  document.querySelector(partner ? '#partner-allergy-detail' : '#allergy-detail').hidden = !wantsDetail;
  document.querySelector(partner ? '#partner-allergy-other-wrap' : '#allergy-other-wrap').hidden = !otherSelected;
  options.forEach(option => { option.disabled = !wantsDetail; });
  other.disabled = !otherSelected;
  other.required = otherSelected;
  other.setCustomValidity(otherSelected && !other.value.trim() ? 'Especifica la necesidad alimentaria.' : '');
  options[0].setCustomValidity(wantsDetail && !options.some(option => option.checked)
    ? 'Selecciona al menos una opción alimentaria.' : '');
}

function selectedAllergies(partner = false) {
  const mode = partner ? fields.partnerAllergyMode : fields.allergyMode;
  const other = partner ? fields.partnerAllergyOther : fields.allergyOther;
  if (mode.value === 'none') return 'Ninguna';
  return [...form.querySelectorAll(partner ? 'input[name="partnerAllergyOption"]:checked' : 'input[name="allergyOption"]:checked')]
    .map(option => option.value === 'Otros' ? 'Otros: ' + other.value.trim() : option.value).join(', ');
}

function reflectAttendance() {
  const attending = fields.attendance.value === 'yes';
  const withPartner = attending && fields.partner.value === 'yes';
  const returning = attending && ['vuelta', 'ida_vuelta'].includes(fields.bus.value);
  details.hidden = !attending;
  details.disabled = !attending;
  fields.partner.required = attending;
  const partnerDetails = document.querySelector('#partner-details');
  partnerDetails.hidden = !withPartner;
  partnerDetails.disabled = !withPartner;
  fields.partnerName.required = withPartner;
  fields.partnerSurname.required = withPartner;
  fields.bus.required = attending;
  voteWrap.hidden = !returning;
  fields.vote.disabled = !returning;
  fields.stop.disabled = !returning;
  reflectAllergyGroup('', attending);
  reflectAllergyGroup('partner', withPartner);
}

form.addEventListener('input', event => {
  const target = event.target;
  if (target === fields.allergyOther || target === fields.partnerAllergyOther) {
    target.setCustomValidity(target.required && !target.value.trim() ? 'Especifica la necesidad alimentaria.' : '');
  }
});
form.addEventListener('change', reflectAttendance);
reflectAttendance();
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled || !form.reportValidity()) return;
  const attending = fields.attendance.value === 'yes';
  const riding = attending && fields.bus.value !== 'no';
  const returning = attending && ['vuelta', 'ida_vuelta'].includes(fields.bus.value);
  const response = {
    nombre: fields.namedItem('name').value.trim(),
    apellidos: fields.surname.value.trim(),
    asistira: attending,
    alergias: attending ? selectedAllergies() : '',
    usaraAutobus: riding,
    trayectoAutobus: attending ? fields.bus.value : 'no',
    parada: returning ? fields.stop.value.trim() : '',
    cancion: attending ? fields.song.value.trim() : '',
    comentarios: fields.comments.value.trim(),
    voto: returning ? fields.vote.value : ''
  };
  if (attending && fields.partner.value === 'yes') {
    response.pareja = {
      nombre: fields.partnerName.value.trim(),
      apellidos: fields.partnerSurname.value.trim(),
      alergias: selectedAllergies(true)
    };
    if (!response.pareja.nombre || !response.pareja.apellidos) {
      result.textContent = 'Escribe el nombre y los apellidos de tu pareja.';
      return;
    }
  }
  if (!response.nombre || !response.apellidos) {
    result.textContent = 'Escribe tu nombre y tus apellidos.';
    return;
  }
  const signature = JSON.stringify(response);
  if (!attempt || attempt.signature !== signature) {
    try {
      attempt = {signature, submissionId: newSubmissionId(), fechaCliente: new Date().toISOString()};
    } catch {
      result.textContent = 'No se ha podido preparar el envío en este navegador. Prueba con otro navegador o contacta con los novios. Tus datos siguen en el formulario.';
      return;
    }
  }
  const previousDisabled = [...form.elements].map(control => [control, control.disabled]);
  previousDisabled.forEach(([control]) => { control.disabled = true; });
  result.textContent = 'Enviando tu respuesta…';
  let timeout;
  try {
    if (location.protocol === 'file:') {
      throw new Error('backend');
    }
    const controller = new AbortController();
    timeout = setTimeout(() => controller.abort(), 20000);
    const reply = await fetch('/api/rsvp', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...response, submissionId: attempt.submissionId, fechaCliente: attempt.fechaCliente}),
      signal: controller.signal
    });
    if (reply.status === 404 || reply.status === 405 ||
        !(reply.headers.get('content-type') || '').includes('application/json')) {
      throw new Error('backend');
    }
    const data = await reply.json();
    if (!reply.ok && data.code === 'couple_not_ready') throw new Error('couple_not_ready');
    if (!reply.ok || data.ok !== true) throw new Error('service');
    form.reset();
    attempt = undefined;
    reflectAttendance();
    submit.disabled = false;
    result.textContent = attending ? '¡Gracias! Hemos recibido tu confirmación. Nos vemos en mayo.' : 'Gracias por avisarnos. Hemos recibido tu respuesta.';
  } catch (error) {
    submit.disabled = false;
    const message = error.message === 'couple_not_ready'
      ? 'La confirmación conjunta aún no está disponible. Contacta con los novios para confirmar las dos asistencias.'
      : error.message === 'backend'
        ? 'El servicio de confirmaciones no está disponible en esta dirección. Contacta con los novios para confirmar tu asistencia.'
        : 'No hemos podido guardar tu respuesta en este momento. Contacta con los novios si el problema continúa.';
    result.textContent = message + ' Tus datos siguen en el formulario.';
  } finally {
    clearTimeout(timeout);
    previousDisabled.forEach(([control, disabled]) => { control.disabled = disabled; });
    reflectAttendance();
  }
});

// El número permanece seleccionable si el navegador no permite copiarlo.
const giftCopyButton = document.querySelector('#copy-gift-iban');
const giftIban = document.querySelector('#gift-iban');
const giftCopyStatus = document.querySelector('#gift-copy-status');
if (giftCopyButton && giftIban && giftCopyStatus) {
  giftCopyButton.hidden = false;
  giftCopyButton.addEventListener('click', async () => {
    const account = giftIban.textContent.replace(/\s/g, '');
    let copied = false;
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(account);
        copied = true;
      } catch { /* Probar el método alternativo. */ }
    }
    if (!copied) {
      const helper = document.createElement('textarea');
      helper.value = account;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.left = '-9999px';
      document.body.appendChild(helper);
      helper.select();
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      helper.remove();
      giftCopyButton.focus();
    }
    giftCopyStatus.textContent = copied
      ? 'Número de cuenta copiado.'
      : 'No se ha podido copiar. Puedes seleccionar el número y copiarlo manualmente.';
  });
}
