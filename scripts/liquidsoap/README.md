# Locutor entre canciones

El backend prepara cada aviso para el minuto previsto de salida en la zona horaria de la estación. Liquidsoap decide al terminar la pista. Si cambia la pista, llega un directo, se pierde el estado del motor o ya no cabe el aviso completo en ese minuto, la música sigue. El retardo adicional del reproductor de cada oyente queda fuera de este cálculo.

## Activación en AzuraCast

Haz primero la prueba en una estación de ensayo. Guarda una copia de la configuración de Liquidsoap y de la base de datos. Desactiva los avisos en el panel antes de actualizar la versión anterior. **Reiniciar la estación puede cortar la señal**. Reserva una ventana de mantenimiento para ese paso.

1. Despliega backend y panel juntos. Aplica las migraciones del despliegue con `pnpm --filter @radio/backend prisma:migrate:deploy`. La migración de frases solo actualiza tres textos originales. Comprueba la zona horaria y la sincronización del reloj del servidor y del contenedor.
2. Comparte una carpeta privada fuera de la biblioteca del AutoDJ. El backend usa `LOCUTOR_BRIDGE_DIR` y el script usa `locutor_dir`. Ambos apuntan por defecto a `/var/azuracast/stations/1/locutor`. Si las rutas del host y del contenedor difieren, ajusta cada una para que se vea el mismo volumen. No expongas la carpeta por HTTP.
3. Verifica que el usuario del backend y el proceso de Liquidsoap puedan leer, crear y renombrar archivos en esa carpeta, incluidos los MP3 del backend. Para la ruta predeterminada, [el instalador](../install-service-permissions.sh) asigna permisos al usuario del servicio y al propietario de la carpeta de medios. Verifica el UID en el contenedor. El instalador también reinicia servicios. Si cambias de ruta adapta los permisos y `ReadWritePaths` en [la unidad](../radio-backend.service).
4. En la edición de Liquidsoap de la estación, pega el contenido de [locutor.liq](locutor.liq) en `custom_pre_fade`, después de las fuentes y peticiones, antes de `azuracast.apply_amplify`, `azuracast.apply_crossfade` y la entrada de directos. Conserva las llamadas existentes. El script se probó con Liquidsoap 2.4.3 y las funciones de AzuraCast. Comprueba que coincidan antes de aplicar. Valida la configuración y reinicia la estación en la ventana acordada.
5. Durante una canción del AutoDJ comprueba que `state.json` se actualice cada segundo y que `playlist` identifique una lista musical. El backend descarta mediciones con más de 3,5 segundos de diferencia. Comprueba la conexión en el panel del locutor. Si falta el enlace los avisos quedan suspendidos.
6. En las plantillas automáticas usa `{{time_sentence}}` para la frase completa o `{{time_text}}` para la hora en palabras. Puedes agregar `{{greeting}}`. Prueba la voz desde el panel fuera del aire. La síntesis real consume créditos. Si la voz requiere pago, el sistema prueba Sarah con la misma clave. En modo automático Kokoro sirve de respaldo.
7. Activa los avisos y revisa la actividad reciente en el plan de hoy. `offer.json` identifica la pista y el plazo del MP3. `played.json` confirma el identificador cuando empieza a salir del mezclador. Contrasta el resultado con `GET /admin-api/locutor/announcement/run-log`. Un archivo preparado por sí solo no cuenta como emitido.

Para suspender los avisos, desactívalos en el panel. Si necesitas retirar el script, restaura la configuración guardada durante el siguiente mantenimiento. Evita volver a la versión que entra como DJ. La ruta de emisión inmediata devuelve HTTP 410.

## Prueba aislada

Con Docker, FFmpeg, Node 22.6 o superior y la imagen local `ghcr.io/azuracast/azuracast:stable`, ejecuta desde la raíz del repositorio

```sh
node --experimental-strip-types scripts/liquidsoap/test.mts
```

La prueba ejecuta Liquidsoap en un contenedor aislado sin red. Mide en el audio de salida una pista de diez segundos seguida por un aviso de dos. Comprueba que se descarte un aviso vencido y otro de una pista distinta, y que después vuelva a sonar un aviso válido. No conecta con la emisora ni gasta créditos de voz.
