import { useCallback } from 'react';
import axios, { type AxiosRequestConfig } from 'axios';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import type {
  AdminDeviceList,
  AdminPlaylist,
  DeviceZoneList,
  DjAssignment,
  DjStreamer,
  ListenerHistoryResponse,
  LiveRelayStatus,
  LiveSlot,
  LocutorAudio,
  LocutorAnnouncementSettings,
  LocutorAnnouncementSettingsPatch,
  LocutorBulkDeleteResult,
  LocutorDayAnalysis,
  LocutorLiveState,
  LocutorPersistedSlot,
  LocutorPlanPreview,
  LocutorRunLogEntry,
  LocutorStatus,
  LocutorTemplate,
  LocutorTemplateInput,
  LocutorTemplatePreviewSample,
  PlaybackAudioList,
  PlaybackAudioQuery,
  PlaybackEventList,
  PlaybackFilterOptions,
  PlaybackLogQuery,
  TelemetryErrorFilter,
  TelemetryRecentError,
  TelemetrySnapshot,
  TtsBalance,
  TtsProviderId,
  ManagedAdminUser,
  ManagedAdminUserInput,
  MediaFile,
  BibleReadingHistoryEntry,
  BumperReconcileResult,
  PlaylistBumper,
  FeedbackListResponse,
  FeedbackUpdatePayload,
  NotificationStats,
  PrayerListResponse,
  PrayerRequestUpdatePayload,
  PrayerBulkResult,
  PlaylistDetail,
  PlaylistOrderEntry,
  PlaylistRotation,
  Program,
  ProgramEpisode,
  ProgramEpisodeUploadResult,
  ProgramInput,
  ProgramSlotSuggestion,
  ProgramStreamWindow,
  ProgramSyncResult,
  RotationAlignResult,
  RotationSourcePreview,
  PushCampaignInput,
  PushCampaignResult,
  PushNotificationLogList,
  RotationRunLog,
  RotationRunResult,
  ScheduleCategory,
  StationSettingsChangesResponse,
  StationSettingsResponse,
  AudioBankPurgeResult,
  VoiceKeyOverview,
  VoiceKeyTestResult,
  NotificationProgram,
  WorkerJob,
  WorkerNodeInfo,
  WorkerCredentialsOverview,
  WorkerCredentialInfo,
  IssuedWorkerCredential,
  YouTubeChannelInfo,
  YouTubeChannelListResponse,
  YoutubeChannelCategory,
  AppNoticeList,
  AppNotice,
  AppNoticeInput,
  BackupOverview,
  HealthOverview,
  NoticeImage,
  NoticeImageList,
  NoticeVideo,
  NoticeVideoList,
  ZoneRecalcStats,
  ZoneRecalcInput,
  ZoneRecalcResult,
} from '@radio/types';
import { API_BASE_URL } from '@/config';

const STATION_ID = import.meta.env.VITE_STATION_ID || 'la_voz_de_la_verdad';

export function useAdminApi() {
  // Each callback below is memoized and stable while the token is unchanged,
  // but the returned object itself is a new identity on every render.
  // Consumers must destructure the callbacks they need instead of depending
  // on the whole object, otherwise effects refire endlessly (request flood).
  const { token, user } = useAdminAuth();
  const stationId = user?.stationId ?? STATION_ID;

  /**
   * Todas las peticiones van a nuestro backend (/admin-api/...)
   * que las proxifica a AzuraCast añadiendo el API Key de forma segura.
   */
  const request = useCallback(
    async <T>(config: AxiosRequestConfig): Promise<T> => {
      const res = await axios<T>({
        ...config,
        // All routes are relative (e.g. /admin-api/...), so prefix them with
        // the configured backend origin. Empty API_BASE_URL keeps same-origin.
        // Absolute URLs pass through untouched.
        url: config.url?.startsWith('http')
          ? config.url
          : `${API_BASE_URL}${config.url ?? ''}`,
        headers: {
          ...(config.headers ?? {}),
          Authorization: `Bearer ${token}`,
        },
        timeout: config.timeout ?? 10000,
      });
      return res.data;
    },
    [token]
  );

  // ── Estadísticas ────────────────────────────────────────────
  const getStatus = useCallback(
    () => request({ url: '/admin-api/station/status' }),
    [request]
  );

  const getListeners = useCallback(
    () => request<unknown[]>({ url: '/admin-api/station/listeners' }),
    [request]
  );

  const getNowPlaying = useCallback(
    () => request({ url: '/admin-api/nowplaying' }),
    [request]
  );

  // ── Historial de oyentes ─────────────────────────────────
  const getListenerHistory = useCallback(
    (hours = 24) =>
      request<ListenerHistoryResponse>({
        url: '/admin-api/listeners/history',
        params: { hours },
      }),
    [request]
  );

  // ── Uso de la app móvil ──────────────────────────────────
  const getTelemetry = useCallback(
    (days = 30, filters: TelemetryErrorFilter = {}) =>
      request<TelemetrySnapshot>({
        url: '/admin-api/telemetry',
        params: { days, ...filters },
      }),
    [request]
  );

  const setTelemetryErrorResolved = useCallback(
    (id: string, resolved: boolean) =>
      request<TelemetryRecentError>({
        method: 'PATCH',
        url: `/admin-api/telemetry/errors/${encodeURIComponent(id)}`,
        data: { resolved },
      }),
    [request]
  );

  // ── Playlists ────────────────────────────────────────────────
  const getPlaylists = useCallback(
    () => request<AdminPlaylist[]>({ url: '/admin-api/station/playlists' }),
    [request]
  );

  const togglePlaylist = useCallback(
    (id: number) =>
      request({ method: 'PUT', url: `/admin-api/station/playlist/${id}/toggle` }),
    [request]
  );

  const deletePlaylist = useCallback(
    (id: number) =>
      request({ method: 'DELETE', url: `/admin-api/station/playlist/${id}` }),
    [request]
  );

  // ── Contenido y horarios de playlists ────────────────────────
  const getPlaylistDetail = useCallback(
    (id: number) => request<PlaylistDetail>({ url: `/admin-api/station/playlist/${id}` }),
    [request]
  );

  const updatePlaylist = useCallback(
    (id: number, data: Record<string, unknown>) =>
      request({ method: 'PUT', url: `/admin-api/station/playlist/${id}`, data }),
    [request]
  );

  const getPlaylistOrder = useCallback(
    (id: number) => request<PlaylistOrderEntry[]>({ url: `/admin-api/station/playlist/${id}/order` }),
    [request]
  );

  const setPlaylistOrder = useCallback(
    (id: number, order: Record<number, number>) =>
      request({ method: 'PUT', url: `/admin-api/station/playlist/${id}/order`, data: { order } }),
    [request]
  );

  const clonePlaylist = useCallback(
    (id: number) =>
      request<{ id: number; name: string }>({
        method: 'POST',
        url: `/admin-api/station/playlist/${id}/clone`,
      }),
    [request]
  );

  const getMediaFile = useCallback(
    (id: string | number) => request<MediaFile>({ url: `/admin-api/station/file/${id}` }),
    [request]
  );

  const getMediaDirectories = useCallback(
    (currentDirectory = '') =>
      request<{ rows: { name: string; path: string }[] }>({
        url: '/admin-api/station/files/directories',
        params: currentDirectory ? { currentDirectory } : {},
      }),
    [request]
  );

  const setFilePlaylists = useCallback(
    (id: string | number, playlists: number[]) =>
      request({ method: 'PUT', url: `/admin-api/station/file/${id}`, data: { playlists } }),
    [request]
  );

  // ── Rotaciones de playlists ──────────────────────────────────
  const getRotations = useCallback(
    () => request<PlaylistRotation[]>({ url: '/admin-api/rotations' }),
    [request]
  );

  const getRotation = useCallback(
    (id: string) => request<PlaylistRotation>({ url: `/admin-api/rotations/${id}` }),
    [request]
  );

  const createRotation = useCallback(
    (data: Record<string, unknown>) =>
      request<PlaylistRotation>({ method: 'POST', url: '/admin-api/rotations', data }),
    [request]
  );

  const updateRotation = useCallback(
    (id: string, data: Record<string, unknown>) =>
      request<PlaylistRotation>({ method: 'PUT', url: `/admin-api/rotations/${id}`, data }),
    [request]
  );

  const deleteRotation = useCallback(
    (id: string) => request({ method: 'DELETE', url: `/admin-api/rotations/${id}` }),
    [request]
  );

  const runRotation = useCallback(
    (id: string) =>
      request<RotationRunResult>({ method: 'POST', url: `/admin-api/rotations/${id}/run` }),
    [request]
  );

  const getRotationRuns = useCallback(
    (id: string, limit = 50) =>
      request<RotationRunLog[]>({
        url: `/admin-api/rotations/${id}/runs`,
        params: { limit },
      }),
    [request]
  );

  // Reading a rotation source walks the station library, which does not fit in
  // the default request timeout on a large library.
  const ROTATION_SOURCE_TIMEOUT_MS = 120000;

  const getRotationSource = useCallback(
    (id: string) =>
      request<RotationSourcePreview>({
        url: `/admin-api/rotations/${id}/source`,
        timeout: ROTATION_SOURCE_TIMEOUT_MS,
      }),
    [request]
  );

  const alignRotation = useCallback(
    (id: string, book: string, chapter: number) =>
      request<RotationAlignResult>({
        method: 'POST',
        url: `/admin-api/rotations/${id}/align`,
        data: { book, chapter },
        timeout: ROTATION_SOURCE_TIMEOUT_MS,
      }),
    [request]
  );

  const getReadingHistory = useCallback(
    (limit = 90) =>
      request<BibleReadingHistoryEntry[]>({
        url: '/admin-api/rotations/history',
        params: { limit },
      }),
    [request]
  );

  // ── Historial de reproducción ──────────────────────────────────────────
  const getPlaybackLog = useCallback(
    (query: PlaybackLogQuery) =>
      request<PlaybackEventList>({
        url: '/admin-api/playback/log',
        params: query,
      }),
    [request]
  );

  const getPlaybackAudios = useCallback(
    (query: PlaybackAudioQuery) =>
      request<PlaybackAudioList>({
        url: '/admin-api/playback/audios',
        params: query,
      }),
    [request]
  );

  const getPlaybackFilters = useCallback(
    () =>
      request<PlaybackFilterOptions>({
        url: '/admin-api/playback/filters',
      }),
    [request]
  );

  // ── Programas ────────────────────────────────────────────────────────────
  // A long episode is re-encoded server side, so the upload cannot use the
  // default 10s timeout.
  const PROGRAM_UPLOAD_TIMEOUT_MS = 300000;

  const getPrograms = useCallback(
    () => request<{ programs: Program[] }>({ url: '/admin-api/programs' }),
    [request]
  );

  const getProgram = useCallback(
    (id: string) => request<Program>({ url: `/admin-api/programs/${id}` }),
    [request]
  );

  const createProgram = useCallback(
    (data: ProgramInput) =>
      request<Program>({ method: 'POST', url: '/admin-api/programs', data }),
    [request]
  );

  const updateProgram = useCallback(
    (id: string, data: ProgramInput) =>
      request<Program>({ method: 'PUT', url: `/admin-api/programs/${id}`, data }),
    [request]
  );

  const deleteProgram = useCallback(
    (id: string) => request<void>({ method: 'DELETE', url: `/admin-api/programs/${id}` }),
    [request]
  );

  const uploadProgramArtwork = useCallback(
    (id: string, file: File) => {
      const form = new FormData();
      form.append('image', file);
      return request<Program>({
        method: 'POST',
        url: `/admin-api/programs/${id}/artwork`,
        data: form,
      });
    },
    [request]
  );

  const clearProgramArtwork = useCallback(
    (id: string) => request<Program>({ method: 'DELETE', url: `/admin-api/programs/${id}/artwork` }),
    [request]
  );

  const uploadProgramAsset = useCallback(
    (id: string, kind: 'intro' | 'outro', file: File) => {
      const form = new FormData();
      form.append('audio', file);
      return request<Program>({
        method: 'POST',
        url: `/admin-api/programs/${id}/assets/${kind}`,
        data: form,
      });
    },
    [request]
  );

  const clearProgramAsset = useCallback(
    (id: string, kind: 'intro' | 'outro') =>
      request<Program>({ method: 'DELETE', url: `/admin-api/programs/${id}/assets/${kind}` }),
    [request]
  );

  // ── Intro y outro de los programas especiales ─────────────────────
  const getBumpers = useCallback(
    () => request<{ bumpers: PlaylistBumper[] }>({ url: '/admin-api/bumpers' }),
    [request]
  );

  const createBumper = useCallback(
    (data: { label: string; playlistId: number; glued: boolean }) =>
      request<PlaylistBumper>({ method: 'POST', url: '/admin-api/bumpers', data }),
    [request]
  );

  const updateBumper = useCallback(
    (id: string, data: { label?: string; enabled?: boolean; glued?: boolean; playlistId?: number }) =>
      request<PlaylistBumper>({ method: 'PUT', url: `/admin-api/bumpers/${id}`, data }),
    [request]
  );

  const deleteBumper = useCallback(
    (id: string) => request<void>({ method: 'DELETE', url: `/admin-api/bumpers/${id}` }),
    [request]
  );

  const uploadBumperAsset = useCallback(
    (id: string, kind: 'intro' | 'outro', file: File) => {
      const form = new FormData();
      form.append('audio', file);
      return request<PlaylistBumper>({
        method: 'POST',
        url: `/admin-api/bumpers/${id}/assets/${kind}`,
        data: form,
        // Uploading to the station library plus the reconciliation round trip is
        // well past the default request timeout.
        timeout: PROGRAM_UPLOAD_TIMEOUT_MS,
      });
    },
    [request]
  );

  const clearBumperAsset = useCallback(
    (id: string, kind: 'intro' | 'outro') =>
      request<PlaylistBumper>({ method: 'DELETE', url: `/admin-api/bumpers/${id}/assets/${kind}` }),
    [request]
  );

  const reconcileBumper = useCallback(
    (id: string) =>
      request<{ result: BumperReconcileResult }>({
        method: 'POST',
        url: `/admin-api/bumpers/${id}/reconcile`,
      }),
    [request]
  );

  const getProgramEpisodes = useCallback(
    (id: string, limit = 200) =>
      request<{ episodes: ProgramEpisode[] }>({
        url: `/admin-api/programs/${id}/episodes`,
        params: { limit },
      }),
    [request]
  );

  const prepareProgramEpisode = useCallback(
    (id: string, form: FormData, onProgress?: (percent: number) => void) =>
      request<ProgramEpisodeUploadResult>({
        method: 'POST',
        url: `/admin-api/programs/${id}/episodes/prepare`,
        data: form,
        timeout: PROGRAM_UPLOAD_TIMEOUT_MS,
        onUploadProgress: (event) => {
          if (!onProgress || !event.total) return;
          onProgress(Math.round((event.loaded * 100) / event.total));
        },
      }),
    [request]
  );

  const publishProgramEpisode = useCallback(
    (episodeId: string, payload: { dayIndex?: number; startTime?: string } = {}) =>
      request<ProgramEpisode>({
        method: 'POST',
        url: `/admin-api/programs/episodes/${episodeId}/publish`,
        data: payload,
        timeout: PROGRAM_UPLOAD_TIMEOUT_MS,
      }),
    [request]
  );

  /**
   * Downloads the composed episode as an object URL.
   *
   * The `<audio>` element cannot send the Authorization header, so the file is
   * fetched with axios instead of streaming through the route. A long episode is
   * a full-size download, which is why the route only serves drafts.
   */
  const fetchProgramEpisodePreview = useCallback(
    async (episodeId: string): Promise<string> => {
      const response = await axios.get<Blob>(
        `${API_BASE_URL}/admin-api/programs/episodes/${episodeId}/preview`,
        {
          headers: { Authorization: `Bearer ${token}` },
          responseType: 'blob',
          timeout: PROGRAM_UPLOAD_TIMEOUT_MS,
        }
      );
      return URL.createObjectURL(response.data);
    },
    [token]
  );

  const markProgramEpisodePlayed = useCallback(
    (episodeId: string) =>
      request<ProgramEpisode>({
        method: 'POST',
        url: `/admin-api/programs/episodes/${episodeId}/played`,
      }),
    [request]
  );

  const requeueProgramEpisode = useCallback(
    (episodeId: string) =>
      request<ProgramEpisode>({
        method: 'POST',
        url: `/admin-api/programs/episodes/${episodeId}/queued`,
      }),
    [request]
  );

  const deleteProgramEpisode = useCallback(
    (episodeId: string, keepFile = false) =>
      request<void>({
        method: 'DELETE',
        url: `/admin-api/programs/episodes/${episodeId}`,
        params: keepFile ? { keepFile: 'true' } : undefined,
      }),
    [request]
  );

  const getProgramSchedule = useCallback(
    (id: string) =>
      request<{ windows: ProgramStreamWindow[] }>({ url: `/admin-api/programs/${id}/schedule` }),
    [request]
  );

  const getProgramSlot = useCallback(
    (id: string, durationSec: number) =>
      request<{ slot: ProgramSlotSuggestion }>({
        url: `/admin-api/programs/${id}/slot`,
        params: { durationSec },
      }),
    [request]
  );

  const checkProgramSlot = useCallback(
    (id: string, payload: { dayIndex: number; startTime: string; durationSec: number }) =>
      request<{ available: boolean; startTime: string; endTime: string }>({
        method: 'POST',
        url: `/admin-api/programs/${id}/slot/check`,
        data: payload,
      }),
    [request]
  );

  const syncProgram = useCallback(
    (id: string) =>
      request<ProgramSyncResult>({
        method: 'POST',
        url: `/admin-api/programs/${id}/sync`,
        timeout: 30000,
      }),
    [request]
  );

  // ── Solicitudes de canciones ─────────────────────────────────
  const getPendingRequests = useCallback(
    () =>
      request<{ page: unknown; links: unknown; rows: unknown[] }>({
        url: '/admin-api/station/requests',
        params: { per_page: 50 },
      }),
    [request]
  );

  const approveRequest = useCallback(
    (id: string) =>
      request({
        method: 'DELETE',
        url: `/admin-api/station/request/${id}`,
      }),
    [request]
  );

  // ── Streamers / DJs ──────────────────────────────────────────
  const getStreamers = useCallback(
    () => request<unknown[]>({ url: '/admin-api/station/streamers' }),
    [request]
  );

  const createStreamer = useCallback(
    (data: {
      streamer_username: string;
      streamer_password: string;
      display_name: string;
      comments: string;
    }) =>
      request({
        method: 'POST',
        url: '/admin-api/station/streamers',
        data,
      }),
    [request]
  );

  const deleteStreamer = useCallback(
    (id: number) =>
      request({ method: 'DELETE', url: `/admin-api/station/streamer/${id}` }),
    [request]
  );

  // ── Programación ─────────────────────────────────────────────
  // El backend ahora enriquece /admin-api/station/schedule con el mismo
  // filtrado/categorización que /api/schedule y un rango por defecto de
  // una semana en Bogotá, por lo que no hace falta enviar `now` ni fechas
  // desde el frontend.
  const getSchedule = useCallback(() => request<unknown[]>({ url: '/admin-api/station/schedule' }), [request]);

  // ── Opiniones y sugerencias ──────────────────────────────────
  const getFeedbackMessages = useCallback(
    (params: { page?: number; limit?: number; estado?: string; categoria?: string; search?: string } = {}) =>
      request<FeedbackListResponse>({
        url: '/admin-api/feedback',
        params,
      }),
    [request]
  );

  const updateFeedbackStatus = useCallback(
    (id: string, data: FeedbackUpdatePayload) =>
      request({
        method: 'PUT',
        url: `/admin-api/feedback/${id}`,
        data,
      }),
    [request]
  );

  const markFeedbackRead = useCallback(
    (id: string) =>
      request({
        method: 'POST',
        url: `/admin-api/feedback/${id}/read`,
      }),
    [request]
  );

  const deleteFeedbackMessage = useCallback(
    (id: string) =>
      request({
        method: 'DELETE',
        url: `/admin-api/feedback/${id}`,
      }),
    [request]
  );

    // ── Peticiones de oración ──────────────────────────────────
    const getPrayerRequests = useCallback(
      (params: { page?: number; limit?: number; estado?: string; search?: string } = {}) =>
        request<PrayerListResponse>({
          url: '/api/prayer',
          params,
        }),
      [request]
    );

    const updatePrayerRequest = useCallback(
      (id: string, data: PrayerRequestUpdatePayload) =>
        request({
          method: 'PUT',
          url: `/api/prayer/${id}`,
          data,
        }),
      [request]
    );

    const markPrayerRequestRead = useCallback(
      (id: string) =>
        request({
          method: 'POST',
          url: `/api/prayer/${id}/read`,
        }),
      [request]
    );

    const deletePrayerRequest = useCallback(
      (id: string) =>
        request({
          method: 'DELETE',
          url: `/api/prayer/${id}`,
        }),
      [request]
    );

    const bulkMarkPrayerRequestsRead = useCallback(
      (ids: string[]) =>
        request<PrayerBulkResult>({
          method: 'POST',
          url: '/api/prayer/bulk/read',
          data: { ids },
        }),
      [request]
    );

    const bulkUpdatePrayerRequestStatus = useCallback(
      (ids: string[], estado: string) =>
        request<PrayerBulkResult>({
          method: 'POST',
          url: '/api/prayer/bulk/status',
          data: { ids, estado },
        }),
      [request]
    );

    const bulkDeletePrayerRequests = useCallback(
      (ids: string[]) =>
        request<PrayerBulkResult>({
          method: 'POST',
          url: '/api/prayer/bulk/delete',
          data: { ids },
        }),
      [request]
    );

    const createPrayerStreamTicket = useCallback(
      () =>
        request<{ ticket: string; expiresInMs: number }>({
          method: 'POST',
          url: '/api/prayer/events/ticket',
        }),
      [request]
    );

    // ── Media ────────────────────────────────────────────────────
    const getMedia = useCallback(
      (page = 1, perPage = 50) =>
        request<{ page: unknown; links: unknown; rows: MediaFile[] }>({
          url: '/admin-api/station/files',
          params: { per_page: perPage, page },
        }),
      [request]
    );

  const createPlaylist = useCallback(
    (data: {
      name: string;
      type: string;
      is_enabled: boolean;
      include_in_requests: boolean;
      order: string;
    }) =>
      request({
        method: 'POST',
        url: '/admin-api/station/playlists',
        data,
      }),
    [request]
  );

  // ── Categorías de programación ──────────────────────────────
  const getScheduleCategories = useCallback(
    () => request<ScheduleCategory[]>({ url: '/admin-api/schedule-categories' }),
    [request]
  );

  const createScheduleCategory = useCallback(
    (data: Partial<ScheduleCategory>) =>
      request<ScheduleCategory>({
        method: 'POST',
        url: '/admin-api/schedule-categories',
        data,
      }),
    [request]
  );

  const updateScheduleCategory = useCallback(
    (id: string, data: Partial<ScheduleCategory>) =>
      request<ScheduleCategory>({
        method: 'PUT',
        url: `/admin-api/schedule-categories/${id}`,
        data,
      }),
    [request]
  );

  const deleteScheduleCategory = useCallback(
    (id: string) =>
      request({
        method: 'DELETE',
        url: `/admin-api/schedule-categories/${id}`,
      }),
    [request]
  );

  // ── Programas notificables (app móvil) ─────────────────────
  const getNotificationPrograms = useCallback(
    () => request<NotificationProgram[]>({ url: '/admin-api/notification-programs' }),
    [request]
  );

  const syncNotificationPrograms = useCallback(
    () =>
      request<{ ok: boolean; titles: number }>({
        method: 'POST',
        url: '/admin-api/notification-programs/sync',
        timeout: 30000,
      }),
    [request]
  );

  const updateNotificationProgram = useCallback(
    (id: string, data: { notifiable?: boolean; isDefault?: boolean }) =>
      request<NotificationProgram>({
        method: 'PUT',
        url: `/admin-api/notification-programs/${id}`,
        data,
      }),
    [request]
  );

  // ── Locutor (TTS) ──────────────────────────────────────────
  const getLocutorStatus = useCallback(
    () => request<LocutorStatus>({ url: '/admin-api/locutor/status' }),
    [request]
  );

  // Synthesizes a real phrase through the voice chain, so the panel can tell
  // which engine actually answered and refresh the credit balance. It spends
  // credits on the external provider, so it stays an explicit action.
  const testLocutorTts = useCallback(
    () =>
      request<{
        provider: TtsProviderId;
        voice: string;
        message: string;
        durationMs: number;
        fileSizeBytes: number;
        balance: TtsBalance;
      }>({ url: '/admin-api/locutor/test-tts', timeout: 60000 }),
    [request]
  );

  const getLocutorTemplates = useCallback(
    () => request<LocutorTemplate[]>({ url: '/admin-api/locutor/templates' }),
    [request]
  );

  const saveLocutorTemplate = useCallback(
    (data: LocutorTemplateInput, id?: string) => {
      const body = {
        type: data.type,
        name: data.name,
        text_template: data.textTemplate,
        voice: data.voice,
        speed: data.speed,
        active: data.active,
      };
      return request({
        method: id ? 'PUT' : 'POST',
        url: id ? `/admin-api/locutor/templates/${id}` : '/admin-api/locutor/templates',
        data: body,
      });
    },
    [request]
  );

  const deleteLocutorTemplate = useCallback(
    (id: string) =>
      request({ method: 'DELETE', url: `/admin-api/locutor/templates/${id}` }),
    [request]
  );

  const getLocutorAudios = useCallback(
    () => request<LocutorAudio[]>({ url: '/admin-api/locutor/audios' }),
    [request]
  );

  const deleteLocutorAudio = useCallback(
    (id: string) =>
      request({ method: 'DELETE', url: `/admin-api/locutor/audios/${id}` }),
    [request]
  );

  const bulkDeleteLocutorAudios = useCallback(
    (ids: string[]) =>
      request<LocutorBulkDeleteResult>({
        method: 'POST',
        url: '/admin-api/locutor/audios/bulk/delete',
        data: { ids },
      }),
    [request]
  );

  // Full purge of the old bank: rows, local files, the AzuraCast uploads and the
  // orphan playlist. Slower than a delete because it walks the library.
  const purgeAudioBank = useCallback(
    () =>
      request<AudioBankPurgeResult>({
        method: 'POST',
        url: '/admin-api/locutor/audios/purge',
        timeout: 120000,
      }),
    [request]
  );

  const generateLocutorAudio = useCallback(
    (templateId: string) =>
      request({
        method: 'POST',
        url: `/admin-api/locutor/audios/generate/${templateId}`,
        data: { variables: {} },
      }),
    [request]
  );

  const previewLocutorTemplate = useCallback(
    (payload: { textTemplate?: string; templateId?: string }) =>
      request<{ samples: LocutorTemplatePreviewSample[] }>({
        method: 'POST',
        url: '/admin-api/locutor/templates/preview',
        data: {
          text_template: payload.textTemplate,
          template_id: payload.templateId,
        },
      }),
    [request]
  );

  // ── Avisos de hora ─────────────────────────────────────────
  const ANNOUNCEMENT_BASE = '/admin-api/locutor/announcement';

  const getAnnouncementSettings = useCallback(
    () => request<LocutorAnnouncementSettings>({ url: `${ANNOUNCEMENT_BASE}/settings` }),
    [request]
  );

  const updateAnnouncementSettings = useCallback(
    (patch: LocutorAnnouncementSettingsPatch) =>
      request<LocutorAnnouncementSettings>({
        method: 'PUT',
        url: `${ANNOUNCEMENT_BASE}/settings`,
        data: patch,
      }),
    [request]
  );

  const getAnnouncementLiveState = useCallback(
    () => request<LocutorLiveState>({ url: `${ANNOUNCEMENT_BASE}/live-state` }),
    [request]
  );

  const getAnnouncementDayAnalysis = useCallback(
    () => request<LocutorDayAnalysis>({ url: `${ANNOUNCEMENT_BASE}/day-analysis` }),
    [request]
  );

  const getAnnouncementPlanPreview = useCallback(
    () => request<LocutorPlanPreview>({ url: `${ANNOUNCEMENT_BASE}/plan/preview` }),
    [request]
  );

  const getAnnouncementSlots = useCallback(
    (date?: string) =>
      request<{ dayKey: string; slots: LocutorPersistedSlot[] }>({
        url: `${ANNOUNCEMENT_BASE}/plan/slots${date ? `?date=${date}` : ''}`,
      }),
    [request]
  );

  const getAnnouncementRunLog = useCallback(
    (limit = 60) =>
      request<LocutorRunLogEntry[]>({ url: `${ANNOUNCEMENT_BASE}/run-log?limit=${limit}` }),
    [request]
  );

  const rebuildAnnouncementPlan = useCallback(
    () =>
      request<{ persisted: number; registered: number }>({
        method: 'POST',
        url: `${ANNOUNCEMENT_BASE}/plan/rebuild`,
      }),
    [request]
  );

  const toggleAnnouncements = useCallback(
    () =>
      request<LocutorAnnouncementSettings>({
        method: 'POST',
        url: `${ANNOUNCEMENT_BASE}/toggle`,
      }),
    [request]
  );

  // ── Dispositivos y notificaciones ─────────────────────────────
  const getDevices = useCallback(
    (params: { page?: number; limit?: number; program?: string; zone?: string } = {}) =>
      request<AdminDeviceList>({ url: '/admin-api/devices', params }),
    [request]
  );

  const getDeviceZones = useCallback(
    () => request<DeviceZoneList>({ url: '/admin-api/devices/zones' }),
    [request]
  );

  const assignDeviceZone = useCallback(
    (deviceId: string, zoneId: string | null) =>
      request({ method: 'PUT', url: `/admin-api/devices/${deviceId}/zone`, data: { zoneId } }),
    [request]
  );

  const previewPushCampaign = useCallback(
    (input: PushCampaignInput) =>
      request<{ targeted: number }>({
        method: 'POST',
        url: '/admin-api/devices/preview-notification',
        data: input,
      }),
    [request]
  );

  const sendPushCampaign = useCallback(
    (input: PushCampaignInput) =>
      request<PushCampaignResult>({
        method: 'POST',
        url: '/admin-api/devices/send-notification',
        data: input,
        timeout: 60000,
      }),
    [request]
  );

  const getPushNotificationLogs = useCallback(
    (params: { page?: number; limit?: number } = {}) =>
      request<PushNotificationLogList>({ url: '/admin-api/devices/notification-logs', params }),
    [request]
  );

  const getNotificationStats = useCallback(
    () => request<NotificationStats>({ url: '/admin-api/devices/notifications-stats' }),
    [request]
  );

  const getZoneRecalcStats = useCallback(
    () => request<ZoneRecalcStats>({ url: '/admin-api/devices/recalc-stats' }),
    [request]
  );

  const recalcZones = useCallback(
    (input: ZoneRecalcInput) =>
      request<ZoneRecalcResult>({
        method: 'POST',
        url: '/admin-api/devices/recalc-zones',
        data: input,
        timeout: 120000,
      }),
    [request]
  );

  // ── Avisos in-app ───────────────────────────────────────────────
  const getNotices = useCallback(
    (params: { page?: number; limit?: number } = {}) =>
      request<AppNoticeList>({ url: '/admin-api/notices', params }),
    [request]
  );
  const createNotice = useCallback(
    (data: AppNoticeInput) => request<AppNotice>({ method: 'POST', url: '/admin-api/notices', data }),
    [request]
  );
  const updateNotice = useCallback(
    (id: string, data: AppNoticeInput) => request<AppNotice>({ method: 'PUT', url: `/admin-api/notices/${id}`, data }),
    [request]
  );
  const deleteNotice = useCallback(
    (id: string) => request({ method: 'DELETE', url: `/admin-api/notices/${id}` }),
    [request]
  );
  const previewNoticeAudience = useCallback(
    (data: Partial<AppNoticeInput>) => request<{ targeted: number }>({ method: 'POST', url: '/admin-api/notices/preview', data }),
    [request]
  );

  const getNoticeImages = useCallback(
    (params: { page?: number; limit?: number } = {}) =>
      request<NoticeImageList>({ url: '/admin-api/notices/images', params }),
    [request]
  );
  const uploadNoticeImage = useCallback(
    (file: File) => {
      const fd = new FormData();
      fd.append('image', file);
      return request<NoticeImage>({ method: 'POST', url: '/admin-api/notices/images', data: fd, timeout: 60000 });
    },
    [request]
  );
  const deleteNoticeImage = useCallback(
    (id: string) => request({ method: 'DELETE', url: `/admin-api/notices/images/${id}` }),
    [request]
  );

  const getNoticeVideos = useCallback(
    (params: { page?: number; limit?: number } = {}) =>
      request<NoticeVideoList>({ url: '/admin-api/notices/videos', params }),
    [request]
  );
  const uploadNoticeVideo = useCallback(
    (file: File) => {
      const fd = new FormData();
      fd.append('video', file);
      // 5 min: large file upload + ffmpeg transcode (720p) can take >2 min on slow CPU
      return request<NoticeVideo>({ method: 'POST', url: '/admin-api/notices/videos', data: fd, timeout: 300000 });
    },
    [request]
  );
  const deleteNoticeVideo = useCallback(
    (id: string) => request({ method: 'DELETE', url: `/admin-api/notices/videos/${id}` }),
    [request]
  );

  // ── Workers y YouTube ─────────────────────────────────────────
  const getWorkers = useCallback(
    () => request<WorkerNodeInfo[]>({ url: '/admin-api/workers/workers' }),
    [request]
  );

  const getWorkerJobs = useCallback(
    () => request<WorkerJob[]>({ url: '/admin-api/workers/jobs' }),
    [request]
  );

  const getWorkerCredentials = useCallback(
    (signal?: AbortSignal) => request<WorkerCredentialsOverview>({ url: '/admin-api/workers/credentials', signal }),
    [request]
  );

  const issueWorkerCredential = useCallback(
    (workerId: string) => request<IssuedWorkerCredential>({
      method: 'POST', url: '/admin-api/workers/credentials', data: { workerId },
    }),
    [request]
  );

  const rotateWorkerCredential = useCallback(
    ({ workerId, revision }: WorkerCredentialInfo) => request<IssuedWorkerCredential>({
      method: 'POST', url: `/admin-api/workers/credentials/${encodeURIComponent(workerId)}/rotate`, data: { revision },
    }),
    [request]
  );

  const removeWorkerCredentialAccess = useCallback(
    ({ workerId, revision }: WorkerCredentialInfo, action: 'revoke' | 'retire-previous') =>
      request<WorkerCredentialInfo>({
        method: 'POST', url: `/admin-api/workers/credentials/${encodeURIComponent(workerId)}/${action}`, data: { revision },
      }),
    [request]
  );

  // ── Canales de YouTube ────────────────────────────────────────────────────────
  const getYoutubeChannels = useCallback(
    async () => (await request<YouTubeChannelListResponse>({ url: '/admin-api/youtube/channels' })).channels,
    [request]
  );

  const addYoutubeChannel = useCallback(
    (input: { channelId: string; title: string; category: YoutubeChannelCategory }) =>
      request<YouTubeChannelInfo>({
        method: 'POST',
        url: '/admin-api/youtube/channels',
        data: input,
      }),
    [request]
  );

  const removeYoutubeChannel = useCallback(
    (channelId: string) =>
      request<void>({
        method: 'DELETE',
        url: `/admin-api/youtube/channels/${encodeURIComponent(channelId)}`,
      }),
    [request]
  );

  const resubscribeYoutubeChannel = useCallback(
    (channelId: string) =>
      request<YouTubeChannelInfo>({
        method: 'POST',
        url: `/admin-api/youtube/channels/${encodeURIComponent(channelId)}/resubscribe`,
      }),
    [request]
  );

  // ── Controles de estación ─────────────────────────────────────
  const skipCurrentTrack = useCallback(
    () => request({ method: 'POST', url: '/admin-api/station/backend/skip' }),
    [request]
  );

  const restartStation = useCallback(
    () => request({ method: 'POST', url: '/admin-api/station/restart' }),
    [request]
  );

  // ── Logs · Sala de máquinas ────────────────────────────────
  const getLogSources = useCallback(
    () => request<{ sources: { id: string; label: string; shortLabel: string; description: string; health: string; lastAt: string | null; lastLevel: string | null; counts: Record<string, number>; total: number }[] }>({ url: '/admin-api/logs/sources' }),
    [request]
  );
  const getLogs = useCallback(
    (params: { source?: string; level?: string; search?: string; limit?: number; cursor?: string; order?: string } = {}) =>
      request<{ rows: { id: string; ts: string; level: string; source: string; msg: string; meta?: Record<string, unknown> }[]; nextCursor: string | null; histogram: { ts: string; count: number; errors: number }[] }>({ url: '/admin-api/logs', params }),
    [request]
  );
  const getLogsTail = useCallback(
    (params: { source?: string; since?: string; limit?: number } = {}) =>
      request<{ rows: { id: string; ts: string; level: string; source: string; msg: string; meta?: Record<string, unknown> }[] }>({ url: '/admin-api/logs/tail', params }),
    [request]
  );

  // ── Facebook Live ────────────────────────────────────────────
  const getLiveStatus = useCallback(
    () => request<{ active: boolean; url: string | null }>({ url: '/admin-api/live/status' }),
    [request]
  );

  const clearLiveStatus = useCallback(
    () => request<{ ok: boolean; cleared: boolean; message?: string }>({ method: 'POST', url: '/admin-api/live/clear' }),
    [request]
  );

  // ── Jobs del sistema ─────────────────────────────────────────
  const getSystemJobs = useCallback(
    () =>
      request<{
        jobs: {
          key: string;
          label: string;
          description: string;
          schedule: string;
          requiresConfirm: boolean;
          state: {
            status: string;
            running: boolean;
            startedAt: string | null;
            finishedAt: string | null;
            lastError: string | null;
            triggeredBy: string | null;
          };
        }[];
      }>({ url: '/admin-api/jobs' }),
    [request]
  );

  const runSystemJob = useCallback(
    (key: string) =>
      request<{ ok: boolean; key: string; status: string }>({
        method: 'POST',
        url: `/admin-api/jobs/${encodeURIComponent(key)}/run`,
        timeout: 30000,
      }),
    [request]
  );

  // ── Ajustes de la estación ──────────────────────────────────
  // The catalog is the backend's, so the panel never names a key here: the
  // response drives the form and the patch is whatever the operator changed.
  const SETTINGS_BASE = '/admin-api/settings';

  const getSettings = useCallback(
    () => request<StationSettingsResponse>({ url: SETTINGS_BASE }),
    [request]
  );

  const updateSettings = useCallback(
    (patch: Record<string, string | number | boolean | string[]>) =>
      request<StationSettingsResponse>({ method: 'PUT', url: SETTINGS_BASE, data: patch }),
    [request]
  );

  const resetSettings = useCallback(
    (keys: string[]) =>
      request<StationSettingsResponse>({ method: 'POST', url: `${SETTINGS_BASE}/reset`, data: { keys } }),
    [request]
  );

  const getSettingsChanges = useCallback(
    (limit?: number) =>
      request<StationSettingsChangesResponse>({
        url: `${SETTINGS_BASE}/changes`,
        params: limit === undefined ? undefined : { limit },
      }),
    [request]
  );

  // ── Claves de voz (tabla cifrada) ───────────────────────────
  // The panel never receives a key, only its last four characters: the value
  // stays encrypted in the database and the API answers with the masked view.
  const VOICE_KEYS_BASE = `${SETTINGS_BASE}/voice-keys`;

  const getVoiceKeys = useCallback(
    () => request<VoiceKeyOverview>({ url: VOICE_KEYS_BASE }),
    [request]
  );

  const addVoiceKey = useCallback(
    (data: { label: string; key: string }) =>
      request<VoiceKeyOverview>({ method: 'POST', url: VOICE_KEYS_BASE, data }),
    [request]
  );

  const deleteVoiceKey = useCallback(
    (id: string) =>
      request<VoiceKeyOverview>({
        method: 'DELETE',
        url: `${VOICE_KEYS_BASE}/${encodeURIComponent(id)}`,
      }),
    [request]
  );

  // Spends credits on the external provider, so it stays an explicit action and
  // gets a longer timeout than the rest of the page.
  const testVoiceKey = useCallback(
    () =>
      request<VoiceKeyTestResult>({
        method: 'POST',
        url: `${VOICE_KEYS_BASE}/test`,
        timeout: 60000,
      }),
    [request]
  );

  // ── Salud del sistema ─────────────────────────────────────
  const getHealthOverview = useCallback(
    () => request<HealthOverview>({ url: '/admin-api/health/watchdog' }),
    [request]
  );

  const runHealthCycle = useCallback(
    () =>
      request<HealthOverview>({
        method: 'POST',
        url: '/admin-api/health/watchdog/run',
        timeout: 30000,
      }),
    [request]
  );

  // ── Respaldos (solo superadmin) ─────────────────────────────
  const getBackups = useCallback(
    () => request<BackupOverview>({ url: '/admin-api/backups' }),
    [request]
  );

  const getBackupLog = useCallback(
    (lines = 200) =>
      request<{ lines: string[] }>({ url: '/admin-api/backups/log', params: { lines } }),
    [request]
  );

  const runBackup = useCallback(
    () =>
      request<{ ok: boolean; status: string }>({
        method: 'POST',
        url: '/admin-api/backups/run',
        timeout: 30000,
      }),
    [request]
  );

  const restoreStagingBackup = useCallback(
    (archive: string) =>
      request<{ status: 'restored'; archive: string }>({
        method: 'POST',
        url: '/admin-api/backups/restore',
        data: { archive },
        timeout: 130000,
      }),
    [request]
  );

  // ── Usuarios del panel (solo superadmin) ────────────────────
  const getAdminUsers = useCallback(
    () => request<{ rows: ManagedAdminUser[]; total: number }>({ url: '/admin-api/users' }),
    [request]
  );

  const createAdminUser = useCallback(
    (data: ManagedAdminUserInput) =>
      request<{ user: ManagedAdminUser }>({ method: 'POST', url: '/admin-api/users', data }),
    [request]
  );

  const updateAdminUser = useCallback(
    (id: string, data: Partial<ManagedAdminUserInput & { isActive: boolean }>) =>
      request<{ user: ManagedAdminUser }>({ method: 'PATCH', url: `/admin-api/users/${id}`, data }),
    [request]
  );

  const revokeAdminUserSessions = useCallback(
    (id: string) =>
      request<{ user: ManagedAdminUser }>({ method: 'POST', url: `/admin-api/users/${id}/revoke` }),
    [request]
  );

  const deleteAdminUser = useCallback(
    (id: string) => request<{ ok: boolean }>({ method: 'DELETE', url: `/admin-api/users/${id}` }),
    [request]
  );

  // ── DJs y transmisión en vivo ────────────────────────────
  const getDjs = useCallback(
    () =>
      request<{ streamers: DjStreamer[]; assignments: DjAssignment[] }>({
        url: '/admin-api/djs',
      }),
    [request]
  );

  const createDjAssignment = useCallback(
    (data: { streamerUsername: string; email: string; slots: LiveSlot[] }) =>
      request<{ assignment: DjAssignment }>({
        method: 'POST',
        url: '/admin-api/djs/assignments',
        data,
      }),
    [request]
  );

  const updateDjAssignment = useCallback(
    (id: string, data: { slots?: LiveSlot[]; isActive?: boolean }) =>
      request<{ assignment: DjAssignment }>({
        method: 'PATCH',
        url: `/admin-api/djs/assignments/${id}`,
        data,
      }),
    [request]
  );

  const deleteDjAssignment = useCallback(
    (id: string) => request<{ ok: boolean }>({ method: 'DELETE', url: `/admin-api/djs/assignments/${id}` }),
    [request]
  );

  const getMyLive = useCallback(
    () =>
      request<{ now: { dow: number; minutes: number }; rows: DjAssignment[] }>({
        url: '/admin-api/djs/mine',
      }),
    [request]
  );

  const getRelayStatus = useCallback(
    () => request<{ relay: LiveRelayStatus }>({ url: '/admin-api/djs/relay/status' }),
    [request]
  );

  const stopRelay = useCallback(
    () => request<{ relay: LiveRelayStatus }>({ method: 'POST', url: '/admin-api/djs/relay/stop' }),
    [request]
  );

  return {
    getStatus,
    getListeners,
    getNowPlaying,
    getListenerHistory,
    getTelemetry,
    setTelemetryErrorResolved,
    getPlaylists,
    createPlaylist,
    togglePlaylist,
    deletePlaylist,
    getPlaylistDetail,
    updatePlaylist,
    getPlaylistOrder,
    setPlaylistOrder,
    clonePlaylist,
    getMediaFile,
    setFilePlaylists,
    getMediaDirectories,
    getRotations,
    getRotation,
    createRotation,
    updateRotation,
    deleteRotation,
    runRotation,
    getRotationRuns,
    getRotationSource,
    alignRotation,
    getPrograms,
    getProgram,
    createProgram,
    updateProgram,
    deleteProgram,
    uploadProgramArtwork,
    clearProgramArtwork,
    uploadProgramAsset,
    clearProgramAsset,
    getBumpers,
    createBumper,
    updateBumper,
    deleteBumper,
    uploadBumperAsset,
    clearBumperAsset,
    reconcileBumper,
    getProgramEpisodes,
    prepareProgramEpisode,
    publishProgramEpisode,
    fetchProgramEpisodePreview,
    markProgramEpisodePlayed,
    requeueProgramEpisode,
    deleteProgramEpisode,
    getProgramSchedule,
    getProgramSlot,
    checkProgramSlot,
    syncProgram,
    getReadingHistory,
    getPlaybackLog,
    getPlaybackAudios,
    getPlaybackFilters,
    getFeedbackMessages,
    updateFeedbackStatus,
    markFeedbackRead,
    deleteFeedbackMessage,
    getPendingRequests,
    approveRequest,
    getPrayerRequests,
    updatePrayerRequest,
    markPrayerRequestRead,
    deletePrayerRequest,
    bulkMarkPrayerRequestsRead,
    bulkUpdatePrayerRequestStatus,
    bulkDeletePrayerRequests,
    createPrayerStreamTicket,
    getStreamers,
    createStreamer,
    deleteStreamer,
    getSchedule,
    getMedia,
    getScheduleCategories,
    createScheduleCategory,
    updateScheduleCategory,
    deleteScheduleCategory,
    getNotificationPrograms,
    syncNotificationPrograms,
    updateNotificationProgram,
    getLocutorStatus,
    testLocutorTts,
    getLocutorTemplates,
    saveLocutorTemplate,
    deleteLocutorTemplate,
    getLocutorAudios,
    deleteLocutorAudio,
  bulkDeleteLocutorAudios,
    purgeAudioBank,
    generateLocutorAudio,
    previewLocutorTemplate,
    getAnnouncementSettings,
    updateAnnouncementSettings,
    getAnnouncementLiveState,
    getAnnouncementDayAnalysis,
    getAnnouncementPlanPreview,
    getAnnouncementSlots,
    getAnnouncementRunLog,
    rebuildAnnouncementPlan,
    toggleAnnouncements,
    getDevices,
    getDeviceZones,
    assignDeviceZone,
    previewPushCampaign,
    sendPushCampaign,
    getPushNotificationLogs,
    getNotificationStats,
    getZoneRecalcStats,
    recalcZones,
    getNotices,
    createNotice,
    updateNotice,
    deleteNotice,
    previewNoticeAudience,
    getNoticeImages,
    uploadNoticeImage,
    deleteNoticeImage,
    getNoticeVideos,
    uploadNoticeVideo,
    deleteNoticeVideo,
    getWorkers,
    getWorkerJobs,
    getWorkerCredentials,
    issueWorkerCredential,
    rotateWorkerCredential,
    removeWorkerCredentialAccess,
    getYoutubeChannels,
    addYoutubeChannel,
    removeYoutubeChannel,
    resubscribeYoutubeChannel,
    getLogSources,
    getLogs,
    getLogsTail,
    skipCurrentTrack,
    restartStation,
    getLiveStatus,
    clearLiveStatus,
    getSystemJobs,
    runSystemJob,
    getBackups,
    getBackupLog,
    runBackup,
    restoreStagingBackup,
    getHealthOverview,
    runHealthCycle,
    getSettings,
    updateSettings,
    resetSettings,
    getSettingsChanges,
    getVoiceKeys,
    addVoiceKey,
    deleteVoiceKey,
    testVoiceKey,
    getAdminUsers,
    createAdminUser,
    updateAdminUser,
    revokeAdminUserSessions,
    deleteAdminUser,
    getDjs,
    createDjAssignment,
    updateDjAssignment,
    deleteDjAssignment,
    getMyLive,
    getRelayStatus,
    stopRelay,
    stationId,
  };
}
