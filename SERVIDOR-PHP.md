# Producción en Plesk (PHP, sin variables de entorno)

La invitación y el panel conservan su JavaScript y las rutas `/api/*` originales. En Plesk, la regla Apache de .htaccess enlaza exclusivamente las cinco rutas existentes con api.php, sin redirección HTTP ni necesidad de Node. También se puede comprobar directamente `/api.php?action=...`. El servidor Node local queda byte a byte intacto. No se modifica la hoja ni su estructura. El archivo de Apps Script propone anunciar la capacidad de parejas ya implementada; no se ha cambiado su despliegue. Los envíos individuales no requieren esa nueva capacidad. La prueba de lectura de la implementación real existente devolvió HTTP 200, ok:true y schema bus-trip-v1, sin marcador couples; por tanto la confirmación conjunta continúa deshabilitada hasta una implantación y prueba atómica separada.

## Archivos públicos

Subir únicamente estos archivos a **httpdocs**: index.html, styles.css, app.js, gestion.html, gestion.css, gestion.js, api.php, la regla de .htaccess (integrarla con cualquier configuración existente) y los recursos públicos ya existentes en assets/. Mantener los demás archivos del alojamiento que sean necesarios para HTTPS/servidor, sin sobrescribirlos. No subir .git, .env.local, scripts Node, documentación, pruebas, copias, configuraciones privadas ni imágenes no utilizadas.

Plesk debe procesar la regla Apache mod_rewrite de .htaccess (modo proxy Apache si nginx está delante). Si el hosting es nginx-only o no permite reglas de .htaccess, el administrador debe configurar las cinco rutas internas equivalentes preservando método y cuerpo; no se debe desplegar suponiendo que funciona. Como alternativa para un vhost nginx-only, el administrador puede validar (sin crear una ubicación duplicada) estas directivas de servidor, que devuelven internamente al manejador PHP existente y no cambian el método ni el cuerpo:

```nginx
location ~ ^/api/(rsvp|login|logout|guest|guests)/?$ {
    rewrite ^/api/(rsvp|login|logout|guest|guests)/?$ /api.php?action=$1? last;
}
```

La ruta y el manejador PHP deben estar ya configurados; comprobar nginx -t y las peticiones reales antes de aplicar. No añadir ambas variantes a ciegas. Plesk debe servir api.php con PHP 8.1 o superior (recomendado 8.4/8.5), extensión cURL y HTTPS para www.enriqueyshinyi.es. El servidor debe señalar HTTPS al proceso PHP (HTTPS=on o puerto 443); no se confía en cabeceras enviadas por el cliente. No se precisa activar CORS ni deshabilitar controles de seguridad. Las páginas HTML/CSS y el formulario conservan su diseño. Con redirección de dominio canónica, verificar que el origen efectivo coincide con `https://www.enriqueyshinyi.es`.

## Configuración privada fuera de httpdocs

Crear, bajo la raíz del vhost, el directorio privado **boda-private** como hermano de **httpdocs**, y dentro `config.php` y el directorio `runtime/` vacío. Copiar las claves (no valores ficticios) de config-php.example.php. El intérprete PHP del sitio debe poder leer config.php y escribir runtime. Usar permisos restrictivos (directorio 0700, archivo 0600; adaptar propietario al usuario PHP del vhost, no abrir acceso público). Si el hosting impide leer el directorio hermano, pedir al administrador que habilite una ruta privada autorizada dentro de las restricciones del vhost; no trasladar secretos a httpdocs ni desactivar open_basedir.

Configurar el origen exacto, hash de contraseña, URL privada de la aplicación web de Apps Script (HTTPS, script.google.com/macros/s/.../exec) y el mismo API_SECRET de la implementación existente. No regenerar ni exponer este secreto. Para el hash usar PHP password_hash con PASSWORD_DEFAULT o un PBKDF2-HMAC-SHA256 con 600.000 iteraciones, sal aleatoria de 16 bytes y salida de 32 bytes, serializado como:

`pbkdf2-sha256$600000$<32 hex de sal>$<64 hex del resultado>`

El formulario nunca contiene credenciales de Google. El servidor usa sesiones privadas de una hora, cookie HttpOnly/SameSite=Strict/Secure, limitación persistente por IP y global de login, y exige origen exacto para POST. No se aceptan cabeceras CORS ni proxy-IP del visitante. Para el backend Google, únicamente se admite la URL de script.google.com indicada y redirección ContentService 302/303 a script.googleusercontent.com/macros/echo por GET, sin reenviar secreto ni cuerpo.

**Parejas:** dejar couples_ready en false hasta verificar la implementación real desplegada de Apps Script contra una hoja de prueba separada: schema bus-trip-v1 y capacidad explícita `couples: couple-v1` (incorporada en google-apps-script.gs, pendiente de verificar y desplegar separadamente si procede), versión couple-v1 en la respuesta de escritura, atomicidad dos filas, reintento sin duplicados, identificadores deterministas, un único voto y trayecto compartido. El backend no considera suficiente una clave de configuración ni la mera existencia del código en Git. Las respuestas individuales siguen requiriendo capability bus-trip-v1 y confirmación de la escritura. Si falla la capacidad o la confirmación, no se muestra éxito.

## Comprobaciones antes de abrir a invitados

1. Confirmar HTTPS, respuesta JSON (no HTML 404) tanto de /api.php?action=guests como de /api/guests sin sesión con HTTP 401, y POST de origen no autorizado con 403. La regla debe conservar los POST y cuerpos, sin redirecciones externas. Verificar el funcionamiento de Apache en el Plesk real antes de abrir a invitados.
2. En entorno de pruebas aislado, probar autenticación correcta y fallida, cierre/caducidad, lectura y actualización de un invitado sintético, individual/reintento/pareja/negativas y los tres trayectos. No usar datos de invitados reales en la prueba.
3. Verificar que ningún archivo privado es accesible por HTTP, y no mostrar errores PHP en producción.
4. Si Apps Script ya se usa en local, preservar su URL y secreto privados. No es necesario instalar Node en Plesk.
5. Conservar la copia de los archivos públicos anteriores para reversión, sin tocar las filas existentes. Si falla alguna prueba, restaurar sólo los archivos públicos anteriores; no eliminar ni reescribir filas existentes.

No se incluye configuración real, no se cambia el despliegue de Google, y el código no demuestra por sí solo que el hosting tenga los permisos o versión adecuados.
