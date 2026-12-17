# Preproducción local de Radio

Se necesita Node.js 22 con soporte para ejecutar TypeScript, pnpm y Docker Compose en un contexto local. La primera ejecución descarga dependencias e imágenes. El entorno carga una estación de AzuraCast, genera una pista ficticia, compila el backend y aplica las migraciones de Prisma en SQLite.

## Verificación automática

```sh
pnpm staging:check
```

Cada ejecución crea un proyecto de Compose independiente y utiliza el puerto local 18766. Los contenedores y su volumen se eliminan al terminar. Si falla una comprobación, el comando devuelve un código de error y muestra los últimos mensajes de los servicios.

El mismo comando corre en GitHub Actions cuando una PR modifica el backend, el despliegue o el entorno. También se puede ejecutar manualmente desde el workflow **Radio staging**.

Para probar solo despliegue y recuperación, ejecuta `node scripts/staging/run.ts recovery`. Usa un contenedor descartable sin red externa, con un repositorio Git local, builds web de prueba y una base SQLite ficticia. Nginx sirve las releases por HTTP con los mismos archivos de configuración de rutas y assets que usa el sitio público. La prueba comprueba la adopción del build existente, los assets de ambas releases, el rollback manual y la recuperación tras fallos de compilación o verificación HTTP. También cubre despliegues parciales, fallos del backend y la restauración de una copia con escrituras confirmadas en el WAL. Los comandos de compilación y systemd, las respuestas del backend y el fallo de verificación HTTP se simulan.

El ensayo del backend usa procesos HTTP locales de prueba y SQLite real. Comprueba la adopción de una instalación anterior, el arranque desde dos releases distintas, la conservación de una escritura y de los medios tras revertir el binario y el rechazo de un rollback con un esquema diferente. La verificación completa también arranca el backend compilado a través de un enlace y usa el volumen de staging para SQLite y los archivos subidos.

La verificación completa arranca la API como `radio` y el servicio de copias como `radio-backup`. Crea una credencial descartable para el bucket de backups en Garage, un almacén S3 local en una red interna. La credencial se monta solo en el servicio de copias. El ensayo comprueba que el token no puede leer un segundo bucket y que la API carece del archivo de credenciales.

El superadministrador inicia el respaldo mediante el endpoint del panel. El servicio sube el archivo y su SHA-256, los vuelve a leer y comprueba el contenido remoto. El panel muestra la verificación en la bitácora y ofrece **Restaurar en staging**. La restauración descarga el archivo, valida el SHA-256 y ejecuta `PRAGMA integrity_check` antes de recuperar SQLite y los medios en un directorio aislado. El ensayo compara una fila recuperada con la que conserva el SQLite activo. Docker sustituye systemd por un socket local y Vitest comprueba la regla de PolicyKit por separado.

La prueba automática usa Garage por defecto. Para probar Cloudflare R2, crea un bucket con `staging` en el nombre y un token **Object Read & Write** limitado a ese bucket. Exporta únicamente esa credencial desde la carpeta de staging de Infisical o prepara un archivo privado con [la plantilla de credenciales](../../scripts/radio-backup-r2.env.example). Pasa su ruta en `RADIO_STAGING_R2_CREDENTIAL_FILE` al ejecutar `pnpm staging:check`. Solo el servicio de copias recibe los valores y acceso de red al endpoint externo. Cada ejecución deja el respaldo bajo un prefijo propio del bucket de staging.

Para un host con systemd, instala ese archivo como `/etc/radio/backup-r2.env`, con propietario `root:root` y modo `0600`. Configura `BACKUP_UPLOAD_ENABLED=true` en `/etc/radio/backup.env` para exigir la verificación remota.

## Inspección local

```sh
pnpm staging:up
pnpm staging:down
```

El gateway escucha en `http://127.0.0.1:18765`. Con `RADIO_STAGING_PORT` se puede elegir otro puerto local. El entorno se conserva entre inspecciones y `staging:down` elimina su base y sus archivos ficticios.

Para inspeccionar el panel web, arranca el frontend con `VITE_API_PROXY_TARGET` apuntando al gateway de staging y entra en `/admin/backups` con una sesión de superadministrador de ese entorno.

## Qué comprueba

- Alta de instalación, envío de una petición ficticia, historial, detalle y notificación SSE para el panel.
- Playlist administrativa, portada y solicitud de canción contra una estación real de AzuraCast.
- Carga de video, conversión con FFmpeg, publicación del MP4 y rechazo de datos que no son video.
- Registro de un cliente de prueba por el WebSocket de workers, asignación de un trabajo y carga de audio generado en AzuraCast.
- Emisión de audio generado por el WebSocket de Radio hacia Liquidsoap e Icecast y cierre tras revocar la sesión administrativa.

La ejecución usa cuentas, credenciales y contenido descartables. AzuraCast y Radio están en una red interna de Docker. Solo Nginx publica un puerto en loopback. El escenario administrativo prepara identidades ficticias en SQLite y usa JWT de ese entorno. El cliente de workers genera audio local para verificar el protocolo y la carga. Para validar Google/Firebase, las notificaciones push, la app Android instalada y la descarga de medios desde YouTube se necesitan pruebas adicionales. El proxy local usa HTTP. TLS, DNS y las reglas de ingreso del servidor se comprueban en el entorno donde se vaya a desplegar.

Las versiones de AzuraCast que ocultan los datos de acceso del DJ requieren configurar `LIVE_STREAMER_PASSWORDS_JSON` como secreto del backend. El usuario y la contraseña deben coincidir con los configurados en la estación. Configura `LIVE_ICECAST_HOST`, `LIVE_ICECAST_PORT` y `LIVE_ICECAST_MOUNT` con los datos de conexión del DJ. El entorno local usa el puerto 8005 y el punto de montaje `/` de la estación ficticia.
