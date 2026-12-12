# Rendimiento móvil de La Voz de la Verdad

Investigación del 12 de diciembre de 2026 sobre `0536f26`. Expo 57.0.19, React Native 0.86.3, React 19.2.3, Hermes y nueva arquitectura en Android. El paquete de la app es `com.lavozverdad.radio`.

**Primera decisión.** Medir por separado cuánto tarda en habilitarse «Reproducir», cuánto tarda el audio en pasar a reproducción y qué ocurre con los cuadros al desplazarse mientras suena la radio. Una espera de red puede retrasar el botón aunque la interfaz dibuje todos los cuadros a tiempo.

## Qué comprobamos

### El primer audio depende de dos consultas consecutivas

En [RootLayout](../../../apps/mobile/app/_layout.tsx) arrancan en paralelo las fuentes, TrackPlayer y la [consulta de mantenimiento](../../../packages/api/src/useServiceAvailability.ts). Con conexión, el layout espera a que esta última salga de `pending` (tiempo de espera configurado de 4 s). Después se monta [StationPlayerProvider](../../../apps/mobile/hooks/useStationPlayer.tsx) y, si el servicio lo permite, [useAzuraCast](../../../packages/api/src/useAzuraCast.ts) pide los datos de la emisora (10 s de espera configurada). [El reproductor](../../../apps/mobile/app/%28tabs%29/index.tsx) habilita el botón cuando existe `streamUrl`. El registro del dispositivo discurre en paralelo. Estos límites no predicen la duración habitual.

Medí tres pares de lecturas públicas consecutivas en `lavozverdad.com`, desde Windows con Node 22.22.3 y Axios en un único proceso. Usé `fetchMaintenanceStatus`, seguido de la petición a `/api/nowplaying` y las dos normalizaciones de URL de [api.ts](../../../packages/api/src/api.ts). Medí con `performance.now()` y dejé 1,2 s entre pares. Las tres comprobaciones devolvieron mantenimiento desactivado y datos con montajes de audio.

| Pasada | Mantenimiento | Datos de emisión | Total secuencial |
| --- | ---: | ---: | ---: |
| 1 | 712 ms | 269 ms | 981 ms |
| 2 | 215 ms | 266 ms | 481 ms |
| 3 | 206 ms | 217 ms | 423 ms |

La muestra incluye el transporte y el procesamiento en este equipo. Puede haber reutilización de conexiones. No mide Hermes, el arranque del teléfono ni el audio, y tres observaciones no permiten estimar un p95. Parte del primer tramo puede quedar oculta por las fuentes o TrackPlayer. Si domina en dispositivo, medir primero el tiempo de respuesta de mantenimiento. Conservar el bloqueo de mantenimiento y evitar conexiones duplicadas.

### Qué recibe una sesión de radio

En una lectura independiente de 95 s del SSE público llegaron 33 626 bytes tras decodificar el cuerpo, 12 mensajes con campo `data:` y 7 actualizaciones `pub.data.np` de 4 749 bytes cada una. Las siete compartían identificador de canción, indicador de directo y hora de inicio. La normalización de medios cambió el objeto en las siete. No se guardaron los contenidos.

- **CPU de JS.** Cada actualización pasa por `JSON.parse`, normalización de URL y comparación mediante serialización del nuevo valor y, si existe, del anterior. El proveedor ya estabiliza los datos visibles. Siete actualizaciones no implican siete renders. Buscar en el perfil si ese trabajo coincide con tareas largas antes de cambiar el contrato compartido con web.
- **Memoria.** En el código instalado, `XMLHttpRequest.js` de RN concatena la respuesta incremental y `react-native-sse` 1.2.1 avanza un índice dentro de `responseText`. Comprobar si el heap crece mientras la conexión permanece abierta y si se recupera al cerrar. El tamaño transmitido no equivale a memoria retenida. La muestra no demuestra una fuga.
- **Control.** La conexión puede continuar en segundo plano si se reproduce o carga audio. Repetir 30 minutos en reproducción y 30 con audio detenido y app en segundo plano. Registrar PSS del proceso cada 5 minutos con `adb shell dumpsys meminfo com.lavozverdad.radio`, reconexiones y cambios de portada. En otra sesión de desarrollo comparar instantáneas del heap antes y después de cerrar. Comprobar tanto el consumo nativo como el de JS.

### Qué miden los contadores existentes

[perf.ts](../../../apps/mobile/lib/perf.ts) toma `Date.now()` al evaluar el layout raíz, después de sus importaciones. El [panel](../../../apps/mobile/components/PerfOverlay.tsx) se activa en desarrollo con `EXPO_PUBLIC_SHOW_PERF_OVERLAY=1` y se actualiza cada segundo. Desactivarlo al perfilar. [telemetryClient.ts](../../../apps/mobile/lib/telemetryClient.ts) informa aperturas diarias y excepciones JS no capturadas. Los contadores de rendimiento quedan en memoria.

| Señal actual | Interpretación y límite |
| --- | --- |
| `app_start` → `splash_hidden` | Tiempo parcial hasta que se resuelve `hideAsync`. Puede aparecer una interfaz que aún carga la emisión. |
| `now_playing_first` | Primer efecto del proveedor con datos. Incluye la carga REST y puede preceder a la presentación del control. |
| `playerRenders` y `nowPlayingEvents` | Ejecuciones del efecto de la pantalla y cambios observados de `stationData`. No cuentan cuadros ni todos los mensajes SSE. |
| `device_registered` | Finalizó el intento. [registerDevice](../../../apps/mobile/lib/device.ts) puede resolver tras un error capturado o una respuesta HTTP fallida. |

## Cómo localizar la demora

| Pregunta | Medición y criterio |
| --- | --- |
| ¿Cuándo se puede escuchar? | Separar arranque frío, reanudación y primera instalación. Registrar primer cuadro nativo (TTID), primer control habilitado y visible, toque y primer `State.Playing` de [useAudioPlayer](../../../apps/mobile/hooks/useAudioPlayer.ts). La promesa de `play()` tampoco garantiza audio audible. Separar cancelaciones, fallos, cambios de calidad y reconexiones de los éxitos. |
| ¿Qué bloquea JS? | Con Metro y una compilación de desarrollo con Hermes, abrir DevTools con `j`. Grabar una acción en Performance y revisar ejecución JS, red y trabajo de React. En Profiler, revisar commits, componentes y motivos disponibles. Repetir sin resaltado de renders. El muestreo de pilas de Hermes y el tiempo de render de React responden preguntas distintas. [DevTools de RN 0.86](https://reactnative.dev/docs/0.86/react-native-devtools). |
| ¿Qué bloquea el dibujo? | En Android 12 o posterior comparar el cuadro esperado y el real en FrameTimeline. Revisar el hilo principal, `RenderThread`, `mqt_js` si aparece, esperas de CPU y SurfaceFlinger. Una hebra lista pero sin CPU indica contención. Si el plazo se pierde en composición, revisar GPU y capas. A 60, 90 y 120 Hz el intervalo nominal es 16,7, 11,1 y 8,3 ms. [Perfilado de RN](https://reactnative.dev/docs/0.86/profiling) y [FrameTimeline](https://perfetto.dev/docs/data-sources/frametimeline). |
| ¿Cómo confirmarlo en iOS? | En un iPhone físico con configuración Release y Xcode en macOS, repetir el recorrido con Time Profiler y Animation Hitches. Inspeccionar las pilas del hilo principal y de JS durante el mismo intervalo. Para congelamientos usar Hangs. [Guía de Instruments](https://developer.apple.com/documentation/xcode/improving-app-responsiveness). |

**Instrumentación actual.** Las medidas `radio.*` usan [`performance.now()` y `measure`](https://reactnative.dev/docs/0.86/global-performance). El control listo y el capítulo se registran después del commit de React. El inicio de audio termina con el evento `Playing` y distingue primer intento, cambio de calidad, alarma, control remoto y reconexión. Un resultado después de dos minutos se etiqueta `expired`. Si React Native proporciona un origen nativo válido, se registra también `native_to_player_ready`. La distribución de tareas largas se captura con [PerformanceObserver](https://reactnative.dev/docs/0.86/global-PerformanceObserver) en sesiones muestreadas. Para asociar el contenido útil al [TTFD del sistema](https://developer.android.com/topic/performance/issues/launch-time), queda por conectar y comprobar `reportFullyDrawn()` para radio, modo sin conexión y mantenimiento.

Activar `EXPO_PUBLIC_LOG_PERFORMANCE=1` al empaquetar una compilación local para leer resultados con `adb logcat -s ReactNativeJS | Select-String 'RadioPerf'`. Usar el valor predeterminado desactivado al comparar FPS y CPU. El arranque ya puede cargar los datos de emisión tras resolver mantenimiento mientras terminan fuentes y TrackPlayer. El hook compartido conserva la última huella del mensaje para evitar serializar también los datos anteriores en cada actualización.

Para iniciar o cambiar la emisión, el reproductor detiene la pista y sustituye la cola en una sola operación de TrackPlayer. Así elimina la espera fija de 300 ms que `reset()` introduce en Android antes de vaciar la cola. Se mantienen las comprobaciones de cancelación después de cada llamada nativa y el reinicio completo al suspender por mantenimiento.

### Experimentos por superficie

1. **En vivo.** Comparar 20 s en pausa, reproduciendo con portada y reproduciendo sin portada, conservando la misma pista y calidad. [DialVivo](../../../apps/mobile/components/player/DialVivo.tsx) ya detiene el giro y el reloj cuando queda tapado o pierde el foco. [AudioVisualizer](../../../apps/mobile/components/player/AudioVisualizer.tsx) calcula una ruta SVG en un worklet durante la animación sin imagen. Si solo empeora este caso, aislar la ruta SVG antes de simplificar todo el dial.
2. **Solicitar.** Comparar la misma navegación y desplazamiento con audio y sin él. [La lista](../../../apps/mobile/app/%28tabs%29/request.tsx) usa FlashList, filas memoizadas, páginas de 25 y caché de 30 minutos para la primera página. Al probar escritura, descontar los 350 ms deliberados antes de buscar. Separar los cuadros del desplazamiento de la espera por la página siguiente.
3. **Biblia.** Fijar capítulo largo, traducción y tamaño de letra. Medir primera apertura y reapertura por separado. [useBible](../../../apps/mobile/hooks/useBible.ts) consulta traducciones al abrir. En el primer montaje necesita la traducción antes de resolver el capítulo, incluso si hay datos locales. [BiblePanel](../../../apps/mobile/components/bible/BiblePanel.tsx) usa filas memoizadas y una lista virtualizada. Si el retraso acaba al llegar la traducción, revisar esa dependencia antes de cambiar la lista.

## Repetir las mediciones en Android

Usar un teléfono de prueba de gama media con Android 12 o posterior, un único dispositivo en ADB y un APK de distribución interna sin Metro. El perfil [EAS preview](../../../apps/mobile/eas.json) genera un APK para el canal staging. Verificar backend, actualización OTA efectiva, versión y que el paquete no sea depurable. El canal por sí solo no selecciona el backend. El mismo identificador se usa en producción, así que reservar un equipo de pruebas. Para ver más detalle en Android Studio, usar una [variante release profileable](https://developer.android.com/studio/profile).

Desde la raíz, en PowerShell, con [Maestro CLI](https://docs.maestro.dev/maestro-cli) y [Flashlight](https://github.com/bamlab/flashlight) instalados, comprobar primero cada flujo por separado. [launchApp](https://docs.maestro.dev/reference/commands-available/launchapp) reinicia el proceso y por defecto concede permisos. No borra la caché. Preparar una sesión sin avisos superpuestos, sin emisión de video y con un catálogo disponible. El flujo de audio reproduce la radio, desplaza la lista y pausa al volver. No pide canciones. Si falla a mitad de recorrido, comprobar si sigue sonando.

```powershell
adb devices -l
adb shell dumpsys package com.lavozverdad.radio | Select-String 'versionName|versionCode|DEBUGGABLE'
maestro test docs/runbooks/mobile-performance/audio-catalogo.yaml
maestro test docs/runbooks/mobile-performance/biblia.yaml
```

Para comparar, ejecutar este bloque primero con la versión base y después con la candidata, cambiando `$version`. Repetir con `$flujo = 'biblia'`. Usar una carpeta nueva por serie para conservar los resultados.

```powershell
$flujo = 'audio-catalogo'
$version = 'base'
$carpeta = Join-Path $env:TEMP 'radio-mediciones'
New-Item -ItemType Directory -Path $carpeta -Force | Out-Null
flashlight test --bundleId com.lavozverdad.radio `
  --testCommand "maestro test docs/runbooks/mobile-performance/$flujo.yaml" `
  --iterationCount 10 --resultsTitle "$flujo-$version" `
  --resultsFilePath "$carpeta/$flujo-$version.json"
```

Con ambas series disponibles, ejecutar `flashlight report "$carpeta/$flujo-base.json" "$carpeta/$flujo-candidata.json"`. Revisar FPS, CPU por hilo disponible, memoria y fallos. [Flashlight incluye la ejecución de Maestro](https://docs.flashlight.dev/test/maestro/) en la ventana medida. Los resultados combinan inicio, esperas y gestos. Para atribuir cuadros perdidos a un gesto, aislarlo en la traza. [Opciones de la CLI](https://docs.flashlight.dev/test/api/) y [comparación de informes](https://docs.flashlight.dev/report/comparison/).

### Captura independiente de 20 segundos

Preparar la acción y ejecutarla manualmente durante el segundo comando. Tomar otra traza con la misma compilación en reposo. Usar nombres diferentes por captura. La [configuración](radio.pbtxt) incluye planificación de CPU, categorías de UI, procesos y FrameTimeline. Los buffers circulares pueden perder el principio si se saturan. Verificar el intervalo y las advertencias de pérdida de datos.

```powershell
$nombre = 'base-dial-sin-portada'
adb push docs/runbooks/mobile-performance/radio.pbtxt /data/misc/perfetto-configs/radio.pbtxt
adb shell perfetto --txt -c /data/misc/perfetto-configs/radio.pbtxt -o "/data/misc/perfetto-traces/$nombre.perfetto-trace"
adb pull "/data/misc/perfetto-traces/$nombre.perfetto-trace" "$env:TEMP/$nombre.perfetto-trace"
```

Abrir la captura en [Perfetto](https://ui.perfetto.dev/), buscar el proceso de la app y seleccionar el intervalo del gesto. Comparar cuadros tardíos sobre cuadros presentados y causa de retraso. [Configuración de trazas en Android](https://perfetto.dev/docs/concepts/config). Si faltan datos de la app, revisar permisos de perfilado y la disponibilidad de la fuente en el dispositivo. La traza del sistema no ofrece por sí sola pilas JS con nombres de funciones.

**Criterio de comparación.** Fijar dispositivo, frecuencia, temperatura, red, contenido, caché, volumen y calidad. Registrar también SHA, versión OTA, compilación, sistema y versiones de las herramientas. Calentar una vez fuera de la muestra y alternar series A/B y B/A. Para diez repeticiones publicar mediana, rango y fallos con su denominador. Reservar p95 de latencias para muestras mayores. En animaciones comparar la proporción de cuadros tardíos del mismo gesto. Repetir dos series de la misma versión para estimar variación. Aceptar una mejora si se repite por encima de esa variación sin empeorar errores, audio ni memoria. Para automatizar arranque y exceso sobre el plazo de cada cuadro en Android, evaluar [Macrobenchmark](https://developer.android.com/codelabs/android-macrobenchmark-inspect).

## Herramientas y decisión para este proyecto

| Herramienta | Decisión |
| --- | --- |
| [React Native DevTools](https://reactnative.dev/docs/0.86/react-native-devtools) | Primera opción para localizar funciones y commits en desarrollo. Validar en release con herramientas nativas. El panel Performance de 0.86 es anterior a la [pista Frames de 0.89](https://reactnative.dev/blog/2026/12/09/react-native-0.89). |
| [why-did-you-render](https://github.com/welldone-software/why-did-you-render) | Archivado el 27 de noviembre de 2026. Modifica React y advierte sobre React Compiler. Usar el resaltado de actualizaciones y Profiler. |
| [React Native Performance de Shopify](https://github.com/Shopify/react-native-performance) | Archivado el 26 de noviembre de 2025. Sus paquetes de medición están deprecados. Usar las API de tiempos de RN. FlashList es independiente. |
| [react-native-release-profiler](https://github.com/margelo/react-native-release-profiler) | Solo si el problema es exclusivo de release y se sospecha de JS. Requiere integración nativa, recompilación y CLI adicional en Expo. Validar compatibilidad con esta versión de Hermes, mapas de código y coste de muestreo en un build interno. Compatibilidad sin verificar aquí. |
| [Flashlight](https://github.com/bamlab/flashlight) y [Maestro](https://docs.maestro.dev/maestro-cli) | Primera opción para repetir recorridos en Android sin añadir un SDK a la app. Mantener resultados por escenario y dispositivo. |
| [Reassure](https://github.com/callstack/reassure) | Compara duración y número de renders con análisis estadístico. Su ruta documentada requiere Jest y Testing Library. El proyecto usa Vitest en Node. Adoptarlo si se justifica montar pruebas de componentes, sin usarlo como sustituto del perfilado nativo. |
| [Skills de Callstack](https://github.com/callstackincubator/agent-skills) | La skill local `vercel-react-native-skills` ayuda a revisar listas, suscripciones y animación. `react-native-best-practices` de Callstack complementa la revisión de TTI, memoria y bundle. Pedir al agente una hipótesis, una traza y una comparación antes de modificar código. |

### Producción

1. Empezar por [Android vitals](https://developer.android.com/games/optimize/vitals/anr) para ANR por versión y modelo. Si hace falta relacionar navegación con fallos, probar **un solo SDK** en staging y comparar su impacto activado y desactivado.
2. Priorizar [Sentry para React Native](https://docs.sentry.io/platforms/react-native/tracing/instrumentation/automatic-instrumentation/) para bloqueos de JS, cuadros lentos y congelados, arranque y peticiones compatibles. Configurar [navegación](https://docs.sentry.io/platforms/react-native/tracing/instrumentation/react-navigation/), [mapas de Expo y EAS Update](https://docs.expo.dev/guides/using-sentry/) y marcas propias de audio. Verificar si captura el tráfico nativo de TrackPlayer. Una coincidencia temporal con HTTP no demuestra causalidad. Evitar duplicar errores con el manejador global actual.
3. [Firebase Performance](https://firebase.google.com/docs/perf-mon/) es una alternativa para arranque y red. FCM no activa Performance. Requiere [integración propia en Expo](https://rnfirebase.io/perf/usage). Comprobar la atribución por ruta de Expo Router con trazas personalizadas, porque varias pantallas comparten la misma actividad.
4. [Embrace](https://embrace.io/docs/product/troubleshooting/anr-reporting/) permite investigar ANR por sesión y [UXCam](https://developer.uxcam.com/docs/crashes-and-anrs-react-native) permite revisar congelamientos y fallos nativos con contexto visual. Reservarlos para incidentes que sigan sin explicación. UXCam advierte que no captura automáticamente excepciones JS de React Native.

Mantener desactivadas grabaciones y capturas de pantalla. Excluir peticiones de oración, comentarios, búsquedas, textos de lectura, tokens, identificadores y cuerpos de HTTP. Usar nombres de ruta fijos, duraciones, estado de red y versión. Revisar la carga real que sale del equipo antes de habilitar telemetría y fijar muestreo y retención.

El piloto de [Sentry Application Metrics](https://docs.sentry.io/platforms/react-native/metrics/) registra únicamente distribuciones `radio.mobile.*`. En un build release, configurar `EXPO_PUBLIC_PERFORMANCE_SENTRY_DSN` y `EXPO_PUBLIC_PERFORMANCE_ENV=staging` para activarlo. Muestrea el 5 % de los procesos y emite hasta 20 observaciones por tipo. Las etiquetas son plataforma, versión de app, actualización instalada y, si corresponde, tipo de intento y resultado. La sesión de Sentry, la recogida de errores, la instrumentación automática y las integraciones nativas están deshabilitadas en este piloto. El flujo de reporte de errores existente y Android vitals siguen cubriendo sus áreas habituales. Para producción, configurar el DSN y el ambiente de producción después de verificar la recepción y el coste en staging.

## Resultado de la ejecución local

Se compilaron APK release x86_64 y se usó el emulador Medium Phone con Android 16, 411 dp y 60 Hz. La referencia conservaba la lógica original de arranque y audio, con parte de la instrumentación ya incorporada. Cinco arranques fríos de proceso devolvieron `TotalTime` de 2 066, 1 983, 2 424, 1 868 y 1 806 ms. La mediana fue de **1 983 ms**. Un arranque trazado por separado agotó la espera de ADB y quedó fuera de esa serie.

El catálogo con audio completó una iteración de Flashlight por versión. El recorrido de Biblia pasó en ambas. Flashlight agrega cambios de pantalla, carga de red y esperas de Maestro. La referencia compartió el equipo con tareas de compilación y la candidata tenía habilitado el registro local de tiempos. Estas dos iteraciones sirven como comprobación del procedimiento. Las diferencias de FPS y CPU necesitan repetición en condiciones equivalentes.

| Compilación | Muestras | FPS medios | RAM media según Flashlight | CPU de UI | CPU de RenderThread | CPU de JS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Referencia | 231 | 41,3 | 339,9 MB | 17,6 % | 56,3 % | 1,9 % |
| Candidata | 207 | 39,8 | 326,2 MB | 35,1 % | 57,4 % | 2,7 % |

La comparación de audio usó dos APK instrumentados con el mismo emulador, la misma calidad de audio y la misma emisión. Se alternaron cuatro series A/B/A/B con dos toques de reproducción válidos por serie. La medida empieza al procesar el toque y termina al recibir `State.Playing`.

| Cola de reproducción | Observaciones | Mediana |
| --- | --- | ---: |
| Reinicio con `reset()` | 1 696, 1 594, 1 685 y 1 596 ms | 1 641 ms |
| Reemplazo con `setQueue()` | 1 338, 1 449, 1 549 y 1 395 ms | 1 422 ms |

La mediana de la muestra bajó unos **219 ms (13 %)**. El tamaño del APK x86_64 pasó de 58,63 a 61,98 MiB entre la referencia y la candidata, que incluye el SDK de Sentry. Validar ambos costes en un móvil físico antes del despliegue.

En la candidata, la radio siguió en reproducción durante cinco lecturas de PSS en 90 s. Las observaciones fueron 230,7, 199,0, 199,1, 178,4 y 180,5 MiB. La sesión corta sirve para verificar el procedimiento de memoria. Una fuga que aparezca tras escuchar durante más tiempo requiere la prueba prolongada y una comparación del heap.

La captura aislada de 20 s durante reproducción registró 473 cuadros de la superficie identificada por el PID de la app. Hubo 472 presentaciones tardías y un cuadro descartado, con varias causas superpuestas de SurfaceFlinger, plazos de app y cola de buffers. Esta captura del emulador solo entregó FrameTimeline. El proveedor de planificación de CPU y el de procesos no estaban disponibles durante la grabación. La condición debe repetirse en hardware antes de atribuir las demoras al visualizador.

Durante la primera pasada, Android actualizó WebView y cerró la app. El reinicio automático de TrackPlayer falló al intentar iniciar el servicio de audio desde segundo plano. Se cambió a `START_NOT_STICKY`. Al morir el proceso se pierde la cola, y el próximo arranque de la app puede volver a iniciar el servicio en primer plano. El segundo recorrido de catálogo de referencia completó reproducción y pausa.

La suite del monorepo pasó con un trabajador de Vitest por proyecto, con 200 pruebas móviles, 162 web, 260 de backend y seis de Load Room. Pasaron TypeScript para móvil y API, ESLint para los archivos TypeScript editados y la revisión estricta de diseño. Los APK y las mediciones de emulador permiten una comprobación local. Queda pendiente el perfil comparativo en un teléfono físico, las trazas de iOS y la validación de envío de Sentry con el proyecto de staging.
