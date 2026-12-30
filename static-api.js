/* Static RSVP adapter: load before the existing app.js or gestion.js.
 * data-endpoint on this script is the intended public HTTPS Apps Script /exec URL.
 * Never put the API_SECRET, admin password or guest data in browser source.
 */
(() => {
  'use strict';
  const nativeFetch=window.fetch.bind(window);
  const routes=new Set(['rsvp','login','guests','guest','logout']);
  const script=document.currentScript;
  const endpoint=script?.dataset?.endpoint||'';
  let url;
  try {
    url=new URL(endpoint);
    if(url.protocol!=='https:'||url.hostname!=='script.google.com'||url.username||url.password||url.port||
       !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)||url.search||url.hash) url=null;
  } catch {url=null;}
  let token='',epoch=0;
  const statuses={bad_request:400,unauthorized:401,not_found:404,rate_limited:429,couple_not_ready:503,service:503};
  function result(status,data) {
    return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
  }
  function unavailable(){return result(503,{ok:false,code:'service',error:'El servicio de la boda no está disponible.'});}
  // Deliberately intercept only the exact existing relative API endpoints, nothing else.
  window.fetch=async function(input,options={}) {
    if(typeof input!=='string'||!input.startsWith('/api/')) return nativeFetch(input,options);
    const action=input.slice(5);
    if(!routes.has(action)) return nativeFetch(input,options);
    const method=(options.method||'GET').toUpperCase();
    if(method!==(action==='guests'?'GET':'POST')) return result(405,{ok:false,error:'Método no permitido.'});
    if(!url)return unavailable();
    let payload;
    if(options.body!==undefined){
      try{payload=JSON.parse(options.body);if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error();}
      catch{return result(400,{ok:false,error:'Datos de formulario incorrectos.'});}
    }
    const protectedAction=['guests','guest','logout'].includes(action);
    if(protectedAction&&!token)return result(401,{ok:false,error:'Inicia sesión.'});
    const captured=token;
    const generation=action==='login'||action==='logout'?++epoch:epoch;
    if(action==='login'||action==='logout')token='';
    const request={staticVersion:'wedding-static-v1',action,...(payload===undefined?{}:{payload}),
      ...(protectedAction?{sessionToken:captured}:{})};
    let controller,timer;
    try {
      if(!options.signal){controller=new AbortController();timer=setTimeout(()=>controller.abort(),30000);}
      const response=await nativeFetch(url.href,{
        method:'POST',mode:'cors',credentials:'omit',cache:'no-store',redirect:'follow',
        headers:{'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify(request),signal:options.signal||controller.signal
      });
      // Opaque CORS, HTML login pages, errors or wrong contract must never imply success.
      if(!response.ok||response.type==='opaque'||response.type==='opaqueredirect'||
         !(response.headers.get('content-type')||'').includes('application/json'))return unavailable();
      const data=await response.json();
      if(!data||typeof data!=='object'||typeof data.ok!=='boolean'||data.staticVersion!=='wedding-static-v1')return unavailable();
      if((protectedAction||action==='login')&&generation!==epoch){
        return result(401,{ok:false,error:'La sesión ha cambiado. Inicia sesión.'});
      }
      if(!data.ok){
        const status=statuses[data.code]||503;
        if(status===401&&protectedAction&&generation===epoch)token='';
        return result(status,{ok:false,code:data.code||'service',error:typeof data.error==='string'?data.error:'No se ha podido completar la operación.'});
      }
      if(action==='login'){
        if(typeof data.sessionToken!=='string'||!/^[0-9a-f]{64}$/.test(data.sessionToken))return unavailable();
        token=data.sessionToken;
        return result(200,{ok:true}); // token remains only in this page's memory
      }
      if(action==='rsvp'){
        if(data.schema!=='bus-trip-v1'||(payload?.pareja!=null&&data.version!=='couple-v1'))return unavailable();
      }
      if(action==='guests'){
        if(!Array.isArray(data.guests))return unavailable();
        return result(200,{ok:true,guests:data.guests});
      }
      return result(200,{ok:true});
    } catch {return unavailable();}
    finally{if(timer)clearTimeout(timer);}
  };
})();
