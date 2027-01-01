# Locutor entre canciones

El backend prepara cada aviso para el minuto previsto de salida en la zona horaria de la estación. Liquidsoap decide al terminar la pista. El planificador espera una transición válida durante hasta cinco minutos. Si cambia la pista, llega un directo, se pierde el estado del motor o ya no cabe el aviso completo en ese minuto o antes del próximo programa, la estación sigue su programación. El retardo adicional del reproductor de cada oyente queda fuera de este cálculo.

## Migración o instalación en el mismo servidor que AzuraCast

Restaura o crea primero la estación en AzuraCast y comprueba que Docker, la emisora y el backend estén activos. Conserva los ajustes y las claves de voz en su respaldo o gestor de secretos. En una instalación nueva añade `--locutor-station la_voz_de_la_verdad` a [setup.sh](../setup.sh). Una vez publicado el backend, también puedes ejecutar el instalador por separado.

```sh
sudo bash scripts/liquidsoap/install.sh --station la_voz_de_la_verdad
```

El instalador localiza el volumen y el directorio real de la estación. Crea la carpeta privada del locutor, configura las ACL y la monta solo dentro del servicio del backend. Valida la configuración completa con el Liquidsoap instalado y guarda [el bloque](locutor.liq) en la sección Pre-Fade de AzuraCast. Admite Liquidsoap 2.4 y 2.5. Si AzuraCast tiene otro nombre de contenedor, usa `--container`.

La activación busca el final de una pista de rotación normal durante un máximo de cinco minutos. Consulta la agenda, la pista siguiente y el puerto de DJ justo antes de recargar solamente Liquidsoap. Icecast sigue activo durante la recarga y la fuente de audio puede reconectarse. El instalador comprueba desde el servicio del backend que `state.json` se lee y se actualiza. Si no encuentra una transición segura, informa que la configuración está preparada con código de salida `3`. Puedes reintentar el mismo comando o ampliar la espera con `--wait-seconds`.

- Usa `--dry-run` para detectar el volumen y validar la configuración sin instalarla. Usa `--prepare-only` para instalar el enlace y guardar la configuración sin recargar la emisora.
- Los respaldos privados se guardan en `/var/lib/radio/locutor-install`. Si la recarga deja Liquidsoap detenido, el instalador intenta restaurar el archivo y la sección anterior. Para revertir una activación posterior, restaura el valor `before` de `plan.json` en la sección Pre-Fade y recarga en una ventana segura.
- El backend necesita FFmpeg y FFprobe. Si AzuraCast está en otro servidor, monta un volumen privado común y ajusta `LOCUTOR_BRIDGE_DIR`, `locutor_dir` y los permisos de la unidad. El instalador automático está pensado para Docker local.

## Voces y comprobación al aire

En las plantillas automáticas usa `{{time_sentence}}` o `{{time_text}}` para la hora y los minutos. En modo automático los avisos priorizan ElevenLabs. Si falta una voz en el mapa o en la configuración, el motor puede usar Talia, [el reemplazo de Sarah publicado por ElevenLabs](https://elevenlabs.io/docs/es/help-center/product/voices/my-voices/what-are-default-voices), si la cuenta tiene acceso por API. Kokoro sirve de respaldo. Puedes probar la voz en el panel fuera del aire.

Activa los avisos en el panel de Radio y espera un turno normal. `offer.json` identifica la pista y la ventana del MP3. `played.json` confirma el comienzo del aviso en Liquidsoap. Contrasta el resultado con la actividad del plan. Puedes suspender los avisos desde el panel.

## Prueba aislada

Con Docker, FFmpeg y Node 22.6 o superior, ejecuta desde la raíz del repositorio. La prueba usa `ghcr.io/azuracast/azuracast:stable` por defecto. Configura `LOCUTOR_TEST_IMAGE` para probar con la imagen instalada en la estación.

```sh
node --experimental-strip-types --test scripts/liquidsoap/check-air.test.mts
node --experimental-strip-types scripts/liquidsoap/test.mts
```

La prueba ejecuta Liquidsoap en un contenedor aislado sin red. Mide en el audio de salida una pista de diez segundos seguida por un aviso de dos. Comprueba que se descarten un aviso vencido, uno de una pista distinta y uno ofrecido durante un directo. Después verifica que vuelva a sonar un aviso válido. La prueba usa tonos y funciona sin credenciales de la emisora ni de ElevenLabs.
