# Servidor de la boda

> **Plesk / httpdocs**: para producción sin Node ni variables de entorno, usa [SERVIDOR-PHP.md](SERVIDOR-PHP.md). Esta guía mantiene el flujo Node local y la alternativa de despliegue Node.

El mismo proceso Node sirve la invitación, recibe las confirmaciones y protege el panel de invitados en `/gestion.html`. Requiere Node 22 o superior. Utiliza módulos incluidos con Node.

## Configuración local

La copia de trabajo de Álvaro incluye `.env.local` con la contraseña del panel. Para conectar Google Sheets:

1. Habilita Google Sheets API en el proyecto de Google Cloud de tu cuenta de servicio.
2. Comparte únicamente la hoja de la boda con el correo de esa cuenta, con permiso de edición. Conserva el acceso general restringido.
3. Guarda el JSON privado de la cuenta fuera del repositorio. Añade a `.env.local` la línea `GOOGLE_APPLICATION_CREDENTIALS=C:/ruta/privada/cuenta.json` con la ubicación real.
4. Ejecuta `node --env-file=.env.local server.mjs` desde el proyecto. Abre `http://localhost:3000` y `http://localhost:3000/gestion.html`.

En una copia recién clonada, crea `.env.local` e incluye `ADMIN_PASSWORD` junto a la credencial de Google. El servidor permite ver la invitación sin credenciales y solo confirma una respuesta tras guardarla en Sheets.

## Producción

Ejecuta `node server.mjs` detrás de HTTPS y configura estas variables en el gestor de secretos o de entorno del alojamiento:

| Variable | Valor |
| --- | --- |
| NODE_ENV | production |
| PUBLIC_ORIGIN | Origen HTTPS público de la web |
| ADMIN_PASSWORD | Contraseña privada del panel |
| GOOGLE_APPLICATION_CREDENTIALS | Ruta al archivo privado de la cuenta de servicio |
| GOOGLE_SERVICE_ACCOUNT_JSON | Alternativa a la ruta anterior con el JSON en el almacén de secretos |
| SPREADSHEET_ID | Opcional. El valor predeterminado identifica la hoja de esta boda. |
| PORT | Puerto del servicio, 3000 por defecto |

Usa una instancia del servidor para mantener sesiones y límites de intentos en memoria. El proxy debe servir la web y la API desde el mismo origen. Las sesiones caducan tras una hora y se cierran cuando el servidor se reinicia. El límite de acceso cuenta cinco intentos por dirección de conexión y veinticinco en total cada quince minutos. Detrás de un proxy puede aplicarse el primer límite al conjunto de visitantes.

La pestaña `Invitados` recibe fecha de recepción en A y los datos del formulario en B:N. El guardado crea un marcador y una fila dentro de una operación atómica. Al repetir un envío con el mismo identificador se reconoce la confirmación previa. El panel permite revisar respuestas, actualizar el estado y tipo de cubierto, y consultar preferencias de vuelta A/B/C.

## Alternativa con Google Apps Script

El archivo google-apps-script.gs es la API de la hoja de Enrique y Shinyi. Node realiza las llamadas y mantiene protegido el acceso al panel.

1. Abre la hoja de la boda y ve a Extensiones > Apps Script. Revisa primero si ya hay un proyecto y conserva cualquier código existente.
2. Crea un archivo de código con el contenido de google-apps-script.gs, evitando funciones o constantes duplicadas en ese proyecto.
3. En Configuración del proyecto > Propiedades del script, crea API_SECRET con un valor aleatorio privado de al menos 32 caracteres. No lo publiques ni lo guardes en el repositorio.
4. En Implementar > Nueva implementación, selecciona Aplicación web, con ejecución como la cuenta propietaria autorizada y acceso para cualquier usuario, incluidos anónimos. Todas las operaciones del script exigen el secreto.
5. Concede los permisos de Google necesarios y guarda la URL terminada en /exec.
6. Configura APPS_SCRIPT_URL con esa URL y APPS_SCRIPT_SECRET con el mismo valor de API_SECRET en el entorno privado de Node. Reinicia el servidor. No compartas el secreto.

El script serializa operaciones, comprueba el identificador de envío para evitar duplicados, escapa valores interpretables como fórmulas y devuelve las respuestas únicamente al servidor. El servidor mantiene las comprobaciones de sesión del panel.

Comprueba el funcionamiento con una respuesta de prueba identificable y un reintento con el mismo identificador. Verifica una sola fila en Invitados y la lectura en gestión. Después, elimina únicamente la fila de prueba identificada.

## Confirmaciones de pareja

La escritura de parejas mediante Apps Script permanece desactivada por defecto. El servidor rechaza la respuesta conjunta antes de llamar al script si falta la configuracion; las respuestas individuales no cambian.

Solo despues de comprobar que el proyecto de Apps Script realmente desplegado implementa de forma compatible la accion atomica addGuests con la version couple-v1, y de verificar la lectura y los reintentos sobre una hoja de prueba, configurar APPS_SCRIPT_COUPLES_READY=true en el entorno privado de Node y reiniciar el servidor. No habilitar esta variable si se desconoce el codigo desplegado. La columna O de Invitados contiene grupoId, compartido por ambas filas.
