// Tipos para el panel de administración

export type AdminRole = "SUPERADMIN" | "ADMIN" | "USER";

export type AdminPermission =
  | "dashboard"
  | "schedule"
  | "schedule.categories"
  | "streaming"
  | "live"
  | "upload"
  | "playlists"
  | "programs"
  | "rotations"
  | "reading.history"
  | "locutor"
  | "youtube"
  | "requests"
  | "prayer"
  | "feedback"
  | "devices"
  | "notices"
  | "logs"
  | "jobs"
  | "users"
  | "settings";

export const ADMIN_PERMISSIONS: AdminPermission[] = [
  "dashboard",
  "schedule",
  "schedule.categories",
  "streaming",
  "live",
  "upload",
  "playlists",
  "programs",
  "rotations",
  "reading.history",
  "locutor",
  "youtube",
  "requests",
  "prayer",
  "feedback",
  "devices",
  "notices",
  "logs",
  "jobs",
  "users",
  "settings",
];

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Admin",
  USER: "Usuario",
};

export const ADMIN_PERMISSION_LABELS: Record<AdminPermission, string> = {
  dashboard: "Dashboard",
  schedule: "Programación",
  "schedule.categories": "Tipos de programa",
  streaming: "Streaming / DJs",
  live: "Transmitir en vivo",
  upload: "Subir archivo",
  playlists: "Playlists",
  programs: "Programas",
  rotations: "Rotaciones",
  "reading.history": "Historial de lectura",
  locutor: "Locutor",
  youtube: "YouTube",
  requests: "Solicitudes",
  prayer: "Oración",
  feedback: "Opiniones",
  devices: "Dispositivos",
  notices: "Avisos",
  logs: "Bitácora",
  jobs: "Jobs",
  users: "Usuarios",
  settings: "Ajustes",
};

export function hasAdminPermission(
  role: AdminRole | undefined,
  permissions: AdminPermission[] | undefined,
  permission: AdminPermission
): boolean {
  if (role === "SUPERADMIN") return true;
  if (role === "ADMIN") return permission !== "users";
  if (!permissions) return false;
  return permissions.includes(permission);
}

/** Intro/outro fijados a la playlist de AzuraCast que emite un programa especial. */
export interface PlaylistBumper {
  id: string;
  label: string;
  playlistId: number;
  playlistName: string | null;
  /** Advertencia legible cuando la playlist no admite el bumper tal cual. */
  warning: string | null;
  hasIntro: boolean;
  hasOutro: boolean;
  /** true = el bloque se emite fusionado con `merge`; false = pistas separadas. */
  glued: boolean;
  enabled: boolean;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Qué hizo una reconciliación, para que el panel pueda contarlo sin adivinar. */
export interface BumperReconcileResult {
  id: string;
  label: string;
  warnings: string[];
  pinnedIntro: boolean;
  pinnedOutro: boolean;
}

export interface AdminUser {
  /** Correo de Google del administrador */
  email: string;
  /** Nombre visible de la cuenta Google */
  name: string;
  /** URL del avatar de Google */
  picture: string;
  /** ID/shortcode de la estación en AzuraCast */
  stationId: string;
  stationName?: string;
  /** JWT de sesión emitido por nuestro backend */
  token: string;
  role: AdminRole;
  permissions: AdminPermission[];
}

export interface ManagedAdminUser {
  id: string;
  email: string;
  name: string;
  picture: string;
  role: AdminRole;
  permissions: AdminPermission[];
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ManagedAdminUserInput {
  email: string;
  name?: string;
  role: AdminRole;
  permissions?: AdminPermission[];
  isActive?: boolean;
}

/** Weekly live slot in America/Bogota: dow 1-7 (1 = Monday), HH:MM same-day. */
export interface LiveSlot {
  dow: number;
  start: string;
  end: string;
}

export interface DjStreamer {
  id: number;
  username: string;
  displayName: string;
  isActive: boolean;
  enforceSchedule: boolean;
}

export interface DjAssignment {
  id: string;
  streamerUsername: string;
  adminUserId: string;
  email: string;
  name: string;
  userActive: boolean;
  slots: LiveSlot[];
  isActive: boolean;
  inSlot: boolean;
  slotEndsAt: string | null;
  assignedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LiveRelayStatus {
  active: boolean;
  streamerUsername: string | null;
  adminEmail: string | null;
  startedAt: string | null;
  bytesReceived: number;
}

export interface AdminStationStatus {
  id: number;
  name: string;
  shortcode: string;
  is_public: boolean;
  storage_quota: string;
  storage_used: string;
  is_online: boolean;
  listeners_unique: number;
  listeners_total: number;
}

export interface AdminPlaylist {
  id: number;
  name: string;
  type: string;
  source: string;
  order: string;
  remote_url: string | null;
  status: string;
  is_enabled: boolean;
  schedule_items?: PlaylistScheduleItem[];
  is_jingle: boolean;
  play_per_songs: number;
  play_per_minutes: number;
  play_per_hour_minute: number;
  weight: number;
  include_in_requests: boolean;
  include_in_on_demand: boolean;
  num_songs: number;
  total_length: number;
  links: { self: string };
}

export interface MediaFile {
  unique_id: string;
  song_id: string;
  path: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  length: number;
  length_text: string;
  custom_fields: Record<string, string>;
  playlists: { id: number; name: string }[];
  links: { self: string; art: string; download: string };
}

export interface AdminSongRequest {
  id: string;
  song: {
    id: string;
    text: string;
    artist: string;
    title: string;
    album: string;
    art: string;
  };
  timestamp: number;
  skip_delay: boolean;
  played_at: number | null;
}

export interface Streamer {
  id: number;
  streamer_username: string;
  streamer_password: string;
  display_name: string;
  comments: string;
  is_active: boolean;
  enforce_schedule: boolean;
  reactivate_at: number | null;
  art_updated_at: number;
  links: { self: string; art: string };
}

export interface ScheduleCategory {
  id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string;
  keywords: string;
  isVisible: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** Public summary of a schedule category sent to listeners */
/** Program offered by the mobile app as a notification subscription */
export interface NotificationProgram {
  id: string;
  titleKey: string;
  title: string;
  notifiable: boolean;
  isDefault: boolean;
  /** False for station filler (music, jingles), which cannot be notifiable. */
  isProgram: boolean;
}

/** Public summary of a schedule category sent to listeners */
export interface ScheduleCategorySummary {
  id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string;
}

export interface ScheduleItem {
  id: number;
  start_timestamp: number;
  start: string;
  end_timestamp: number;
  end: string;
  is_now: boolean;
  type: 'playlist' | 'streamer';
  title: string;
  category?: ScheduleCategorySummary | null;
  /** Number of consecutive AzuraCast slots merged into this entry */
  slots?: number;
}

export interface ListenerStats {
  total: number;
  unique: number;
  current: number;
}

/** Punto del historial de oyentes para la gráfica del dashboard */
export interface ListenerHistoryPoint {
  recordedAt: string;
  current: number;
  unique: number;
  total: number;
}

export interface ListenerHistoryResponse {
  rows: ListenerHistoryPoint[];
}

export interface ListenerDetail {
  ip: string;
  user_agent: string;
  connected_on: number;
  connected_time: number;
  mount_name: string;
  location: {
    city: string;
    country: string;
    lat: number | null;
    lon: number | null;
  };
}

/** Announcement template used by the TTS locutor */
export interface LocutorTemplate {
  id: string;
  type: string;
  name: string;
  textTemplate: string;
  voice: string;
  speed: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Payload to create or update a locutor template (camelCase in, snake_case on the wire) */
export interface LocutorTemplateInput {
  type: string;
  name: string;
  textTemplate: string;
  voice: string;
  speed: number;
  active: boolean;
}

/** One rendered line from the template preview endpoint */
export interface LocutorTemplatePreviewSample {
  label: string;
  text: string;
}

/** Audio generated by the TTS locutor */
export interface LocutorAudio {
  id: string;
  filename: string;
  filepath: string;
  textRendered: string;
  durationMs: number | null;
  fileSizeBytes: number | null;
  /** Provider-qualified voice that produced the file, e.g. `elevenlabs:abc123`. */
  voice: string;
  /** Voice engine that produced the file: 'elevenlabs' or 'kokoro'. */
  provider: string;
  azuracastMediaId: string | null;
  generatedAt: string;
  status: string;
  hourValue: number | null;
  timeSlotGroup: string | null;
  useCount: number;
  template: { name: string; type: string } | null;
}

export interface LocutorBulkDeleteResult {
  /** Audios actually removed. Ids that no longer existed are not counted. */
  count: number;
  /** Rows deleted whose mp3 is still on disk, so the operator knows the space is not free yet. */
  filesFailed: number;
}

/** Entry of the TTS generation log */
export interface LocutorGenerationLog {
  id: string;
  jobType: string;
  status: string;
  details: string | null;
  audiosGenerated: number | null;
  durationMs: number | null;
  startedAt: string;
  finishedAt: string | null;
}

/** Voice engine backing the announcements */
export type TtsProviderId = 'elevenlabs' | 'kokoro';

/** One entry of the external provider's API key pool. Never carries the key itself. */
export interface TtsKeyStatus {
  index: number;
  /** Last four characters of the key, enough to tell two keys apart. */
  hint: string;
  available: boolean;
  blockReason: 'quota' | 'invalid' | 'transient' | 'payment' | null;
  blockedUntil: string | null;
  inFlight: number;
  lastUsedAt: string | null;
  lastError: string | null;
  /** Balance of the account behind this key. Null until it has been read. */
  balance: TtsBalance;
}

/** Credit balance of the external provider. Pool totals for `TtsRuntimeStatus`. */
export interface TtsBalance {
  charactersUsed: number | null;
  characterLimit: number | null;
  remaining: number | null;
  /** Next quota reset; the earliest one across the pool is what matters. */
  resetAt: string | null;
  checkedAt: string | null;
}

/** Live state of the voice chain */
export interface TtsRuntimeStatus {
  /** Engine that would answer the next synthesis right now. */
  preferredProvider: TtsProviderId;
  /** Engine that answered the last synthesis. */
  lastProvider: TtsProviderId | null;
  lastVoice: string | null;
  lastProviderAt: string | null;
  /** How many times the station fell back since the process started. */
  fallbackCount: number;
  kokoroReachable: boolean;
  elevenLabs: {
    configured: boolean;
    modelId: string;
    keys: TtsKeyStatus[];
    availableKeys: number;
    balance: TtsBalance;
  };
}

/** Health summary of the TTS locutor */
export interface LocutorStatus {
  bridgeConnected: boolean;
  tts: TtsRuntimeStatus;
  last_job: LocutorGenerationLog | null;
  bank: { ready: number; pending: number; error: number };
  stats: Record<string, unknown>;
  timestamp: string;
}

/**
 * Whether the stored streamer password can be used.
 *
 * `unreadable` means a value exists but the current master key cannot decrypt
 * it, which is the one case the operator has to fix by writing it again.
 */
export type LocutorStreamerPasswordStatus = "stored" | "missing" | "unreadable";

/** Configuration of the hourly announcement scheduler, editable from the panel */
export interface LocutorAnnouncementSettings {
  id: string;
  enabled: boolean;
  timezone: string;
  perHour: number;
  minGapMinutes: number;
  retryIntervalMinutes: number;
  maxRetries: number;
  respectLiveStreamer: boolean;
  respectScheduledPrograms: boolean;
  streamerUser: string | null;
  /** Never sent by the backend; the value is write-only through the patch type */
  streamerPassword: null;
  /** stored: usable password; missing: none; unreadable: cannot be decrypted */
  streamerPasswordStatus: LocutorStreamerPasswordStatus;
  bedsDir: string;
  bedVolume: number;
  trailingSilenceSeconds: number;
  updatedAt: string;
}

/** Partial update: only the fields present are applied */
export type LocutorAnnouncementSettingsPatch = Partial<
  Omit<LocutorAnnouncementSettings, "id" | "updatedAt" | "streamerPassword" | "streamerPasswordStatus">
> & {
  /** Write-only; an empty value removes the stored password */
  streamerPassword?: string | null;
};

/** Why the system would or would not announce right now */
export type LocutorAnnouncementReason = "ok" | "live_streamer" | "scheduled_program" | "unknown";

export interface LocutorLiveState {
  wouldAnnounceNow: boolean;
  reason: LocutorAnnouncementReason;
  detail: string;
  liveStreamer: string | null;
  playingPlaylist: string | null;
  degraded: boolean;
  scheduledProgram: { title: string; endsAtMinute: number } | null;
  stationTime: { dayKey: string; clock: string };
}

export interface LocutorFreeWindow {
  from: string;
  to: string;
  minutes: number;
}

export interface LocutorBusyInterval {
  from: string;
  to: string;
  title: string;
}

export interface LocutorDayAnalysis {
  dayKey: string;
  degraded: boolean;
  freeMinutes: number;
  currentProgram: { title: string; endsAtMinute: number } | null;
  freeWindows: LocutorFreeWindow[];
  busyIntervals: LocutorBusyInterval[];
}

export type LocutorSlotStatus = "pending" | "deferred" | "played" | "skipped" | "failed";

export interface LocutorPlanSlot {
  at: string;
  minuteOfDay: number;
  plannedFor: string;
}

export interface LocutorPlanPreview {
  dayKey: string;
  slotCount: number;
  droppedByGap: number;
  freeMinutes: number;
  freeWindows: number;
  degraded: boolean;
  slots: LocutorPlanSlot[];
}

export interface LocutorPersistedSlot {
  id: string;
  at: string;
  status: LocutorSlotStatus;
  reason: string | null;
  retryCount: number;
  playedAt: string | null;
  settledAt: string | null;
}

export interface LocutorRunLogEntry {
  id: string;
  at: string;
  outcome: string;
  detail: string | null;
  playingPlaylist: string | null;
  liveStreamer: string | null;
  plannedFor: string | null;
  planDate: string | null;
}

/** Device registered by the mobile app for FCM notifications */
export interface AdminDevice {
  deviceId: string;
  hasFcmToken: boolean;
  platform: string | null;
  appVersion: string | null;
  subscriptions: string[];
  /** Administrative zone assigned to the device (e.g. a city or region) */
  zoneId: string | null;
  zoneSource?: string | null;
  zoneAssignedAt?: string | null;
  zoneRegion?: string | null;
  zoneCountry?: string | null;
  lastSeen: string;
  createdAt: string;
}

export interface AdminDeviceList {
  rows: AdminDevice[];
  total: number;
  page: number;
  totalPages: number;
}

/** Audience kinds supported by custom push notifications */
export type PushAudience =
  | 'all'
  | 'devices'
  | 'zone'
  | 'platform'
  | 'program'
  | 'active';

/** Payload sent to the backend to preview or send a custom push notification */
export interface PushCampaignInput {
  title: string;
  body: string;
  audience: PushAudience;
  deviceIds?: string[];
  zoneId?: string;
  platform?: string;
  program?: string;
  activeDays?: number;
}

/** Result of sending a push campaign */
export interface PushCampaignResult {
  targeted: number;
  sent: number;
  failed: number;
  invalidTokens: number;
}

/** Entry of the custom push notification history */
export interface PushNotificationLog {
  id: string;
  title: string;
  body: string;
  audience: PushAudience;
  filters: {
    deviceIds?: string[];
    zoneId?: string;
    platform?: string;
    program?: string;
    activeDays?: number;
  } | null;
  targetedCount: number;
  sentCount: number;
  failedCount: number;
  invalidTokens: number;
  createdAt: string;
}

export interface PushNotificationLogList {
  rows: PushNotificationLog[];
  total: number;
  page: number;
  totalPages: number;
}

export interface DeviceZoneList {
  zones: string[];
}

export type ZoneRecalcScope = 'missing' | 'auto' | 'all';

export interface ZoneRecalcStats {
  total: number;
  withZone: number;
  withoutZone: number;
  manual: number;
  auto: number;
  withIp: number;
  withoutIp: number;
  zones: string[];
}

export interface ZoneRecalcInput {
  scope?: ZoneRecalcScope;
  forceManual?: boolean;
  dryRun?: boolean;
  limit?: number;
}

export interface ZoneRecalcResult {
  total: number;
  considered: number;
  updated: number;
  skippedManual: number;
  skippedNoIp: number;
  failed: number;
  dryRun: boolean;
  changes: Array<{
    deviceId: string;
    oldZone: string | null;
    newZone: string | null;
    oldSource: string | null;
    newSource: string | null;
    region: string | null;
    country: string | null;
  }>;
}

/** One media row of a sequential playlist (from AzuraCast playlist order) */
export interface PlaylistOrderEntry {
  /** Row id of the playlist-media association, used to reorder. */
  id: number;
  weight: number;
  media: {
    id: number;
    unique_id: string;
    path: string;
    title: string;
    artist: string;
    length: number;
  };
}

/** Schedule item embedded in the AzuraCast playlist object */
export interface PlaylistScheduleItem {
  id?: number;
  /** Minutes since midnight. */
  start_time: number;
  /** Minutes since midnight. */
  end_time: number;
  /** AzuraCast day indices (1=Monday .. 7=Sunday). */
  days: number[];
}

/** Playlist detail returned by AzuraCast including its schedule */
export interface PlaylistDetail {
  id: number;
  name: string;
  source: string;
  order: string;
  schedule_items?: PlaylistScheduleItem[];
}

/** Capítulo de la Biblia en orden canónico (ordinal 1 = Génesis 1) */
export interface BibleChapterRef {
  ordinal: number;
  book: string;
  chapter: number;
}

/** Rotación automática de playlists (lectura bíblica u otras reglas) */
export interface PlaylistRotation {
  id: string;
  name: string;
  /** Fuente del material: 'playlist' (playlist de AzuraCast) o 'folder' (carpeta de la biblioteca) */
  sourceType: 'playlist' | 'folder';
  sourcePlaylistId: number;
  sourceFolder: string | null;
  targetPlaylistId: number;
  itemsPerDay: number;
  cursor: number;
  loop: boolean;
  active: boolean;
  bibleMode: boolean;
  translation: string | null;
  bibleStartOrdinal: number;
  notifyEnabled: boolean;
  notifyProgram: string | null;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
  runs?: RotationRunLog[];
}

/** Ejecución registrada de una rotación */
export interface RotationRunLog {
  id: string;
  rotationId: string;
  runDate: string;
  status: 'success' | 'partial' | 'error';
  itemsPicked: number;
  itemsPlaced: number;
  details: string | null;
  createdAt: string;
}

/** Resultado de ejecutar una rotación */
export interface RotationRunResult {
  status: 'success' | 'partial' | 'error';
  itemsPicked: number;
  itemsPlaced: number;
  chapters: BibleChapterRef[];
  titles: string[];
  errors: string[];
  rotationId?: string;
}

/**
 * Estado real de la fuente de una rotación bíblica: qué capitula va en la
 * posición del cursor y qué se colocaría en la próxima ejecución.
 */
export interface RotationSourcePreview {
  /** Audios encontrados en la fuente, ya ordenados de forma canónica. */
  total: number;
  cursor: number;
  /** Rutas de audios cuyo capítulo no se pudo determinar. */
  unresolved: string[];
  /** Capítulo que ocupa la posición actual del cursor. */
  current: BibleChapterRef | null;
  upcoming: Array<{ chapter: BibleChapterRef; title: string; path: string }>;
  /** Capítulos disponibles en la fuente, agrupados por libro. */
  books: Array<{ name: string; chapters: number[] }>;
}

/** Respuesta de alinear una rotación bíblica a un capítulo concreto */
export interface RotationAlignResult extends RotationSourcePreview {
  run: RotationRunResult;
}

/** Entrada del historial de capítulos emitidos por las rotaciones bíblicas */
export interface BibleReadingHistoryEntry {
  id: string;
  rotationId: string;
  rotationName: string;
  runDate: string;
  /** Fecha (YYYY-MM-DD) del día de emisión en la zona horaria de la estación */
  dateKey: string;
  status: 'success' | 'partial' | 'error';
  itemsPicked: number;
  itemsPlaced: number;
  chapters: BibleChapterRef[];
}

/** Respuesta pública con la lectura bíblica del día */
export interface BibleReadingToday {
  reading: {
    rotationName: string;
    chapters: BibleChapterRef[];
  } | null;
}

export type ProgramScheduleMode = 'none' | 'auto' | 'manual';

export type ProgramEpisodeStatus = 'draft' | 'processing' | 'queued' | 'played' | 'failed';

export interface ProgramEpisodeCounts {
  total: number;
  /** Composed and waiting for the admin to listen and publish. */
  draft: number;
  processing: number;
  queued: number;
  played: number;
  failed: number;
}

/** Programa producido fuera del equipo: caretaker de intro/outro, metadata y archivo. */
export interface Program {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  artist: string | null;
  album: string | null;
  genre: string | null;
  artUrl: string | null;
  hasIntro: boolean;
  hasOutro: boolean;
  fadeSeconds: number;
  playlistId: number;
  playlistName: string | null;
  /**
   * Reason the linked playlist cannot drive this program as configured, or null
   * when it is usable.
   */
  playlistWarning: string | null;
  /** Carpeta del programa dentro de la biblioteca de AzuraCast. */
  folderName: string;
  pendingFolder: string;
  playedFolder: string;
  scheduleMode: ProgramScheduleMode;
  /** Bitmask de días de AzuraCast (bit 0 = lunes ... bit 6 = domingo). */
  daysMask: number;
  airStart: string | null;
  airEnd: string | null;
  daysAhead: number;
  leadMinutes: number;
  bufferMinutes: number;
  active: boolean;
  lastSyncAt: string | null;
  counts: ProgramEpisodeCounts;
  createdAt: string;
  updatedAt: string;
}

/** Payload of the program create/update endpoints. `playlistId: null` asks for a new playlist. */
export interface ProgramInput {
  name: string;
  playlistId: number | null;
  description: string | null;
  artist: string | null;
  album: string | null;
  genre: string | null;
  fadeSeconds: number;
  scheduleMode: ProgramScheduleMode;
  daysMask: number;
  airStart: string | null;
  airEnd: string | null;
  daysAhead: number;
  leadMinutes: number;
  bufferMinutes: number;
  active: boolean;
}

export interface ProgramEpisode {
  id: string;
  programId: string;
  title: string;
  sourceFile: string;
  status: ProgramEpisodeStatus;
  /** Fecha de estación (YYYY-MM-DD) en la que se subió el audio. */
  uploadDate: string;
  durationSec: number | null;
  /** Ruta del archivo dentro de la biblioteca, relativa a la carpeta del programa. */
  relativePath: string | null;
  mediaId: string | null;
  artUrl: string | null;
  /** EBU R128 loudness pass applied while composing the episode. */
  normalizeLoudness: boolean;
  /** Background hiss reduction applied before the loudness pass. */
  reduceNoise: boolean;
  errorMessage: string | null;
  queuedAt: string | null;
  playedAt: string | null;
  createdAt: string;
}

export interface ProgramEpisodeUploadResult {
  episode: ProgramEpisode;
  warnings: string[];
}

export interface ProgramSyncResult {
  programId: string;
  checked: number;
  archived: number;
  errors: string[];
}

export interface ProgramSlotSuggestion {
  dayIndex: number;
  dayKey: string;
  startTime: string;
  endTime: string;
  startsAt: string;
}

export interface ProgramStreamWindow {
  id: number;
  dayIndex: number;
  startTime: string;
  endTime: string;
}

/** Summary of program push notifications sent (admin dashboard cards) */
export interface NotificationStats {
  totalAll: number;
  total7d: number;
  byProgram: { programId: string; count: number }[];
}

export type NoticeVariant = 'info' | 'event' | 'warning' | 'prayer';
export type NoticeAudience = 'all' | 'zone' | 'platform' | 'program' | 'devices';
export type NoticeDisplayMode = 'toast' | 'modal';

export interface NoticeGalleryItem {
  id: string;
  type: "image" | "video";
  url: string;
  posterUrl: string | null;
  sortOrder: number;
}

export interface AppNotice {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  videoUrl: string | null;
  gallery: NoticeGalleryItem[];
  ctaLabel: string | null;
  ctaUrl: string | null;
  variant: NoticeVariant;
  audience: NoticeAudience;
  audienceZoneId: string | null;
  audiencePlatform: string | null;
  audienceProgram: string | null;
  audienceDeviceIds: string | null;
  displayMode: NoticeDisplayMode;
  startsAt: string;
  endsAt: string;
  maxDisplaysPerUser: number;
  dismissible: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppNoticeList {
  rows: AppNotice[];
  total: number;
  page: number;
  totalPages: number;
}

export type NoticeGalleryItemInput = Omit<NoticeGalleryItem, "id">;

export interface AppNoticeInput {
  title: string;
  body: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
  gallery?: NoticeGalleryItemInput[];
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  variant: NoticeVariant;
  audience: NoticeAudience;
  audienceZoneId?: string | null;
  audiencePlatform?: string | null;
  audienceProgram?: string | null;
  audienceDeviceIds?: string[] | null;
  displayMode: NoticeDisplayMode;
  startsAt: string;
  endsAt: string;
  maxDisplaysPerUser: number;
  dismissible: boolean;
  isActive: boolean;
}

export interface NoticeImage {
  id: string;
  filename: string;
  originalName: string;
  url: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  createdAt: string;
}

export interface NoticeImageList {
  rows: NoticeImage[];
  total: number;
  page: number;
  totalPages: number;
}

export interface NoticeVideo {
  id: string;
  filename: string;
  originalName: string;
  url: string;
  posterUrl: string | null;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  createdAt: string;
}

export interface NoticeVideoList {
  rows: NoticeVideo[];
  total: number;
  page: number;
  totalPages: number;
}

/** Connected worker node reported by the worker pool */
export interface WorkerCredentialInfo {
  workerId: string;
  revision: number;
  state: 'waiting' | 'active' | 'rotating' | 'revoked';
  previousExpiresAt: string | null;
  updatedAt: string;
}

export interface WorkerCredentialAuditEvent {
  id: string;
  workerId: string;
  action: 'imported' | 'issued' | 'rotated' | 'confirmed' | 'retired' | 'revoked';
  actor: string | null;
  createdAt: string;
}

export interface WorkerCredentialsOverview {
  credentials: WorkerCredentialInfo[];
  events: WorkerCredentialAuditEvent[];
}

export interface IssuedWorkerCredential {
  credential: WorkerCredentialInfo;
  secret: string;
}

export interface WorkerNodeInfo {
  workerId: string;
  name: string;
  status: string;
  version?: string | null;
  maxConcurrentJobs: number;
  currentJobs: string[] | number;
  currentJobId: string | null;
  lastSeenAt: string | null;
}
/** YouTube processing job with its video summary */
export interface WorkerJob {
  id: string;
  videoId: string;
  status: string;
  attempts: number;
  lastError: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  deadlineAt: string | null;
  nextRetryAt: string | null;
  createdAt: string;
  video: { title: string; videoId: string };
}

/** Destination of a channel: the news folder and playlist, or the general one. */
export type YoutubeChannelCategory = "GENERAL" | "NEWS";

/** Derived from the row's own dates, never stored. */
export type YoutubeChannelState = "subscribed" | "expiring" | "failed" | "unverified";

/** A channel the station watches, as the panel lists it. */
export interface YouTubeChannelInfo {
  channelId: string;
  title: string;
  category: YoutubeChannelCategory;
  state: YoutubeChannelState;
  lastNotifiedAt: string | null;
  leaseExpiresAt: string | null;
  subscriptionError: string | null;
  feedEntryCount: number | null;
  feedCheckedAt: string | null;
  createdAt: string;
}

export interface YouTubeChannelListResponse {
  channels: YouTubeChannelInfo[];
}

/** Retained backup bundle listed by the superadmin backups panel */
export interface BackupBundle {
  name: string;
  scope: 'daily' | 'weekly';
  size: number;
  mtime: string;
  hasSha256: boolean;
}

/** Last completed backup run parsed from last-backup.status */
export interface BackupStatus {
  status: 'OK' | 'FAILED';
  time: string;
  archive: string | null;
  bytes: number | null;
  weekly: boolean;
  error: string | null;
}

/** In-memory state of a manually triggered backup run */
export interface BackupRunState {
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
  triggeredBy: string | null;
}

export interface BackupOverview {
  status: BackupStatus | null;
  run: BackupRunState;
  backups: BackupBundle[];
  stagingRestore?: true;
}

// ── Health watchdog (centro de salud) ─────────────────────────

export type HealthStatus = 'ok' | 'degraded' | 'critical';

export type HealthCheckKey =
  | 'azuracast'
  | 'autodj'
  | 'workers'
  | 'youtube_jobs'
  | 'disk'
  | 'backup'
  | 'listener_sampling';

export interface HealthCheckIssue {
  code: string;
  message: string;
  since: string | null;
}

export interface HealthCheckResult {
  key: HealthCheckKey;
  label: string;
  status: HealthStatus;
  detail: string;
  issues: HealthCheckIssue[];
  checkedAt: string;
}

/** Automatic remediation executed by the watchdog */
export interface HealthAction {
  key: string;
  label: string;
  at: string;
  ok: boolean;
  detail: string | null;
}

export interface HealthAlertRecord {
  key: string;
  checkKey: HealthCheckKey;
  message: string;
  /** Ruta del panel donde el operador atiende esta alerta */
  panelPath: string;
  since: string;
  resolved: boolean;
  resolvedAt: string | null;
  notifiedAt: string | null;
  lastAttemptAt: string | null;
  attempts: number;
}

export interface HealthOverview {
  status: HealthStatus;
  checkedAt: string | null;
  checks: HealthCheckResult[];
  recentActions: HealthAction[];
  openAlerts: HealthAlertRecord[];
}

/** Anonymous aggregate status for the public degraded banner */
export interface PublicHealthSnapshot {
  status: HealthStatus;
  checkedAt: string | null;
}

// ── Historial de reproducción ────────────────────────────────────────────

export type PlaybackAudioOrder = 'plays' | 'recent' | 'first';

/**
 * Date fields are `string`, not `Date`: the backend works with `Date` objects
 * internally and Express serializes them to ISO-8601 strings in the JSON
 * response, so this is what the panel actually receives.
 */
export interface PlaybackEventRow {
  shId: number;
  playedAt: string;
  durationSec: number;
  songId: string;
  title: string;
  artist: string;
  album: string;
  playlist: string;
  streamer: string;
  isRequest: boolean;
}

export interface PlaybackEventList {
  rows: PlaybackEventRow[];
  total: number;
  page: number;
  totalPages: number;
}

/** Same date rule as `PlaybackEventRow`. */
export interface PlaybackAudioRow {
  songId: string;
  title: string;
  artist: string;
  album: string;
  plays: number;
  firstPlayedAt: string;
  lastPlayedAt: string;
}

export interface PlaybackAudioList {
  rows: PlaybackAudioRow[];
  total: number;
  page: number;
  totalPages: number;
}

/**
 * Response of the playback filters endpoint: the distinct playlist names the
 * window can be narrowed to. Not the normalized filter the backend builds from
 * the query, which lives in `playback.service.ts`.
 */
export interface PlaybackFilterOptions {
  playlists: string[];
}

export interface PlaybackLogQuery {
  /**
   * Optional because the backend falls back to a default 30 day window when
   * `from` or `to` is absent or blank.
   */
  from?: string;
  to?: string;
  playlist?: string;
  search?: string;
  automated?: '0' | '1';
  page?: number;
  limit?: number;
}

export interface PlaybackAudioQuery extends PlaybackLogQuery {
  order?: PlaybackAudioOrder;
}

// ── Ajustes de la estación ──────────────────────────────────────────────────

/**
 * Contrato de la pantalla de ajustes. El tipo de vista del backend declara la
 * sección como `SettingSectionId`; aquí queda como `string` porque la unión
 * vive en el catálogo y este paquete no lo conoce. Los dos se asignan uno a
 * otro en el borde de la respuesta.
 */
export type SettingFieldType = "number" | "boolean" | "text" | "emailList";

/** De dónde viene el valor efectivo ahora mismo. */
export type SettingSource = "panel" | "env" | "default";

export interface StationSettingChoice {
  value: string;
  label: string;
}

export interface StationSettingValue {
  key: string;
  label: string;
  description: string;
  type: SettingFieldType;
  /**
   * Un ajuste de tipo `boolean` se manda como booleano de verdad, nunca `0`/`1`:
   * el backend rechaza el número antes de invocar el parseo del catálogo.
   */
  value: string | number | boolean | string[] | null;
  choices?: {
    options: StationSettingChoice[];
    active: StationSettingChoice | null;
  };
  source: SettingSource;
  unit: string | null;
  min: number | null;
  max: number | null;
  /** true cuando el consumidor captura el valor al importar. */
  requiresRestart: boolean;
  /** Fecha de estación del último guardado, en ISO-8601 como el resto de la API. */
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface StationSettingsSection {
  id: string;
  label: string;
  description: string;
  items: StationSettingValue[];
}

export interface StationSettingsResponse {
  sections: StationSettingsSection[];
  /**
   * Keys the last `PUT /` actually wrote. `GET /` sends neither field, so both
   * are optional rather than empty-by-default.
   */
  applied?: string[];
  /**
   * Keys the last `POST /reset` actually dropped. A key with no stored row is
   * absent from it because there was nothing to clear.
   */
  cleared?: string[];
}

/** Una escritura en `station_settings`, con el valor ya redactado si el ajuste es sensible. */
export interface StationSettingChange {
  id: string;
  key: string;
  previousValue: string | null;
  newValue: string | null;
  changedBy: string;
  createdAt: string;
}

export interface StationSettingsChangesResponse {
  rows: StationSettingChange[];
}

/**
 * Where the voice key pool came from. `environment` is the legacy mode: the
 * table is empty and `ELEVENLABS_API_KEYS` still seeds the pool.
 */
export type VoiceKeySource = 'panel' | 'environment';

/** One row of the encrypted provider key table, as the panel reads it. */
export interface VoiceKeyView {
  id: string;
  label: string;
  /** Last four characters, or `****` when the stored value cannot be decrypted. */
  hint: string;
  enabled: boolean;
  /** False when the master key changed or is missing. */
  readable: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy: string | null;
  available: boolean;
  blockReason: TtsKeyStatus['blockReason'];
  blockedUntil: string | null;
  lastUsedAt: string | null;
  lastError: string | null;
  /** Null while the balance of that key has never been read. */
  balance: TtsBalance | null;
}

export interface VoiceKeyOverview {
  keys: VoiceKeyView[];
  /** Whether the server can encrypt and decrypt at all. */
  encryptionConfigured: boolean;
  keySource: VoiceKeySource;
  poolSize: number;
  availableKeys: number;
  /** Pool totals: the number that decides how many keys the station needs. */
  balance: TtsBalance;
}

/** Answer of the one-shot synthesis that says which engine is actually working. */
export interface VoiceKeyTestResult {
  provider: TtsProviderId;
  voice: string;
  durationMs: number;
}

/**
 * What a full purge of the old audio bank removed. The counts are separate
 * because each destination can fail on its own: the panel says what stayed
 * behind instead of reporting a success it cannot back up.
 */
export interface AudioBankPurgeResult {
  rowsDeleted: number;
  localFilesRemoved: number;
  localFilesFailed: number;
  azuracastFilesRemoved: number;
  azuracastFilesFailed: number;
  playlistRemoved: string | null;
  playlistWarning: string | null;
}

// ── Mobile app telemetry ────────────────────────────────────────────────

export type TelemetryPlatform = 'android' | 'ios';
export type TelemetryErrorStatus = 'open' | 'resolved' | 'all';

/** Filters of the failure section of `GET /admin-api/telemetry`. */
export interface TelemetryErrorFilter {
  platform?: TelemetryPlatform;
  appVersion?: string;
  status?: TelemetryErrorStatus;
}

/** One day of the daily active devices series. */
export interface TelemetryDailyPoint {
  /** Station day key, YYYY-MM-DD. */
  day: string;
  devices: number;
}

export interface TelemetryRetentionRate {
  /** Devices old enough to have reached this day. */
  eligible: number;
  /** Devices that came back exactly on this day. */
  retained: number;
  /** Percentage with one decimal, or null when nobody was eligible yet. */
  rate: number | null;
}

export interface TelemetryRetentionReport {
  cohort: number;
  d1: TelemetryRetentionRate;
  d7: TelemetryRetentionRate;
  d30: TelemetryRetentionRate;
}

/** A JavaScript failure grouped by fingerprint, as the panel reads it. */
export interface TelemetryRecentError {
  id: string;
  message: string;
  stack: string | null;
  appVersion: string | null;
  platform: string | null;
  deviceId: string | null;
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
  /** Set when an operator marked the group as handled. */
  resolvedAt: string | null;
}

/** Answer of `GET /admin-api/telemetry?days=N`. */
export interface TelemetrySnapshot {
  /** Station day of the last point, YYYY-MM-DD. */
  stationDay: string;
  windowDays: number;
  activeToday: number;
  dailyActive: TelemetryDailyPoint[];
  retention: TelemetryRetentionReport;
  errors: {
    unique: number;
    occurrences: number;
    recent: TelemetryRecentError[];
    /** Values present in the table, so the panel builds its filters. */
    platforms: string[];
    versions: string[];
  };
}
