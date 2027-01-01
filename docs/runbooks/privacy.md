# Despliegue y atención de privacidad

La política pública está en `apps/web/src/legal/legal-docs.ts`. Las cuatro copias de `docs/legal` se cotejan con ella en las pruebas de web. La versión que envían los formularios y preferencias está en `packages/types/src/privacy.ts`.

## Publicación

1. Coordina la migración de Prisma y la publicación de API, web y móvil. La API rechaza formularios que omiten la declaración de mayoría de edad o la versión vigente del aviso. Los clientes anteriores requieren actualización para enviar peticiones y opiniones.
2. Genera una compilación nativa de Android. El manifiesto incorpora los cambios para evitar el registro automático de Firebase Messaging y la compilación retira el SDK de Sentry.
3. Prueba una instalación limpia, una instalación actualizada y ambas opciones de Privacidad y datos. Comprueba que la escucha, los avisos generales y los recordatorios locales están disponibles con las opciones remotas apagadas.
4. Actualiza Seguridad de los datos en Play Console con la versión distribuida. Revisa contenido de formularios, nombre y contacto opcionales, identificador de instalación, interacción, diagnósticos, zona aproximada y token de avisos. Revisa los proveedores, las excepciones de Google para el uso compartido y las edades declaradas. Si publicas en App Store, revisa también su ficha de privacidad. [Guía de Google Play](https://support.google.com/googleplay/android-developer/answer/10787469) · [Guía de App Store](https://developer.apple.com/app-store/app-privacy-details/)
5. Confirma el teléfono y el área formal de atención del responsable, y comprueba la configuración real de AzuraCast, la rotación de registros y respaldos y los encargados activos antes de publicar afirmaciones específicas sobre producción.

## Solicitudes y respaldos

- Para un formulario reciente, el código privado permite eliminarlo de la base activa. Para solicitudes sin código o información anterior, verifica identidad o representación por el canal privado y busca únicamente los datos necesarios para atenderla. Revisa también correos históricos que aún puedan contener el texto de peticiones.
- La limpieza diaria del backend elimina formularios, diagnósticos e instalaciones inactivas según los plazos publicados. Revisa los errores del trabajo de retención como parte de la operación del servicio.
- Al restaurar sobre una base existente, `scripts/radio-restore.sh` compara la copia con una instantánea de la base detenida antes del reemplazo. Excluye filas de privacidad que ya no existen y conserva las preferencias vigentes en instalaciones presentes en ambas bases. Si la base actual se perdió, restaura primero en un entorno aislado y reconcilia las solicitudes de supresión y revocación conocidas antes de reabrir el servicio.

## Informes de fallos móviles

Publica el backend con la migración `20270101000000_add_app_error_reports` antes de distribuir la app que envía informes. En el panel, abre **Uso de la app → Fallos reportados → Ver traza** para consultar la compilación, la actualización y las posiciones en el paquete de JavaScript. Para localizar esas posiciones en el código fuente, usa el mapa de código de la compilación o actualización correspondiente.
