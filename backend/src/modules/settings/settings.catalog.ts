import { boolEnvOr, envOr, floatEnvOr, intEnvOr, keyValueEnvOr } from "../../config/env";
import { STATION_TRANSLATION, isSelectableBibleTranslation } from "../bible/bibleTranslations";
import { formatVoiceMap, parseVoiceMap } from "../locutor/tts/voiceMap";
import type { SettingDefinition, SettingSectionId, SettingValue } from "./settings.types";

/**
 * The catalog is the only place a setting is declared: its key, type, range,
 * operator copy and defaults live here and `station_settings` stays a plain
 * key/value table. Adding a setting is therefore a code change in this file,
 * not a Prisma migration.
 *
 * `parse` is deliberately permissive and `format` is the inverse of `parse`.
 * Range rejection belongs to `settings.validation.ts`, which owns the operator
 * message; a tolerant reader and a strict writer are two different jobs.
 */
export const SETTINGS_CATALOG = {
  "maintenance.enabled": {
    key: "maintenance.enabled",
    section: "maintenance",
    label: "Modo mantenimiento",
    description:
      "Con esto activo, la web y la app muestran solo la pantalla de mantenimiento. El panel sigue funcionando para que puedas apagarlo.",
    type: "boolean",
    defaultValue: false,
    envFallback: () => boolEnvOr("MAINTENANCE_MODE", false),
    parse: parseBoolean,
    format: String,
  },
  "maintenance.title": {
    key: "maintenance.title",
    section: "maintenance",
    label: "Título de la pantalla",
    description:
      "Encabezado grande de la pantalla de mantenimiento. Debe poder leerse en una sola línea de pensamiento: qué está pasando.",
    type: "text",
    defaultValue: "Estamos afinando la señal",
    parse: parseRequiredText,
    format: String,
  },
  "maintenance.message": {
    key: "maintenance.message",
    section: "maintenance",
    label: "Mensaje principal",
    description:
      "Texto que explica el mantenimiento. Dos o tres frases alcanzan; el oyente necesita saber que la emisora vuelve.",
    type: "text",
    defaultValue:
      "Estamos realizando mejoras para brindarte una mejor experiencia de escucha. Volveremos pronto con la señal al aire. ¡Gracias por tu paciencia!",
    parse: parseRequiredText,
    format: String,
  },
  "maintenance.footerNote": {
    key: "maintenance.footerNote",
    section: "maintenance",
    label: "Nota al pie",
    description:
      "Línea pequeña bajo el mensaje, por ejemplo dónde seguir las novedades. Déjala vacía para no mostrarla.",
    type: "text",
    defaultValue: "Si el problema persiste, contáctanos en redes sociales.",
    parse: parseText,
    format: String,
  },
  "mobile.androidReleased": {
    key: "mobile.androidReleased",
    section: "mobileUpdates",
    label: "Android publicado para todos",
    description: "Solo para instalaciones anteriores que recibieron el aviso por Expo. Usa el versionCode de Google Play tras completar el lanzamiento al 100 %. Usa 0 para desactivar este aviso.",
    type: "number",
    defaultValue: 0,
    min: 0,
    max: 2100000000,
    parse: parseAndroidCode,
    format: String,
  },
  "mobile.androidPrayer": {
    key: "mobile.androidPrayer",
    section: "mobileUpdates",
    label: "Peticiones de oración en Android",
    description: "versionCode mínimo para enviar peticiones. Usa 0 para admitir todas las versiones.",
    type: "number",
    defaultValue: 0,
    min: 0,
    max: 2100000000,
    parse: parseAndroidCode,
    format: String,
  },
  "mobile.androidFeedback": {
    key: "mobile.androidFeedback",
    section: "mobileUpdates",
    label: "Opiniones en Android",
    description: "versionCode mínimo para enviar opiniones. Usa 0 para admitir todas las versiones.",
    type: "number",
    defaultValue: 0,
    min: 0,
    max: 2100000000,
    parse: parseAndroidCode,
    format: String,
  },
  "mobile.iosPrayer": {
    key: "mobile.iosPrayer",
    section: "mobileUpdates",
    label: "Peticiones de oración en iOS",
    description: "Versión mínima de App Store para enviar peticiones, por ejemplo 1.2.0. Deja el campo vacío para admitir todas.",
    type: "text",
    defaultValue: "",
    parse: parseIosVersion,
    format: String,
  },
  "mobile.iosFeedback": {
    key: "mobile.iosFeedback",
    section: "mobileUpdates",
    label: "Opiniones en iOS",
    description: "Versión mínima de App Store para enviar opiniones, por ejemplo 1.2.0. Deja el campo vacío para admitir todas.",
    type: "text",
    defaultValue: "",
    parse: parseIosVersion,
    format: String,
  },
  "health.emailEnabled": {
    key: "health.emailEnabled",
    section: "health",
    label: "Enviar alertas de salud por correo",
    description: "Cuando está activo, el vigilante notifica a los destinatarios configurados.",
    type: "boolean",
    defaultValue: true,
    envFallback: () => boolEnvOr("HEALTH_EMAIL_ENABLED", true),
    parse: parseBoolean,
    format: String,
  },
  "health.diskMinFreePercent": {
    key: "health.diskMinFreePercent",
    section: "health",
    label: "Espacio libre mínimo en disco",
    description:
      "Porcentaje de espacio libre por debajo del cual el disco se marca como degradado. El estado crítico se calcula como la mitad de este valor, así que bajarlo también baja el crítico.",
    type: "number",
    defaultValue: 15,
    envFallback: () => intEnvOr("HEALTH_DISK_MIN_FREE_PERCENT", 15),
    unit: "%",
    min: 1,
    max: 99,
    parse: parseNumber,
    format: String,
  },
  "health.checkIntervalMinutes": {
    key: "health.checkIntervalMinutes",
    section: "health",
    label: "Cada cuánto revisa el vigilante",
    description:
      "Minutos entre una revisión de salud y la siguiente. El intervalo se lee al programar la tarea, así que el cambio solo surte efecto al reiniciar el servicio.",
    type: "number",
    defaultValue: 2,
    // The environment still speaks seconds and the domain is minutes, so a field
    // labelled "segundos" with a minimum of 30 would be a lie. Sub-minute
    // values cannot reach a minute-resolution cron anyway.
    envFallback: () =>
      Math.max(1, Math.ceil(intEnvOr("HEALTH_CHECK_INTERVAL_SECONDS", 120) / 60)),
    unit: "min",
    min: 1,
    max: 60,
    parse: parseNumber,
    format: String,
    requiresRestart: true,
  },
  "health.nowPlayingSilenceSeconds": {
    key: "health.nowPlayingSilenceSeconds",
    section: "health",
    label: "Silencio en la emisión",
    description:
      "Segundos que la emisión puede pasar sin avanzar una pista antes de marcar el AutoDJ como degradado. Solo aplica al AutoDJ: una persona en directo se considera sana.",
    type: "number",
    defaultValue: 900,
    envFallback: () => intEnvOr("HEALTH_NOW_PLAYING_SILENCE_SECONDS", 900),
    unit: "s",
    min: 60,
    max: 86400,
    parse: parseNumber,
    format: String,
  },
  "health.backupMaxAgeHours": {
    key: "health.backupMaxAgeHours",
    section: "health",
    label: "Antigüedad máxima de un respaldo",
    description:
      "Horas sin un respaldo nuevo antes de que la verificación de respaldos pase a estado crítico.",
    type: "number",
    defaultValue: 26,
    envFallback: () => intEnvOr("HEALTH_BACKUP_MAX_AGE_HOURS", 26),
    unit: "h",
    min: 1,
    max: 720,
    parse: parseNumber,
    format: String,
  },
  "health.snapshotMaxAgeHours": {
    key: "health.snapshotMaxAgeHours",
    section: "health",
    label: "Antigüedad máxima del muestreo de oyentes",
    description:
      "Horas sin una muestra nueva de oyentes antes de que el muestreo se marque como degradado. Si nunca se ha registrado ninguna muestra, el aviso aparece de inmediato.",
    type: "number",
    defaultValue: 2,
    envFallback: () => intEnvOr("HEALTH_SNAPSHOT_MAX_AGE_HOURS", 2),
    unit: "h",
    min: 1,
    max: 720,
    parse: parseNumber,
    format: String,
  },
  "announcements.perDay": {
    key: "announcements.perDay",
    section: "announcements",
    label: "Avisos por día",
    description:
      "Cuántos avisos de hora pueden sonar en un día. Cuenta solo los emitidos: un slot bloqueado por un programa o por una persona no gasta cupo.",
    type: "number",
    defaultValue: 12,
    envFallback: () => intEnvOr("ANNOUNCEMENTS_PER_DAY", 12),
    unit: "avisos",
    min: 1,
    max: 96,
    parse: parseNumber,
    format: String,
  },
  "announcements.activeFromHour": {
    key: "announcements.activeFromHour",
    section: "announcements",
    label: "Primera hora con avisos",
    description:
      "Hora de estación desde la que se siembran avisos. Fuera de esta franja no se sortea ninguno.",
    type: "number",
    defaultValue: 0,
    envFallback: () => intEnvOr("ANNOUNCEMENTS_ACTIVE_FROM_HOUR", 0),
    unit: "h",
    min: 0,
    max: 23,
    parse: parseNumber,
    format: String,
  },
  "announcements.activeToHour": {
    key: "announcements.activeToHour",
    section: "announcements",
    label: "Última hora con avisos",
    description:
      "Hora de estación en la que deja de sembrarse. 24 significa hasta medianoche.",
    type: "number",
    defaultValue: 24,
    envFallback: () => intEnvOr("ANNOUNCEMENTS_ACTIVE_TO_HOUR", 24),
    unit: "h",
    min: 1,
    max: 24,
    parse: parseNumber,
    format: String,
  },
  "announcements.programRetries": {
    key: "announcements.programRetries",
    section: "announcements",
    label: "Reintentos por programa en curso",
    description:
      "Cuántas veces se reevalúa un aviso bloqueado por un programa. La persona en vivo no reintenta: no es una condición pasajera.",
    type: "number",
    defaultValue: 3,
    envFallback: () => intEnvOr("ANNOUNCEMENTS_PROGRAM_RETRIES", 3),
    unit: "intentos",
    min: 0,
    max: 20,
    parse: parseNumber,
    format: String,
  },
  "announcements.stuckLiveMinutes": {
    key: "announcements.stuckLiveMinutes",
    section: "announcements",
    label: "Minutos antes de liberar el puerto en vivo",
    description:
      "El vigilante desconecta un live del propio locutor que lleve este tiempo sin un aviso en curso. Nunca toca a una persona.",
    type: "number",
    defaultValue: 5,
    envFallback: () => intEnvOr("ANNOUNCEMENTS_STUCK_LIVE_MINUTES", 5),
    unit: "min",
    min: 1,
    max: 120,
    parse: parseNumber,
    format: String,
  },
  "announcements.enabled": {
    key: "announcements.enabled",
    section: "announcements",
    label: "Avisos de hora activos",
    description: "Con esto apagado el planificador no siembra slots ni emite ningún aviso.",
    type: "boolean",
    defaultValue: true,
    envFallback: () => boolEnvOr("LOCUTOR_ANNOUNCEMENTS_ENABLED", true),
    parse: parseBoolean,
    format: String,
  },
  "announcements.maxPerHour": {
    key: "announcements.maxPerHour",
    section: "announcements",
    label: "Tope de avisos por hora",
    description:
      "Ningún hora de reloj pasa de este número, aunque el muestreo del día dejara cupo de sobra.",
    type: "number",
    defaultValue: 2,
    envFallback: () => intEnvOr("LOCUTOR_ANNOUNCEMENTS_PER_HOUR", 2),
    unit: "avisos",
    min: 1,
    max: 12,
    parse: parseNumber,
    format: String,
  },
  "announcements.minGapMinutes": {
    key: "announcements.minGapMinutes",
    section: "announcements",
    label: "Separación mínima entre avisos",
    description:
      "Minutos que deben pasar entre una emisión real y la siguiente, medidos contra el último aviso que sonó.",
    type: "number",
    defaultValue: 20,
    envFallback: () => intEnvOr("LOCUTOR_ANNOUNCEMENT_MIN_GAP_MINUTES", 20),
    unit: "min",
    min: 0,
    max: 180,
    parse: parseNumber,
    format: String,
  },
  "announcements.retryIntervalMinutes": {
    key: "announcements.retryIntervalMinutes",
    section: "announcements",
    label: "Espera entre reintentos",
    description:
      "Minutos antes de reevaluar un slot bloqueado por un programa en curso. Al terminar el programa, el aviso sale en la primera reevaluación.",
    type: "number",
    defaultValue: 5,
    envFallback: () => intEnvOr("ANNOUNCEMENTS_RETRY_INTERVAL_MINUTES", 5),
    unit: "min",
    min: 1,
    max: 60,
    parse: parseNumber,
    format: String,
  },
  "announcements.respectLiveStreamer": {
    key: "announcements.respectLiveStreamer",
    section: "announcements",
    label: "Respetar a la persona en vivo",
    description:
      "Con esto activo, una persona transmitiendo en vivo bloquea los avisos. Nunca se corta a un DJ al micrófono.",
    type: "boolean",
    defaultValue: true,
    envFallback: () => boolEnvOr("ANNOUNCEMENTS_RESPECT_LIVE_STREAMER", true),
    parse: parseBoolean,
    format: String,
  },
  "announcements.respectScheduledPrograms": {
    key: "announcements.respectScheduledPrograms",
    section: "announcements",
    label: "Respetar el programa en curso",
    description:
      "Con esto activo, un programa agendado bloquea los avisos mientras su playlist siga sonando, aunque haya terminado antes de la hora prevista.",
    type: "boolean",
    defaultValue: true,
    envFallback: () => boolEnvOr("ANNOUNCEMENTS_RESPECT_SCHEDULED_PROGRAMS", true),
    parse: parseBoolean,
    format: String,
  },
  "announcements.streamerUser": {
    key: "announcements.streamerUser",
    section: "announcements",
    label: "Usuario del locutor automático",
    description:
      "Cuenta de AzuraCast con la que se abre el puerto en vivo para un aviso. Es la misma cuenta que hay que reconocer para no confundirla con una persona.",
    type: "text",
    defaultValue: "",
    envFallback: () => envOr("LOCUTOR_STREAMER_USER", ""),
    parse: parseText,
    format: String,
  },
  "announcements.bedsDir": {
    key: "announcements.bedsDir",
    section: "announcements",
    label: "Carpeta de instrumentales",
    description: "Ruta con los fondos musicales que se mezclan bajo la voz, relativa al directorio del backend.",
    type: "text",
    defaultValue: "../packages/assets/audios",
    envFallback: () => envOr("LOCUTOR_BEDS_DIR", "../packages/assets/audios"),
    parse: parseText,
    format: String,
  },
  "announcements.bedVolume": {
    key: "announcements.bedVolume",
    section: "announcements",
    label: "Volumen del instrumental",
    description: "Ganancia aplicada al fondo bajo la voz. 0 lo silencia y 1 lo deja al mismo nivel que la locución.",
    type: "number",
    defaultValue: 0.15,
    envFallback: () => floatEnvOr("LOCUTOR_BED_VOLUME", 0.15),
    min: 0,
    max: 1,
    parse: parseNumber,
    format: String,
  },
  "announcements.trailingSilenceSeconds": {
    key: "announcements.trailingSilenceSeconds",
    section: "announcements",
    label: "Final instrumental",
    description:
      "El fondo se desvanece tras la voz en un máximo de un segundo. Sin instrumental, el aviso termina con la voz.",
    type: "number",
    defaultValue: 3,
    envFallback: () => intEnvOr("ANNOUNCEMENTS_TRAILING_SILENCE_SECONDS", 3),
    unit: "s",
    min: 0,
    max: 30,
    parse: parseNumber,
    format: String,
  },
  "station.timezone": {
    key: "station.timezone",
    section: "identity",
    label: "Zona horaria de la emisora",
    description:
      "Zona con la que se calculan el día de estación y todas las horas de los avisos. Cambiarla exige reiniciar el servicio: las tareas programadas congelan la zona al registrarse.",
    type: "text",
    defaultValue: "America/Bogota",
    envFallback: () => envOr("TIMEZONE", "America/Bogota"),
    parse: parseTimezone,
    format: String,
    requiresRestart: true,
  },
  "bible.defaultTranslation": {
    key: "bible.defaultTranslation",
    section: "bible",
    label: "Traducción de la Biblia",
    description:
      "Elige qué traducción se abre en el lector de la app y de la web.",
    type: "text",
    defaultValue: STATION_TRANSLATION.abbreviation,
    parse: parseTranslation,
    format: String,
  },
  "voice.provider": {
    key: "voice.provider",
    section: "voice",
    label: "Motor de voz",
    description:
      "auto intenta ElevenLabs y cae a Kokoro; elevenlabs no cae, para que un problema de configuración se vea; kokoro ahorra cuota a propósito.",
    type: "text",
    defaultValue: "auto",
    envFallback: () => envOr("TTS_PROVIDER", "auto"),
    parse: parseProvider,
    format: String,
  },
  "voice.elevenLabsModel": {
    key: "voice.elevenLabsModel",
    section: "voice",
    label: "Modelo de ElevenLabs",
    description: "Modelo de síntesis. Cambiarlo cambia el timbre y el consumo de caracteres.",
    type: "text",
    defaultValue: "eleven_multilingual_v2",
    envFallback: () => envOr("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2"),
    parse: parseText,
    format: String,
  },
  "voice.elevenLabsStability": {
    key: "voice.elevenLabsStability",
    section: "voice",
    label: "Estabilidad de la voz",
    description:
      "Cuánto se parece cada locución a la anterior. Bajo suena más expresivo y menos predecible.",
    type: "number",
    defaultValue: 0.5,
    envFallback: () => floatEnvOr("ELEVENLABS_STABILITY", 0.5),
    min: 0,
    max: 1,
    parse: parseNumber,
    format: String,
  },
  "voice.elevenLabsSimilarity": {
    key: "voice.elevenLabsSimilarity",
    section: "voice",
    label: "Similitud con la voz original",
    description: "Cuánto se fuerza el parecido con la muestra de la voz clonada.",
    type: "number",
    defaultValue: 0.75,
    envFallback: () => floatEnvOr("ELEVENLABS_SIMILARITY_BOOST", 0.75),
    min: 0,
    max: 1,
    parse: parseNumber,
    format: String,
  },
  "voice.elevenLabsOutputFormat": {
    key: "voice.elevenLabsOutputFormat",
    section: "voice",
    label: "Formato de salida",
    description: "Formato que se pide al proveedor. mp3_44100_128 es el que espera el harbor.",
    type: "text",
    defaultValue: "mp3_44100_128",
    envFallback: () => envOr("ELEVENLABS_OUTPUT_FORMAT", "mp3_44100_128"),
    parse: parseText,
    format: String,
  },
  "voice.defaultVoiceId": {
    key: "voice.defaultVoiceId",
    section: "voice",
    label: "Voz por defecto",
    description:
      "Id de ElevenLabs que se usa cuando la plantilla no aparece en el mapa de voces. Vacío significa que ninguna plantilla sin mapear puede usar ElevenLabs.",
    type: "text",
    defaultValue: "",
    envFallback: () => envOr("ELEVENLABS_DEFAULT_VOICE_ID", ""),
    parse: parseText,
    format: String,
  },
  "voice.voiceMap": {
    key: "voice.voiceMap",
    section: "voice",
    label: "Mapa de voces",
    description:
      "Pares etiqueta=id separados por coma, por ejemplo ef_dora=<id>,em_alex=<id>. La etiqueta es la que llevan las plantillas.",
    type: "text",
    defaultValue: "",
    envFallback: () => formatVoiceMap(keyValueEnvOr("ELEVENLABS_VOICE_IDS")),
    parse: parseVoiceMapSetting,
    format: formatVoiceMapSetting,
  },
  "voice.kokoroUrl": {
    key: "voice.kokoroUrl",
    section: "voice",
    label: "URL de Kokoro",
    description: "Servicio local de síntesis que actúa como respaldo y como motor barato.",
    type: "text",
    defaultValue: "http://localhost:8880",
    envFallback: () => envOr("KOKORO_URL", "http://localhost:8880"),
    parse: parseText,
    format: String,
  },
  "health.pushEnabled": {
    key: "health.pushEnabled",
    section: "health",
    label: "Enviar alertas de salud a los dispositivos",
    description:
      "Cuando está activo, el vigilante envía una notificación push a los dispositivos registrados. Solo a los del servidor: la lista de dispositivos se sigue configuring fuera del panel.",
    type: "boolean",
    defaultValue: false,
    envFallback: () => boolEnvOr("HEALTH_PUSH_ENABLED", false),
    parse: parseBoolean,
    format: String,
  },
} as const satisfies Record<string, SettingDefinition>;

export type SettingKey = keyof typeof SETTINGS_CATALOG;

/** The paint order of the panel page. Later sections are appended here. */
export const SETTING_SECTIONS: ReadonlyArray<{
  id: SettingSectionId;
  label: string;
  description: string;
}> = [
  {
    id: "maintenance",
    label: "Mantenimiento",
    description: "La pantalla que ve el oyente cuando la emisora está fuera de línea.",
  },
  {
    id: "mobileUpdates",
    label: "Actualizaciones de la app",
    description: "Exige una actualización solo si cambió una función y la versión compatible ya está publicada. La radio y el historial siguen disponibles.",
  },
  {
    id: "identity",
    label: "Emisora",
    description: "Datos que cambian cómo se leen las horas del sistema.",
  },
  {
    id: "bible",
    label: "Biblia",
    description: "La traducción que se muestra a los oyentes y se usa por defecto.",
  },
  {
    id: "health",
    label: "Salud",
    description: "Cuándo el vigilante considera que algo anda mal y a quién avisa.",
  },
  {
    id: "announcements",
    label: "Avisos de hora",
    description: "Frecuencia y sonido de los avisos entre canciones.",
  },
  {
    id: "voice",
    label: "Voz",
    description: "Motor de síntesis, voces y parámetros del proveedor.",
  },
];

/**
 * Own properties only. `SETTINGS_CATALOG` is an object literal, so a
 * request-derived key such as "constructor" or "toString" would otherwise
 * resolve to something inherited. A definition is an own entry and nothing
 * else: reading `sensitive` off an inherited function writes a secret in clear
 * text, and an inherited value leaves the validator's type switch with nothing
 * to match.
 */
export function getDefinition(key: string): SettingDefinition | null {
  if (!Object.prototype.hasOwnProperty.call(SETTINGS_CATALOG, key)) return null;
  return (SETTINGS_CATALOG as Record<string, SettingDefinition>)[key];
}

/** Accepts the four spellings a panel and an operator produce alike. */
function parseBoolean(raw: string): boolean {
  const normalized = raw.toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0") return false;
  throw new Error(`Not a boolean: "${raw}"`);
}

/** Only a translation the station actually knows can become the default. */
function parseTranslation(raw: string): string {
  const value = raw.trim().toUpperCase();
  if (isSelectableBibleTranslation(value)) return value;
  throw new Error(`Traducción desconocida: "${raw}"`);
}

/** El panel solo puede guardar uno de los tres modos que el servicio entiende. */
function parseProvider(raw: string): string {
  const value = raw.trim().toLowerCase();
  if (value === "auto" || value === "elevenlabs" || value === "kokoro") return value;
  throw new Error(`Motor de voz desconocido: "${raw}"`);
}

function parseAndroidCode(raw: string): number {
  if (!/^\d{1,10}$/.test(raw) || Number(raw) > 2100000000) throw new Error("Invalid Android version code");
  return Number(raw);
}

function parseIosVersion(raw: string): string {
  const version = raw.trim();
  if (version && !/^\d{1,8}(\.\d{1,8}){0,2}$/.test(version)) throw new Error("Invalid iOS version");
  return version;
}

function parseText(raw: string): string {
  return raw.trim();
}

/**
 * A blank screen is a worse answer than the generic one, so the title and the
 * message of the maintenance screen cannot be saved empty. The footer note is
 * optional on purpose: an empty note means "do not render it".
 */
function parseRequiredText(raw: string): string {
  const value = raw.trim();
  if (!value) throw new Error(`Required text is empty: "${raw}"`);
  return value;
}

/**
 * A zone name is accepted only if `Intl` can use it; otherwise every hour the
 * scheduler reasons about would fall back to UTC without saying so.
 */
function parseTimezone(raw: string): string {
  const value = raw.trim();
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: value });
  } catch {
    throw new Error(`Zona horaria desconocida: "${raw}"`);
  }
  return value;
}

/**
 * El mapa se valida aquí y se guarda tal cual: `parseVoiceMap` lanza en un par
 * mal formado, y el guardado del panel lo convierte en un 400 en vez de dejar
 * medio mapa almacenado.
 */
function parseVoiceMapSetting(raw: string): string {
  parseVoiceMap(raw);
  return raw.trim();
}

function formatVoiceMapSetting(value: SettingValue): string {
  return typeof value === "string" ? formatVoiceMap(parseVoiceMap(value)) : "";
}

/** Rejects an empty string, which `Number` would otherwise read as zero. */
function parseNumber(raw: string): number {
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (trimmed === "" || !Number.isFinite(value)) {
    throw new Error(`Not a number: "${raw}"`);
  }
  return value;
}
