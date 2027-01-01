# Live audio

Four different things carry audio in this system, and they are easy to mix up:
the AutoDJ stream, a human streamer on Icecast, the browser relay from the panel,
and the hourly announcement selected at a Liquidsoap track boundary.

```mermaid
flowchart LR
  subgraph azuracast["AzuraCast"]
    ls["Liquidsoap AutoDJ"]
    ice["Icecast :8000<br/>/listen/..."]
    clock["Track-sensitive clock queue"]
    ls --> ice
    clock --> ls
  end

  files[Media library] --> ls
  dj["Human DJ (AzuraCast streamer)"] --> ice
  browser["Panel browser mic"] -->|ws /live-relay| relay["liveRelay"]
  relay -->|ffmpeg as source| ice
  ann["playback.job.ts"] -->|expiring file| clock
  ice --> listeners[("Listeners")]
```

## The stream listeners play

`/listen/la_voz_de_la_verdad/` is proxied straight to AzuraCast on port 8080
(nginx snippet `proxy-stream.conf`, `limit_conn stream_conn 60`). The backend is
not in the audio path, which is why a backend restart does not interrupt
playback.

`/api/live/` is proxied to AzuraCast's own live websocket, separately from
`/live-status`, which is the backend's own SSE with the Facebook live URL.

## Live status: one boolean, persisted

`modules/live/sse.service.ts` holds the current live URL in memory, persists it
to `/var/www/radio/live-state.json`, notifies connected clients on change, and
pings every 30 s. `GET /live-status/` returns `{ active, url }`;
`GET /live-status/stream` is the SSE.

The persistence matters: the backend restarting must not make a live broadcast
disappear from every client for the length of the restart.

## A human DJ streaming from the panel

`modules/liveRelay/` is a WebSocket server attached to the main HTTP server at
`/live-relay` (`server.ts` forwards the upgrade). The browser sends Opus chunks
from the microphone; the backend runs ffmpeg as an Icecast source client using
the DJ's own AzuraCast streamer credentials, which are fetched server-side and
never sent to the browser.

Guards:

- The first message must authenticate the JWT within 10 seconds, and the user
  must have `live` or `streaming`.
- Chunks are capped at 256 KB each.
- `LIVE_MAX_SESSION_MINUTES` (240) caps a session; `LIVE_RECONNECT_GRACE_SECONDS`
  (20) allows a reconnect before the session is dropped.
- `POST /admin-api/djs/relay/stop` and `POST /admin-api/live/clear` exist so an
  operator can end a stuck session without restarting anything.

`LIVE_ICECAST_HOST` empty means "hostname of the AzuraCast public URL", and
`LIVE_ICECAST_MOUNT` empty means `/<stationId>`. Both defaults are intentional:
a fresh deployment works without knowing the Icecast topology.

## Avisos entre canciones

El plan reserva una ventana de cinco minutos. El backend comprueba cada cinco
segundos si puede reclamar un aviso pendiente. Liquidsoap comunica cada segundo
el identificador de la reproducción, la playlist y el tiempo restante. Los dos
procesos comparten un directorio privado fuera de la biblioteca del AutoDJ.

Cuando faltan hasta 65 segundos, el backend estima el instante de salida con el
búfer de transición. Comprueba la playlist en AzuraCast, prepara la hora de ese
instante y vuelve a verificar la pista. El banco identifica el texto, minuto,
plantilla, motor y ajustes de voz. La mezcla se rehace con una base de
`packages/assets/audios`. Si falta la música de fondo se usa la voz sola.

El MP3 se publica con un identificador único y un intervalo de validez en segundos
Unix. El límite descuenta la duración completa, el búfer y tres segundos de
margen. El selector de Liquidsoap decide al final de la pista y exige la misma
reproducción, el mismo archivo, una hora válida y ausencia de directo. Ante
cualquier duda la música sigue. La confirmación de inicio se escribe después
de la mezcla. El reloj de referencia es el de la estación. Un receptor puede
añadir su propio retardo.

Consulta la [instalación y prueba](../../scripts/liquidsoap/README.md).

## The voice engine

`synthesize()` is the only entry point, and it walks a fixed provider list:
ElevenLabs first, then Kokoro. A provider that reports itself unavailable is
skipped without spending a request, so a station with no key configured behaves
exactly as before.

The key pool (`tts/apiKeyPool.service.ts`) tracks the following failures.

| Failure | Parking |
| --- | --- |
| `invalid_api_key` (401) | Process lifetime |
| `quota_exceeded` | Until the reset date reported by the subscription endpoint |
| `payment_required` (402) | Try Talia with the same key. Remember the restricted voice for six hours. If Talia also needs payment, park this key for six hours. |
| Other transient failures (429 concurrency, 5xx, timeout) | Two minutes |

Collapsing those into "key unusable" is the bug to avoid: a transient 429 would
retire a key that still has credits. Reservation is round-robin with an in-flight
counter, so two concurrent generations do not both spend the last key.

The template voice stays provider-neutral (`ef_dora`). ElevenLabs tries the mapped
voice, the station default and Talia when a voice is missing. The audio row records
the provider and voice as `elevenlabs:<id>` or `kokoro:<voice>`.

Measured on 8 October 2026: the free ElevenLabs plan allows 10 000 characters per
month and a 100-character announcement is 6.7 s of audio, roughly 100
announcements per account per month. That is the number that sizes the pool.

## Debugging on-air problems, in order

1. `GET /admin-api/locutor/status` — which engine would answer, key states,
   balance.
2. `GET /admin-api/locutor/announcement/live-state` — would it announce now, and
   why not.
3. Check that `state.json` updates once per second and has a numeric playlist ID.
4. Compare `played.json` with `GET /admin-api/locutor/announcement/run-log`.
5. Keep the live input reserved for DJs. Never force an announcement into it.
