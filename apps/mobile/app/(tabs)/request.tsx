import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, {
  FadeInDown,
  FadeIn,
  FadeOut,
  Easing,
} from 'react-native-reanimated';
import { fetchRequestableSongs, requestSong } from '@radio/api';
import type { SongRequest } from '@radio/types';
import { BACKEND_URL } from '@/constants/api';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { tick, success } from '@/lib/haptics';
import { Durations, Easings } from '@/constants/motion';
import { formatMediaTitle } from '@/lib/formatMedia';
import { useResponsive } from '@/lib/responsive';
import { ShimmerBox } from '@/components/ui/Shimmer';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Snackbar } from '@/components/ui/Snackbar';
import { PressScale } from '@/components/ui/PressScale';

const PAGE_SIZE = 25;
const CACHE_KEY = 'requestable_songs_discovery_v1';
const CACHE_TTL_MS = 1000 * 60 * 30;
const DEBOUNCE_MS = 350;

const PLACEHOLDER = Colors.textFaint;
const ERROR_BG = Colors.tallyMuted;
const ERROR_BORDER = Colors.tallyGlow;
const ERROR_TEXT = Colors.tally;

function dedupeSongs(items: SongRequest[]) {
  const seen = new Map<string, SongRequest>();
  for (const item of items) seen.set(item.request_id, item);
  return Array.from(seen.values());
}

type SongRowProps = {
  item: SongRequest;
  isSent: boolean;
  isRequesting: boolean;
  requestPending: boolean;
  onRequest: (item: SongRequest) => void;
};

const SongRow = memo(function SongRow({
  item,
  isSent,
  isRequesting,
  requestPending,
  onRequest,
}: SongRowProps) {
  const { title, artist, isPreaching } = formatMediaTitle(
    item.song.title,
    item.song.artist,
  );

  const [btnScale, setBtnScale] = useState(1);
  useEffect(() => {
    setBtnScale(isSent ? 1.06 : 1);
  }, [isSent]);

  const { scale } = useResponsive();
  const artSize = scale(50);

  return (
    <Animated.View style={styles.row}>
      {item.song.art ? (
        <Image
          source={{ uri: item.song.art }}
          style={[styles.art, { width: artSize, height: artSize }]}
          contentFit="cover"
          recyclingKey={item.request_id}
          transition={150}
        />
      ) : (
        <View style={[styles.art, styles.artFallback, { width: artSize, height: artSize }]} />
      )}

      <View style={styles.info}>
        {isPreaching && <Text style={styles.preachingBadge}>Prédica</Text>}
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        {artist ? (
          <Text style={styles.artist} numberOfLines={1}>{artist}</Text>
        ) : null}
      </View>

      <PressScale
        onPress={() => {
          tick();
          onRequest(item);
        }}
        disabled={isSent || requestPending}
        style={[styles.btn, isSent && styles.btnSent, { transform: [{ scale: btnScale }] }]}
        accessibilityLabel={isSent ? `Pedida: ${title}` : `Pedir ${title}`}
        accessibilityState={{ disabled: isSent || requestPending, busy: isRequesting }}
      >
        {isRequesting ? (
          <ActivityIndicator size="small" color={Colors.textMuted} />
        ) : isSent ? (
          <Animated.View entering={FadeIn.duration(Durations.fast).easing(Easing.bezier(...Easings.enter))}>
            <Ionicons name="checkmark" size={16} color={Colors.success} />
          </Animated.View>
        ) : (
          <Text style={styles.btnText}>Pedir</Text>
        )}
      </PressScale>
    </Animated.View>
  );
});

export default function RequestScreen() {
  const insets = useSafeAreaInsets();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [songs, setSongs] = useState<SongRequest[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [requesting, setRequesting] = useState<string | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const requestSeq = useRef(0);
  const sendingRequest = useRef(false);

  const sentSet = useMemo(() => new Set(sent), [sent]);
  const normalizedQuery = debouncedQuery.trim();

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query]);

  const loadPage = useCallback(
    async ({
      pageToLoad,
      search,
      reset = false,
      refresh = false,
    }: {
      pageToLoad: number;
      search: string;
      reset?: boolean;
      refresh?: boolean;
    }) => {
      const seq = ++requestSeq.current;

      try {
        if (refresh) {
          setRefreshing(true);
        } else if (reset) {
          setSongs([]);
          setPage(1);
          setHasMore(true);
          setIsInitialLoading(true);
        } else {
          setIsLoadingMore(true);
        }
        setLoadFailed(false);

        const isFirstPageWithoutSearch = pageToLoad === 1 && !search;

        if (isFirstPageWithoutSearch && !refresh) {
          const cached = await AsyncStorage.getItem(CACHE_KEY).then((raw) =>
            raw ? JSON.parse(raw) as { songs: SongRequest[]; timestamp: number } : null
          ).catch(() => null);
          if (cached && Array.isArray(cached.songs) && Date.now() - cached.timestamp < CACHE_TTL_MS) {
            if (seq === requestSeq.current) {
              setSongs(cached.songs);
              setPage(1);
              setHasMore(cached.songs.length === PAGE_SIZE);
            }
            return;
          }
        }

        const result = await fetchRequestableSongs(BACKEND_URL, {
          page: pageToLoad,
          perPage: PAGE_SIZE,
          search,
          sort: search ? undefined : 'discovery',
        });

        const safe = Array.isArray(result) ? result : [];
        if (seq !== requestSeq.current) return;

        setSongs(prev => {
          const merged = reset || refresh ? safe : [...prev, ...safe];
          return dedupeSongs(merged);
        });
        setPage(pageToLoad);
        setHasMore(safe.length === PAGE_SIZE);

        if (isFirstPageWithoutSearch) {
          void AsyncStorage.setItem(
            CACHE_KEY,
            JSON.stringify({
              songs: safe,
              timestamp: Date.now(),
            }),
          ).catch(() => {});
        }
      } catch {
        if (seq === requestSeq.current) {
          if (!refresh) setHasMore(false);
          setLoadFailed(true);
        }
      } finally {
        if (seq === requestSeq.current) {
          setIsInitialLoading(false);
          setIsLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    loadPage({
      pageToLoad: 1,
      search: normalizedQuery,
      reset: true,
    });
  }, [normalizedQuery, loadPage]);

  const handleLoadMore = useCallback(() => {
    if (isInitialLoading || isLoadingMore || refreshing || loadFailed || !hasMore) return;

    loadPage({
      pageToLoad: page + 1,
      search: normalizedQuery,
      reset: false,
    });
  }, [isInitialLoading, isLoadingMore, refreshing, loadFailed, hasMore, loadPage, page, normalizedQuery]);

  const handleRefresh = useCallback(() => {
    void loadPage({ pageToLoad: 1, search: normalizedQuery, refresh: true });
  }, [loadPage, normalizedQuery]);

  const handleRetry = useCallback(() => {
    loadPage({
      pageToLoad: 1,
      search: normalizedQuery,
      refresh: true,
    });
  }, [loadPage, normalizedQuery]);

  const handleRequest = useCallback(
    async (item: SongRequest) => {
      if (sendingRequest.current) return;
      sendingRequest.current = true;
      setRequesting(item.request_id);
      setRequestError(null);
      const { title } = formatMediaTitle(item.song.title, item.song.artist);

      try {
        const result = await requestSong(BACKEND_URL, item.request_id);

        if (result.success) {
          setSent(prev =>
            prev.includes(item.request_id) ? prev : [...prev, item.request_id],
          );
          success();
          setSnackbar(`Solicitud aceptada. «${title}» se añadió a la cola.`);
        } else {
          setRequestError(result.errorMessage);
        }
      } finally {
        sendingRequest.current = false;
        setRequesting(null);
      }
    },
    [],
  );

  useEffect(() => {
    if (!requestError) return;
    const timer = setTimeout(() => setRequestError(null), 6000);
    return () => clearTimeout(timer);
  }, [requestError]);

  return (
    <View style={styles.container}>
      <LinearGradient
          colors={[Colors.ink, Colors.inkSoft, Colors.ink]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Animated.View
        entering={FadeInDown.duration(280).easing(Easing.bezier(0.16, 1, 0.3, 1))}
        style={{ paddingTop: insets.top + 20 }}
      >
        <View style={styles.headerWrap}>
          <ScreenHeader
            title="Solicitar canción"
            subtitle="Busca entre nuestra discografía y pide la canción que quieras escuchar"
          />
        </View>
      </Animated.View>

      <Animated.View
        entering={FadeInDown.delay(60).duration(260).easing(Easing.bezier(0.16, 1, 0.3, 1))}
        style={styles.searchWrapper}
      >
          <Ionicons name="search" size={16} color={Colors.textAltFaint} style={styles.searchIcon} />
        <TextInput
          style={styles.search}
          placeholder="Buscar canción o artista…"
              placeholderTextColor={PLACEHOLDER}
          keyboardAppearance="dark"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {query.length > 0 && (
          <TouchableOpacity
            onPress={() => setQuery('')}
            activeOpacity={0.7}
            hitSlop={14}
            accessibilityLabel="Limpiar búsqueda"
          >
            <Ionicons name="close-circle" size={16} color={Colors.textAltFaint} />
          </TouchableOpacity>
        )}
      </Animated.View>

      {loadFailed && !isInitialLoading && (
        <View style={styles.loadFailBanner}>
          <Ionicons name="cloud-offline-outline" size={16} color={ERROR_TEXT} />
          <Text style={styles.loadFailText}>No pudimos cargar el catálogo.</Text>
          <TouchableOpacity
            onPress={handleRetry}
            style={styles.loadFailRetry}
            activeOpacity={0.8}
            accessibilityLabel="Reintentar carga del catálogo"
          >
            <Text style={styles.loadFailRetryText}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlashList style={{ flex: 1 }}
        data={songs}
        keyExtractor={(item) => item.request_id}
        renderItem={({ item }) => (
          <SongRow
            item={item}
            isSent={sentSet.has(item.request_id)}
            isRequesting={requesting === item.request_id}
            requestPending={requesting !== null}
            onRequest={handleRequest}
          />
        )}
        ListHeaderComponent={!normalizedQuery && songs.length > 0
          ? <Text style={styles.libraryHeading}>Explora canciones</Text>
          : null}
        ListEmptyComponent={
          isInitialLoading ? (
            <View style={{ paddingTop: 32, gap: 12 }}>
              {[0,1,2].map((i)=>(
                <Animated.View key={i} entering={FadeInDown.delay(i * 50).duration(260).easing(Easing.bezier(0.16, 1, 0.3, 1))} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <ShimmerBox style={{ width: 50, height: 50, borderRadius: 10 }} borderRadius={10} />
                  <View style={{ flex: 1, gap: 6 }}><ShimmerBox style={{ height: 12, width: '62%' }} borderRadius={6} /><ShimmerBox style={{ height: 8, width: 90 }} borderRadius={4} /></View>
                  <ShimmerBox style={{ width: 56, height: 32 }} borderRadius={10} />
                </Animated.View>
              ))}
              <ActivityIndicator size="small" color={Colors.signalLight} style={{ marginTop: 12 }} />
            </View>
          ) : (
            <View style={styles.emptyState}>
              <View style={styles.emptyIconWrap}>
                <Ionicons
                  name={normalizedQuery ? 'search-outline' : 'musical-notes-outline'}
                  size={26}
                  color={Colors.textFaint}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {normalizedQuery ? 'Sin coincidencias' : 'Aún no hay canciones para pedir'}
              </Text>
              <Text style={styles.emptyDesc}>
                {normalizedQuery
                  ? `No encontramos nada para “${normalizedQuery}”. Revisa la escritura o prueba con el artista.`
                  : 'Vuelve a intentarlo en un rato o revisa tu conexión.'}
              </Text>
              {normalizedQuery ? (
                <TouchableOpacity
                  onPress={() => setQuery('')}
                  style={styles.emptyAction}
                  activeOpacity={0.8}
                  accessibilityLabel="Limpiar búsqueda"
                >
                  <Text style={styles.emptyActionText}>Limpiar búsqueda</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )
        }
        ListFooterComponent={
          isLoadingMore ? (
            <ActivityIndicator style={{ marginVertical: 16 }} color={Colors.signal} />
          ) : null
        }
        contentContainerStyle={[
          styles.list,
          { paddingBottom: 16 },
        ]}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        showsVerticalScrollIndicator={false}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.6}
      />

      {requestError && (
        <Animated.View
          entering={FadeInDown.duration(260).easing(Easing.bezier(0.16, 1, 0.3, 1))}
          exiting={FadeOut.duration(180).easing(Easing.bezier(0.4, 0, 1, 1))}
          style={[styles.errorBanner, { bottom: 12 }]}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Ionicons name="alert-circle" size={16} color={ERROR_TEXT} />
          <Text style={styles.errorBannerText}>{requestError}</Text>
        </Animated.View>
      )}

      <Snackbar
        message={snackbar}
        onHide={() => setSnackbar(null)}
        bottom={12}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  libraryHeading: { ...Typography.sectionTitle, color: Colors.text, marginBottom: Spacing.sm },
  container: { flex: 1, backgroundColor: Colors.backgroundAlt },
  headerWrap: { paddingHorizontal: 20, marginBottom: 14 },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: Colors.surfaceSoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    gap: 8,
  },
  searchIcon: { flexShrink: 0 },
  loadFailBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: ERROR_BG,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ERROR_BORDER,
  },
  loadFailText: { ...Typography.body, color: ERROR_TEXT, fontSize: 13, flex: 1 },
  loadFailRetry: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  loadFailRetryText: { ...Typography.captionStrong, color: ERROR_TEXT, fontSize: 13 },
  search: {
    ...Typography.body,
    flex: 1,
    color: Colors.textSoft,
    padding: 0,
  },
  list: { paddingHorizontal: 16 },
  emptyState: {
    alignItems: 'center',
    marginTop: 40,
    marginHorizontal: 20,
    padding: 32,
    backgroundColor: Colors.surfaceDim,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.surfaceFaint,
    gap: 4,
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: Colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { ...Typography.bodyStrong, color: Colors.textSoft, fontSize: 15 },
  emptyDesc: {
    ...Typography.body,
    color: Colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 4,
  },
  emptyAction: {
    marginTop: 16,
    backgroundColor: Colors.signalMuted,
    borderWidth: 1,
    borderColor: Colors.signalGlow,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    minHeight: 48,
    justifyContent: 'center',
  },
  emptyActionText: { ...Typography.captionStrong, color: Colors.signal, fontSize: 13 },
  separator: { height: 1, backgroundColor: Colors.surfaceFaint, marginLeft: 66 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12 },
  art: { borderRadius: 10 },
  artFallback: { backgroundColor: Colors.surfaceSoft },
  info: { flex: 1 },
  preachingBadge: {
    ...Typography.captionStrong,
    color: Colors.signal,
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  title: { ...Typography.bodyStrong, color: Colors.textSoft },
  artist: { ...Typography.caption, color: Colors.textMuted, marginTop: 3 },
  btn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    paddingHorizontal: 14,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 10,
    minWidth: 64,
    alignItems: 'center',
  },
  btnSent: {
    backgroundColor: Colors.successMuted,
    borderColor: Colors.success,
  },
  btnText: { ...Typography.captionStrong, color: Colors.textMuted },
  errorBanner: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: ERROR_BG,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: ERROR_BORDER,
  },
  errorBannerText: {
    ...Typography.body,
    color: ERROR_TEXT,
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
});
