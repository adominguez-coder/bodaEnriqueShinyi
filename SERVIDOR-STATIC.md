# Variante estática: Plesk sin PHP, Node ni variables de entorno

Esta rama contiene el adaptador de navegador y el contrato de Google Apps Script. **No está activada ni desplegada.** El HTML, JavaScript y Apps Script anterior no se han modificado en Git; la integración mínima del servidor Google se indica abajo, para realizarse de forma privada. No se incluye la URL real de despliegue, contraseñas, API_SECRET, sesiones ni datos de invitados.

## Qué hace y qué necesita

La web estática puede seguir sirviendo archivos desde httpdocs. El navegador envía POST simples (text/plain, JSON) al /exec de Apps Script y exige leer una respuesta JSON verificada por CORS. No utiliza no-cors, JSONP, contraseñas públicas ni éxito supuesto. Se ha comprobado que el /exec existente permite CORS real desde el origen previsto y rechaza peticiones no autenticadas; **todavía no implementa este nuevo contrato**. El contrato anterior protegido por API_SECRET permanece disponible sin cambios.

Es inevitable una configuración única en el **proyecto privado de Google Apps Script**, sin configurar Plesk:

1. Conservar/exportar el código y versión actualmente desplegados. Crear una copia de ensayo con hoja ficticia, no usar la hoja real para pruebas de escritura.
2. Añadir google-apps-script-static.gs al proyecto privado y, **sólo en el editor de Google Apps Script**, insertar una línea inmediatamente después de `const data = JSON.parse(event.postData.contents);` y antes de `authenticate_(data.secret);`:

   ```javascript
   if (data && data.staticVersion === 'wedding-static-v1') return json_(staticDispatch_(data));
   ```

   No sustituir el resto del código ni alterar el ID de hoja. La rama no reproduce el archivo existente que contiene un identificador de hoja privado. Mantener el API_SECRET privado y no incluirlo en código, HTML, navegador ni URL.
3. En Propiedades del script, configurar STATIC_ENABLED en true sólo en el despliegue intencionado y STATIC_ADMIN_VERIFIER con el HMAC-SHA256 de la contraseña del panel (mensaje UTF-8), usando el API_SECRET privado existente como clave UTF-8, expresado exactamente en 64 caracteres hexadecimales minúsculos. Derivar en un entorno privado, no imprimir ni registrar contraseña, clave o verificador. No almacenar STATIC_ADMIN_PASSWORD; eliminar esa propiedad previa si existe tras validar la configuración. Dejar STATIC_COUPLES_READY en false. Las propiedades son privadas del proyecto Google, no variables de entorno Plesk. Usar contraseña fuerte; no reutilizar API_SECRET.
4. Verificar despliegue aislado con la copia ficticia: capacidad marker wedding-static-v1 y bus-trip-v1; login, logout, caducidad; listado y edición bloqueados sin sesión; contenido inválido y límites; RSVP individual y reintento; pareja mediante la prueba atómica exacta antes de habilitar STATIC_COUPLES_READY. No considerar suficiente el mero código o una respuesta de capability.
5. Tras aprobación y preparación del despliegue real, actualizar la aplicación web Google como nueva versión del /exec existente, ejecutando como propietario autorizado y conservando permisos y secreto anteriores. Revalidar la respuesta CORS y la capacidad del contrato; no realizar escrituras de prueba sobre la hoja real sin autorización.
6. Sólo entonces activar la integración colocando **antes** del script de la invitación y antes del script del panel una etiqueta como esta, con la URL /exec pública prevista (no una credencial):
   
   ```html
   <script src="static-api.js" data-endpoint="https://script.google.com/macros/s/ID_PUBLICO_DEL_DESPLIEGUE/exec"></script>
   ```

   Está pendiente esta integración en los dos HTML; no se ha reescrito su cuerpo. El mismo archivo static-api.js debe estar en httpdocs, junto a los archivos públicos existentes. Si se usa el servidor Node local, dejar la etiqueta ausente en esa copia. El adaptador solo intercepta exactamente /api/rsvp, /api/login, /api/guests, /api/guest y /api/logout; las demás solicitudes quedan intactas. Si falta o no es válida la URL, falla cerrado para las rutas API. No publicar la URL antes de verificar el contrato previsto.

En Plesk no se necesita configuración privada, reescritura ni PHP para esta variante. No desplegar los .gs, documentación o configuraciones privadas en httpdocs; son archivos para el editor Google, no para el servidor público. Si Plesk aplica una política CSP que bloquea el /exec o su redirección Google, revisar únicamente el permiso connect-src necesario con el administrador; no desactivar restricciones en bloque.

## Seguridad y límites

- La contraseña la escribe la persona autorizada; el navegador no la almacena en fuente, sesión persistente ni URL. Google verifica del lado del servidor el HMAC-SHA256 con API_SECRET privado y compara el verificador de 64 hexadecimales en tiempo constante. No conserva la contraseña en propiedades. Al rotar API_SECRET, regenerar el verificador antes de habilitar la variante. Una comparación puramente de JavaScript no protege los datos de invitados.
- El token de sesión, generado con dos UUID aleatorios, se conserva en memoria de la página, nunca en localStorage. Su digest se conserva en caché privada Google durante un máximo de una hora; cierre de sesión revoca el token, recarga requiere login. La pérdida de caché falla cerrado.
- No hay lectura/edición/listado público de invitados. El único endpoint público de escritura es la confirmación RSVP limitada a la forma prevista, con validación server-side, datos escapados para fórmulas, identificador y reintento idempotentes, y bloqueo compartido con API_SECRET. No se admiten operaciones arbitrarias de hoja.
- Apps Script no ofrece una IP de origen fiable al evento web. Se aplican límites **globales persistentes** de 100 confirmaciones/10 minutos y 25 intentos de login/15 minutos, no una falsa protección por IP u origen. Un atacante podría consumir el cupo o enviar confirmaciones falsificadas con IDs nuevos, como sucede en formularios de invitación públicos; si se necesita una protección mayor, valorar código de invitación o CAPTCHA antes de abrir, sin añadirlo sin autorización.
- Sólo se considera pareja confirmada si la versión real admite el contrato y devuelve el resultado exacto couple-v1/bus-trip-v1; no habilitar la propiedad por defecto. El voto se conserva únicamente en el primer registro de la pareja.
- El adaptador no convierte HTTP200 arbitrario, HTML, CORS opaco, error, versión incorrecta o escritura no confirmada en éxito. No hay cola offline; un reintento idéntico durante la página abierta conserva el UUID anterior como en el frontend actual.

## Estado

Código y pruebas sintéticas separados; no se ha desplegado Apps Script, no se ha consultado ni mutado ningún invitado real, no se ha activado la web estática. La prueba CORS real existente confirmó únicamente transporte y rechazo no autenticado, no el nuevo contrato. Requiere revisión independiente y configuración/verificación Google antes del cambio de web. La rama del backend PHP se conserva como alternativa, sin afectar a main.
