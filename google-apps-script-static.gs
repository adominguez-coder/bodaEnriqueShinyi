/**
 * Optional static-site API, separate from the existing server API_SECRET contract.
 * Add this file to the same Apps Script project. Deploy only after isolated tests.
 * No credentials or guest data in source. All requests are POST; no JSONP/doGet.
 */
const STATIC_API_VERSION = 'wedding-static-v1';
function staticReply_(ok, fields) {
  return Object.assign({ok, staticVersion:STATIC_API_VERSION},fields||{});
}
function staticFail_(code,message) {
  const e=new Error(message);e.staticCode=code;throw e;
}
function staticHexDigest_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8)
    .map(x=>(x&255).toString(16).padStart(2,'0')).join('');
}
function staticPasswordMatches_(provided,expected,secret) {
  if(typeof provided!=='string'||!provided||provided.length>256||typeof expected!=='string'||!/^[0-9a-f]{64}$/.test(expected)||typeof secret!=='string'||!secret) return false;
  const a=Utilities.computeHmacSha256Signature(provided,secret,Utilities.Charset.UTF_8)
    .map(x=>(x&255).toString(16).padStart(2,'0')).join('');
  let d=0; for(let i=0;i<64;i++) d|=a.charCodeAt(i)^expected.charCodeAt(i);
  return d===0;
}
function staticRequireObject_(x) {
  if(!x||typeof x!=='object'||Array.isArray(x)) staticFail_('bad_request','Datos de formulario incorrectos.');
  return x;
}
function staticClean_(data,key,max,required=false) {
  const value=data[key]??'';
  if(typeof value!=='string'||value.length>max||(required&&!value.trim())) staticFail_('bad_request','Revisa el campo '+key+'.');
  return value.trim();
}
function staticMakeGuests_(data) {
  staticRequireObject_(data);
  const nombre=staticClean_(data,'nombre',120,true),apellidos=staticClean_(data,'apellidos',160,true);
  const submissionId=staticClean_(data,'submissionId',64,true),fechaCliente=staticClean_(data,'fechaCliente',40,true);
  if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(submissionId)||!Number.isFinite(Date.parse(fechaCliente))) staticFail_('bad_request','Identificador o fecha incorrectos.');
  if(typeof data.asistira!=='boolean'||typeof data.usaraAutobus!=='boolean') staticFail_('bad_request','Revisa asistencia y transporte.');
  const bus=data.asistira&&data.usaraAutobus;
  const requestedTrip=staticClean_(data,'trayectoAutobus',20);
  if(!['','no','ida','vuelta','ida_vuelta'].includes(requestedTrip)||(requestedTrip&&((requestedTrip!=='no')!==bus))) staticFail_('bad_request','Revisa el trayecto de autobús.');
  const trayectoAutobus=requestedTrip||(bus?'':'no');
  const voto=bus&&trayectoAutobus!=='ida'?staticClean_(data,'voto',1):'';
  if(!['','A','B','C'].includes(voto)) staticFail_('bad_request','Voto incorrecto.');
  const first={nombre,apellidos,submissionId,fechaCliente,asistencia:data.asistira?'Sí':'No',autobus:bus?'Sí':'No',
    alergias:data.asistira?staticClean_(data,'alergias',500):'',parada:bus?staticClean_(data,'parada',200):'',
    cancion:staticClean_(data,'cancion',250),comentarios:staticClean_(data,'comentarios',1500),voto,
    estado:'Pendiente',cubierto:data.asistira?'Adulto':'',trayectoAutobus};
  if(data.pareja===undefined||data.pareja===null) return [first];
  if(!data.asistira) staticFail_('bad_request','Revisa los datos de la pareja.');
  const partner=staticRequireObject_(data.pareja);
  const pareja={nombre:staticClean_(partner,'nombre',120,true),apellidos:staticClean_(partner,'apellidos',160,true),alergias:staticClean_(partner,'alergias',500)};
  const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,'pareja:'+submissionId,Utilities.Charset.UTF_8).slice(0,16).map(x=>x&255);
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=bytes.map(x=>x.toString(16).padStart(2,'0')).join('');
  const partnerId=hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  const grupoId=submissionId;
  return [{...first,grupoId},{...first,...pareja,submissionId:partnerId,grupoId,voto:'',cancion:'',comentarios:''}];
}
/** Global durable limits because Apps Script's web app event exposes no trusted client IP. Caller holds script lock. */
function staticRate_(props,key,limit,windowMs) {
  let slot;
  const raw=props.getProperty(key);
  if(raw) {
    try{slot=JSON.parse(raw);}catch{staticFail_('service','Servicio temporalmente no disponible.');}
    if(!slot||!Number.isSafeInteger(slot.count)||!Number.isSafeInteger(slot.until)||slot.count<0) staticFail_('service','Servicio temporalmente no disponible.');
  }
  const now=Date.now();
  if(!slot||slot.until<=now) slot={count:0,until:now+windowMs};
  slot.count=Math.min(limit+1,slot.count+1);
  props.setProperty(key,JSON.stringify(slot));
  if(slot.count>limit) staticFail_('rate_limited','Demasiados intentos. Espera unos minutos.');
}
function staticSessionKey_(token) {
  if(typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token)) staticFail_('unauthorized','Inicia sesión.');
  return 'boda-static-session:'+staticHexDigest_(token);
}
function staticNewSession_() {
  const token=(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'').toLowerCase();
  const key=staticSessionKey_(token);
  CacheService.getScriptCache().put(key,'admin',3600);
  return token;
}
function staticRequireSession_(token) {
  const key=staticSessionKey_(token);
  if(CacheService.getScriptCache().get(key)!=='admin') staticFail_('unauthorized','Inicia sesión.');
  return key;
}
function staticDispatch_(data) {
  try {
    staticRequireObject_(data);
    const props=PropertiesService.getScriptProperties();
    if(props.getProperty('STATIC_ENABLED')!=='true') staticFail_('service','El servicio está pendiente de configuración.');
    const action=data.action;
    if(!['capabilities','rsvp','login','guests','guest','logout'].includes(action)) staticFail_('not_found','Operación no disponible.');
    if(action==='capabilities') return staticReply_(true,{schema:'bus-trip-v1',couples:props.getProperty('STATIC_COUPLES_READY')==='true'?'couple-v1':null});
    // Same lock as legacy server API: no mixed-route race during duplicate check/write.
    const lock=LockService.getScriptLock();
    if(!lock.tryLock(20000)) staticFail_('service','Servicio ocupado.');
    try {
      if(action==='rsvp') {
        staticRate_(props,'STATIC_RATE_RSVP',100,10*60000);
        const guests=staticMakeGuests_(data.payload);
        if(guests.length===2&&props.getProperty('STATIC_COUPLES_READY')!=='true') staticFail_('couple_not_ready','La confirmación conjunta aún no está disponible.');
        const result=guests.length===1?addGuest_(sheet_(),guests[0]):addGuests_(sheet_(),{version:'couple-v1',guests});
        if(result.ok!==true||result.schema!=='bus-trip-v1'||(guests.length===2&&result.version!=='couple-v1')) staticFail_('service','No se ha podido confirmar la respuesta.');
        // Do not reveal whether an existing submission identifier was found.
        return staticReply_(true,{schema:'bus-trip-v1',...(guests.length===2?{version:'couple-v1'}:{})});
      }
      if(action==='login') {
        const expected=props.getProperty('STATIC_ADMIN_VERIFIER'),secret=props.getProperty('API_SECRET');
        if(typeof expected!=='string'||!/^[0-9a-f]{64}$/.test(expected)||!secret) staticFail_('service','La contraseña del panel está pendiente de configuración.');
        staticRate_(props,'STATIC_RATE_LOGIN',25,15*60000);
        const d=staticRequireObject_(data.payload);
        if(!staticPasswordMatches_(d.password,expected,secret)) staticFail_('unauthorized','Contraseña incorrecta.');
        return staticReply_(true,{sessionToken:staticNewSession_()});
      }
      const key=staticRequireSession_(data.sessionToken);
      if(action==='logout') {
        CacheService.getScriptCache().remove(key);
        return staticReply_(true);
      }
      if(action==='guests') {
        const result=listGuests_(sheet_());
        return staticReply_(true,{guests:result.guests});
      }
      const d=staticRequireObject_(data.payload);
      const submissionId=staticClean_(d,'submissionId',120,true);
      if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(submissionId)||!['Pendiente','Revisado'].includes(d.estado)||
        !['','Adulto','Adolescente','Cubierto niño'].includes(d.cubierto)) staticFail_('bad_request','Estado o cubierto incorrectos.');
      const result=updateGuest_(sheet_(),{submissionId,estado:d.estado,cubierto:d.cubierto});
      if(result.ok===false&&result.code==='not_found') staticFail_('not_found','Respuesta no encontrada.');
      if(result.ok!==true) staticFail_('service','No se ha podido actualizar la respuesta.');
      return staticReply_(true);
    } finally {lock.releaseLock();}
  } catch(e) {
    // No password, token, guest, upstream details or raw request in logs/responses.
    return staticReply_(false,{code:e.staticCode||'service',error:e.staticCode?e.message:'No se ha podido completar la operación.'});
  }
}
