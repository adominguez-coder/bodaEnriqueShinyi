# Seguimiento de modelos y cuota

Registro de decisiones para este proyecto. «No visible» significa que el entorno no ha facilitado el dato y no debe interpretarse como una selección concreta. No incluir contraseñas, credenciales ni datos de invitados.

## 8 de diciembre de 2026 — Listado de cubiertos e instrucciones de trabajo

- Alcance: simplificación del listado de cubiertos en Economía y documentación del criterio de selección de modelos del proyecto.
- Modelo y nivel del agente principal: no visibles en las herramientas de este encargo. Los agentes de desarrollo se iniciaron heredando la configuración del principal; su modelo y nivel efectivos tampoco se han verificado.
- Motivo: cambio funcional y visual acotado que requiere verificar paginación, categorías y precios sin alterar datos. La selección efectiva de modelo y razonamiento no es observable; no se atribuye un nivel concreto.
- Control: revisión del cambio y pruebas aisladas de los cálculos y la navegación; consultar el resultado final del encargo para su alcance y limitaciones.
- Cuota: el usuario indicó aproximadamente un 45 % semanal restante y una ventana de 4 días y 4 horas hasta el restablecimiento. Es una estimación comunicada por el usuario, no una medición independiente; el consumo real del encargo y el restablecimiento no son visibles.
## 8 de diciembre de 2026 — Auditoría móvil de la web

- Alcance: revisión de la adaptación móvil de la página principal y del panel de gestión, con corrección de los problemas detectados.
- Modelo y razonamiento: la configuración efectiva del agente principal y de los agentes que heredan su configuración no es visible en las herramientas de este encargo; no se atribuye un modelo o nivel concreto.
- Motivo: la auditoría abarca distintas vistas, interacción y accesibilidad móvil; requiere revisar los cambios y sus efectos sin afectar a los datos de invitados ni al trabajo prioritario de OPE.
- Controles: revisión de estructura y reglas adaptables; consultar el resultado final para los hallazgos y comprobaciones completadas. La comprobación gráfica aislada sigue pendiente: el entorno independiente no dispone de copia del proyecto y no se han transferido archivos ni datos sin autorización.
- Cuota y consumo: no visibles; no se dispone de una medición independiente de consumo o de la hora de restablecimiento para este encargo.

## 8 de diciembre de 2026 - Equilibrio de Economía y revisión visual móvil

- Alcance: ajuste visual de la tarjeta de precios y de la etiqueta de proveedores, y continuación de la revisión móvil en un entorno aislado con datos ficticios.
- Modelo y razonamiento: la configuración efectiva del agente principal y de los agentes que heredan su configuración no es visible; no se atribuye un modelo o nivel concreto.
- Motivo: cambio de presentación acotado y revisión de varias vistas que requiere comprobar legibilidad y adaptación sin modificar datos reales.
- Controles: revisión del diff y comprobación de integridad; la comprobación visual aislada se detalla en el resultado del encargo.
- Cuota y consumo: no visibles; no se dispone de una medición independiente.

## 8 de diciembre de 2026 - Sección de regalos

- Alcance: actualizar los datos de regalo y añadir una opción desplegable con copia al portapapeles y texto cercano.
- Modelo y razonamiento: la configuración efectiva del agente principal y del agente de desarrollo heredado no es visible; no se atribuye un modelo o nivel concreto.
- Motivo: cambio acotado que requiere verificar la exactitud de los datos y la interacción accesible, incluidos escenarios en los que falle la copia.
- Controles: comparación con los datos facilitados, comprobación del formato y dígitos de control, sintaxis y pruebas aisladas de copia y errores; no se ha verificado la titularidad ni efectuado una prueba visual en navegador.
- Cuota y consumo: no visibles; no se dispone de una medición independiente.

## 8 de diciembre de 2026 - Texto del botón de regalos

- Alcance: acortar el texto visible del botón de copia.
- Modelo y razonamiento: no visibles; se trata de un cambio de texto puntual y comprobable.
- Controles: revisión del cambio y comprobación de integridad del diff.
- Cuota y consumo: no visibles.

## 12 de diciembre de 2026 - Auditoría de la web

- Alcance: revisión del formulario, gestión, estilos adaptables e integración; correcciones de conservación de datos durante el envío, acceso sin JavaScript, cierre de sesión y visibilidad de avisos.
- Modelo y razonamiento: la configuración efectiva del agente principal y de los agentes que heredan su configuración no es visible; no se atribuye un modelo o nivel concreto.
- Motivo: auditoría de varios flujos y tamaños con riesgos de privacidad, pérdida de datos y accesibilidad; revisión independiente y pruebas aisladas con datos ficticios.
- Controles: sintaxis, integridad del diff y pruebas simuladas de éxito y fallo de envío y de respuesta de actualización posterior al cierre de sesión. El backend se revisó en lectura sin modificar la hoja. La revisión visual en navegador quedó bloqueada por la conexión al servidor aislado y la falta del ejecutable Chromium.
- Cuota y consumo: no visibles; no existe medición independiente de este encargo.

## Ajuste de la muestra de color de las damas de honor

- Alcance: indicar azul acero en la pregunta frecuente y aproximar la muestra al tono de la imagen facilitada.
- Modelo y razonamiento: no visibles; cambio de texto y estilo acotado y verificable.
- Controles: comprobación del texto, el color y la integridad del diff; la muestra en pantalla es orientativa.
- Cuota y consumo: no visibles.

- 2026-12-30: Backend PHP para despliegue Plesk, sin variables de entorno; compatibilidad Node, seguridad, idempotencia Apps Script y QA sintético. Modelo/nivel/cuota no visibles. Sin credenciales, datos reales ni cambios en producción.

- 2026-12-30: variante estática con adaptador navegador, Apps Script autenticado para gestión y RSVP acotado, pruebas CORS real sin credenciales y fixtures independientes; modelo, nivel y cuota no visibles. Sin despliegue o datos reales.

## 1 de enero de 2027 - Cierre de sesión resistente a fallos remotos

- Alcance: ocultación inmediata del panel, eliminación de los datos de invitados de la memoria y vistas locales, tratamiento diferenciado entre cierre local y confirmación de revocación remota, y protección frente a respuestas de una sesión anterior.
- Modelo y razonamiento: no visibles; corrección acotada con impacto en sesión y privacidad, priorizando verificación en el navegador.
- Controles: reproducción del fallo previo y seis escenarios satisfactorios en Chromium headless utilizando la página de gestión de main, el adaptador estático real y un backend aislado con datos ficticios: éxito, respuesta HTTP 503, fallo de red, error de contrato 503, sesión no autorizada y respuesta de actualización atrasada. Se comprobó el cierre local inmediato, eliminación de datos visibles, mensajes coherentes con el resultado remoto y nuevo acceso posterior. Ninguna solicitud a producción ni escritura de datos reales. La causa del 503 del servicio real y el despliegue Plesk no se han verificado.
- Cuota y consumo: no visibles.

## 1 de enero de 2027 - Recuperación del formulario RSVP público

- Alcance: index.html no cargaba el adaptador estático conectado a Google; se añade exactamente el mismo script y endpoint público de gestion.html antes de app.js, sin cambiar campos, diseño, datos ni credenciales.
- Modelo y razonamiento: no visibles; corrección focal con riesgo de pérdida de confirmaciones y prueba de contrato.
- Controles: GET producción confirmó ausencia del adaptador en portada y presencia en gestión; el Apps Script existente devolvió HTTP 200, CORS y capacidades bus-trip-v1 y couple-v1 sin escritura. Sintaxis y diff válidos, cinco escenarios de transporte/confirmación/rechazo con datos ficticios. El despliegue Plesk y escritura de extremo a extremo deben comprobarse aparte.
- Cuota y consumo: no visibles.