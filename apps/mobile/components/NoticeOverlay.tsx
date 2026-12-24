import { useEffect, useState, useCallback } from "react";
import { View, Text, Image, Pressable, StyleSheet, Linking, Modal, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInDown, FadeOut, Easing } from "react-native-reanimated";
import { BACKEND_URL } from "@/constants/api";
import { Colors, Fonts, Spacing } from "@/constants/theme";
import { getExistingInstallation, readPushEnabled } from "@/lib/device";
import { resolveNoticeMediaUri } from "@/lib/noticeMedia";
import { InlineVideo } from "./notices/InlineVideo";
import { MobileNoticeCarousel } from "./notices/MobileNoticeCarousel";
import { getNoticeState, bumpNoticeView, dismissNotice, shouldShowNotice } from "@/lib/noticeStorage";

interface Notice {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  videoUrl: string | null;
  gallery?: Array<{ id: string; type: "image" | "video"; url: string; posterUrl: string | null }> | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  variant: string;
  displayMode?: string;
  maxDisplaysPerUser: number;
  dismissible: boolean;
  endsAt: string;
}

const ACCENT: Record<string, string> = {
  info: "#0ea5e9",
  event: "#f59e0b",
  warning: "#f97316",
  prayer: "#22c55e",
};

const VARIANT_LABEL: Record<string, string> = {
  info: "Informativo",
  event: "Evento",
  warning: "Urgente",
  prayer: "Oración",
};

function AutolinkedBody({ text }: { text: string }) {
  const URL_RE = /(https?:\/\/[^\s]+|www\.[^\s]+\.[^\s]+)/gi;
  const trailRe = /[.,;:!?)\]}]+$/;
  const parts: Array<{ text: string; href?: string; trail?: string }> = [];
  let last = 0;
  let m: RegExpExecArray | null;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text)) !== null) {
    const raw = m[0];
    const idx = m.index;
    if (idx > last) parts.push({ text: text.slice(last, idx) });
    const trailM = raw.match(trailRe);
    const trail = trailM ? trailM[0] : "";
    const clean = trail ? raw.slice(0, -trail.length) : raw;
    const href = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    parts.push({ text: clean, href, trail });
    last = idx + raw.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return (
    <Text style={mStyles.message}>
      {parts.map((p, i) =>
        p.href ? (
          <Text key={i}>
            <Text
              style={{ color: Colors.signalLight, textDecorationLine: "underline", fontWeight: "600" }}
              onPress={() => void Linking.openURL(p.href!)}
            >
              {p.text.replace(/^https?:\/\//i, "").slice(0, 44)}
              {p.text.length > 44 ? "…" : ""} ↗
            </Text>
            {p.trail ? <Text>{p.trail}</Text> : null}
          </Text>
        ) : (
          <Text key={i}>{p.text}</Text>
        ),
      )}
    </Text>
  );
}

export function NoticeOverlay() {
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState<Notice | null>(null);
  const [queue, setQueue] = useState<Notice[]>([]);
  const [viewCount, setViewCount] = useState(0);
  const [modalNotice, setModalNotice] = useState<Notice | null>(null);
  const [modalViewCount, setModalViewCount] = useState(0);

  const fetchNotices = useCallback(async () => {
    try {
      const canPersonalize = await readPushEnabled().catch(() => false);
      const installation = canPersonalize ? await getExistingInstallation() : null;
      const headers = installation
        ? { "x-device-id": installation.deviceId, "x-installation-token": installation.token }
        : undefined;
      const res = await fetch(`${BACKEND_URL}/api/notices/active`, { headers });
      if (!res.ok) return;
      const data = (await res.json()) as { notices: Notice[] };
      const eligible: Notice[] = [];
      for (const notice of data.notices) {
        if (await shouldShowNotice(notice.id, notice.maxDisplaysPerUser, notice.dismissible)) eligible.push(notice);
      }
      if (eligible.length === 0) return;

      const modals = eligible.filter((n) => (n.displayMode ?? "toast") === "modal");
      const toasts = eligible.filter((n) => (n.displayMode ?? "toast") !== "modal");

      if (modals.length > 0) {
        const firstModal = modals[0];
        setModalNotice(firstModal);
        const state = await bumpNoticeView(firstModal.id);
        setModalViewCount(state.count);
        setQueue(toasts);
        return;
      }

      // Toast-only flow
      setQueue(toasts.slice(1));
      const first = toasts[0];
      if (first) {
        setCurrent(first);
        const state = await bumpNoticeView(first.id);
        setViewCount(state.count);
      }
    } catch {
      // Ignore network errors — notices are non-critical
    }
  }, []);

  useEffect(() => {
    void fetchNotices();
  }, [fetchNotices]);

  const handleDismiss = async () => {
    if (!current) return;
    if (queue.length > 0) {
      const next = queue[0];
      setQueue((q) => q.slice(1));
      setCurrent(next);
      const state = await bumpNoticeView(next.id);
      setViewCount(state.count);
    } else {
      setCurrent(null);
    }
  };

  const handlePermanentDismiss = async () => {
    if (!current) return;
    await dismissNotice(current.id);
    if (queue.length > 0) {
      const next = queue[0];
      setQueue((q) => q.slice(1));
      setCurrent(next);
      const state = await bumpNoticeView(next.id);
      setViewCount(state.count);
    } else {
      setCurrent(null);
    }
  };

  const handleDismissModal = async () => {
    if (!modalNotice) return;
    setModalNotice(null);
    if (queue.length > 0) {
      const next = queue[0];
      setQueue((q) => q.slice(1));
      setCurrent(next);
      const state = await bumpNoticeView(next.id);
      setViewCount(state.count);
    }
  };

  const handlePermanentDismissModal = async () => {
    if (!modalNotice) return;
    await dismissNotice(modalNotice.id);
    setModalNotice(null);
    if (queue.length > 0) {
      const next = queue[0];
      setQueue((q) => q.slice(1));
      setCurrent(next);
      const state = await bumpNoticeView(next.id);
      setViewCount(state.count);
    }
  };

  const handleCta = () => {
    if (current?.ctaUrl) void Linking.openURL(current.ctaUrl);
  };

  const handleCtaModal = () => {
    if (modalNotice?.ctaUrl) void Linking.openURL(modalNotice.ctaUrl);
  };

  useEffect(() => {
    if (!current) return;
    getNoticeState(current.id)
      .then((s) => setViewCount(s.count))
      .catch(() => {});
  }, [current]);

  // Intrusive modal — centered on entry
  if (modalNotice) {
    const variantLabel = VARIANT_LABEL[modalNotice.variant] ?? "Aviso";
    const videoUri = resolveNoticeMediaUri(modalNotice.videoUrl);
    const imageUri = resolveNoticeMediaUri(modalNotice.imageUrl);
    return (
      <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent>
        <View style={mStyles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleDismissModal} />
          <Animated.View
            entering={FadeInDown.duration(300).easing(Easing.bezier(0.16, 1, 0.3, 1))}
            style={mStyles.cardWrap}
            pointerEvents="box-none"
          >
            <View style={mStyles.card}>
              {/* Console header */}
              <View style={mStyles.consoleHeader}>
                <View style={mStyles.tallyRow}>
                  <View style={mStyles.tallyDot} />
                  <Text style={mStyles.tallyText}>EN EL AIRE</Text>
                </View>
                <View style={mStyles.dialRow}>
                  <Text style={mStyles.dialText}>88</Text>
                  <View style={mStyles.dialTick} />
                  <Text style={mStyles.dialText}>96</Text>
                  <View style={mStyles.dialNeedle} />
                  <Text style={mStyles.dialText}>104</Text>
                  <Text style={mStyles.dialFm}>FM</Text>
                </View>
                <Pressable
                  onPress={handleDismissModal}
                  style={mStyles.closeBtnDark}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Cerrar aviso"
                >
                  <Ionicons name="close" size={16} color="#fff" />
                </Pressable>
              </View>

              <View style={mStyles.perforatedHeader}>
                <View style={mStyles.dotsRow}>
                  {Array.from({ length: 8 }).map((_, i) => (
                    <View key={i} style={mStyles.dot} />
                  ))}
                </View>
                <Text style={mStyles.eyebrowDark}>CINTA · {variantLabel.toUpperCase()}</Text>
              </View>

                <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: 4 }} bounces={false} showsVerticalScrollIndicator={false}>
                {modalNotice.gallery && modalNotice.gallery.length > 0 ? (
                  <MobileNoticeCarousel items={modalNotice.gallery} />
                ) : videoUri ? (
                  <View style={{ backgroundColor: Colors.backgroundAlt }}>
                    <View pointerEvents="none">
                      <InlineVideo uri={videoUri} aspectRatio={16 / 9} />
                    </View>
                  </View>
                ) : imageUri ? (
                  <View>
                    <Image source={{ uri: imageUri }} style={mStyles.image} resizeMode="contain" />
                  </View>
                ) : null}

                <View style={mStyles.body}>
                  <Text style={mStyles.variantLabel}>{variantLabel.toUpperCase()}</Text>
                  <Text style={mStyles.title}>{modalNotice.title}</Text>
                  <AutolinkedBody text={modalNotice.body} />

                  <View style={mStyles.actions}>
                    {modalNotice.ctaLabel && modalNotice.ctaUrl ? (
                      <Pressable onPress={handleCtaModal} style={mStyles.cta}>
                        <Text style={mStyles.ctaText}>{modalNotice.ctaLabel}</Text>
                        <Ionicons name="open-outline" size={14} color="#fff" />
                      </Pressable>
                    ) : null}
                    <Pressable onPress={handleDismissModal} style={mStyles.secondaryDark}>
                      <Text style={mStyles.secondaryDarkText}>Continuar escuchando</Text>
                    </Pressable>
                  </View>
                  {modalNotice.dismissible ? (
                    <Pressable onPress={handlePermanentDismissModal} style={{ marginTop: 8, alignItems: "center" }}>
                      <Text style={{ fontSize: 13, color: Colors.textMuted, textDecorationLine: "underline" }}>No volver a mostrar</Text>
                    </Pressable>
                  ) : null}

                  {modalNotice.maxDisplaysPerUser > 0 ? (
                    <Text style={mStyles.counter}>
                      {modalViewCount}/{modalNotice.maxDisplaysPerUser} vistas
                    </Text>
                  ) : null}
                </View>
              </ScrollView>
            </View>
          </Animated.View>
        </View>
      </Modal>
    );
  }

  if (!current) return null;

  const accent = ACCENT[current.variant] ?? ACCENT.info;
  const gallery = current.gallery ?? [];
  const videoUri = resolveNoticeMediaUri(current.videoUrl);
  const imageUri = resolveNoticeMediaUri(current.imageUrl);

  return (
    <Animated.View
      entering={FadeInDown.duration(280).easing(Easing.bezier(0.16, 1, 0.3, 1))}
      exiting={FadeOut.duration(180)}
      style={[styles.wrapper, { bottom: insets.bottom + Spacing.sm }]}
      pointerEvents="box-none"
    >
      <View style={styles.card}>
        <View style={[styles.accentBar, { backgroundColor: accent }]} />
        <View style={styles.perforatedHeader}>
          <View style={styles.dotsRow}>
            {Array.from({ length: 6 }).map((_, i) => (
              <View key={i} style={styles.dot} />
            ))}
          </View>
          <Text style={styles.eyebrow}>AVISO</Text>
        </View>

        {gallery.length > 0 ? (
          gallery[0].type === "video" ? (
            <InlineVideo uri={resolveNoticeMediaUri(gallery[0].url) ?? ""} posterUri={gallery[0].posterUrl ? resolveNoticeMediaUri(gallery[0].posterUrl) : null} aspectRatio={16 / 7} />
          ) : (
            <Image source={{ uri: resolveNoticeMediaUri(gallery[0].url) ?? undefined }} style={styles.image} resizeMode="cover" />
          )
        ) : videoUri ? (
          <InlineVideo uri={videoUri} aspectRatio={16 / 7} />
        ) : imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.image} resizeMode="cover" />
        ) : null}

        <View style={styles.body}>
          <Pressable
            onPress={handleDismiss}
            style={styles.closeBtn}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Cerrar aviso"
          >
            <Ionicons name="close" size={18} color={Colors.textMuted} />
          </Pressable>

          <Text style={styles.title}>{current.title}</Text>
          <Text style={[styles.message]}>
            {(() => {
              const URL_RE = /(https?:\/\/[^\s]+|www\.[^\s]+\.[^\s]+)/gi;
              const trailRe = /[.,;:!?)\]}]+$/;
              const parts: Array<{ text: string; href?: string; trail?: string }> = [];
              let last = 0;
              let m: RegExpExecArray | null;
              URL_RE.lastIndex = 0;
              while ((m = URL_RE.exec(current.body)) !== null) {
                const raw = m[0];
                const idx = m.index;
                if (idx > last) parts.push({ text: current.body.slice(last, idx) });
                const tm = raw.match(trailRe);
                const trail = tm ? tm[0] : "";
                const clean = trail ? raw.slice(0, -trail.length) : raw;
                const href = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
                parts.push({ text: clean, href, trail });
                last = idx + raw.length;
              }
              if (last < current.body.length) parts.push({ text: current.body.slice(last) });
              return (
                <Text style={styles.message}>
                  {parts.map((p, i) =>
                    p.href ? (
                      <Text key={i}>
                        <Text style={{ color: Colors.signalLight, textDecorationLine: "underline", fontWeight: "600" }} onPress={() => void Linking.openURL(p.href!)}>
                          {p.text.replace(/^https?:\/\//i, "").slice(0, 36)} ↗
                        </Text>
                        {p.trail ? p.trail : ""}
                      </Text>
                    ) : (
                      <Text key={i}>{p.text}</Text>
                    ),
                  )}
                </Text>
              );
            })()}
          </Text>

          <View style={styles.actions}>
            {current.ctaLabel && current.ctaUrl ? (
              <Pressable onPress={handleCta} style={styles.cta}>
                <Text style={styles.ctaText}>{current.ctaLabel}</Text>
                <Ionicons name="open-outline" size={14} color="#fff" />
              </Pressable>
            ) : null}
            <Pressable onPress={handleDismiss} style={styles.secondary}>
              <Text style={styles.secondaryText}>Ocultar</Text>
            </Pressable>
            {current.dismissible ? (
              <Pressable onPress={handlePermanentDismiss} style={[styles.secondary, { paddingVertical: 6 }]}>
                <Text style={[styles.secondaryText, { fontSize: 13, textDecorationLine: "underline" }]}>No volver a mostrar</Text>
              </Pressable>
            ) : null}
          </View>

          {current.maxDisplaysPerUser > 0 ? <Text style={styles.counter}>{viewCount}/{current.maxDisplaysPerUser} vistas</Text> : null}
        </View>
      </View>
    </Animated.View>
  );
}

const mStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(3,7,18,0.68)",
    justifyContent: "center",
    padding: 16,
  },
  cardWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    width: "100%",
    maxWidth: 520,
    overflow: "hidden",
    borderRadius: 20,
    backgroundColor: Colors.inkElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 16 },
    elevation: 16,
  },
  consoleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: Colors.backgroundAlt,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  tallyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  tallyDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.tally,
    shadowColor: Colors.tally,
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  tallyText: {
    color: Colors.text,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1.4,
  },
  dialRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    opacity: 0.55,
  },
  dialText: { color: Colors.textMuted, fontSize: 12, letterSpacing: 0.6 },
  dialTick: { width: 1, height: 8, backgroundColor: Colors.border },
  dialNeedle: { width: 1, height: 12, backgroundColor: Colors.signalLight, marginHorizontal: 2 },
  dialFm: { color: Colors.textMuted, fontSize: 8, fontWeight: "700", marginLeft: 2 },
  closeBtnDark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.borderGlass,
    alignItems: "center",
    justifyContent: "center",
  },
  perforatedHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: Colors.inkElevated,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  dotsRow: { flexDirection: "row", gap: 5 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: Colors.border },
  eyebrowDark: {
    marginLeft: "auto",
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 1.2,
    color: Colors.textMuted,
  },
  image: {
    width: "100%",
    maxHeight: 420,
    aspectRatio: 16 / 9,
    backgroundColor: Colors.backgroundAlt,
  },
  body: {
    padding: 18,
  },
  variantLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 1.4,
    color: Colors.textMuted,
  },
  title: {
    marginTop: 6,
    fontSize: 22,
    fontWeight: "800",
    color: Colors.text,
    lineHeight: 26,
  },
  message: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 22,
    color: Colors.textMuted,
  },
  actions: {
    flexDirection: "column",
    gap: 8,
    marginTop: 18,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: Colors.signalFill,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 999,
  },
  ctaText: { color: Colors.textOnSignal, fontSize: 14, fontWeight: "700" },
  secondaryDark: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.border,
  },
  secondaryDarkText: { fontSize: 14, fontWeight: "500", color: Colors.textSoft },
  counter: {
    marginTop: 10,
    fontSize: 13,
    color: Colors.textMuted,
    textAlign: "center",
  },
});

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 12,
    right: 12,
    // bottom comes from the safe-area inset at the call site.
    alignItems: "center",
    zIndex: 60,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    overflow: "hidden",
    borderRadius: 16,
    backgroundColor: Colors.inkElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  accentBar: {
    height: 3,
  },
  perforatedHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: Colors.inkElevated,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  dotsRow: {
    flexDirection: "row",
    gap: 5,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: Colors.border,
  },
  eyebrow: {
    marginLeft: "auto",
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 1.4,
    color: Colors.textMuted,
  },
  image: {
    width: "100%",
    aspectRatio: 16 / 7,
    backgroundColor: Colors.backgroundAlt,
  },
  body: {
    padding: 16,
    paddingRight: 40,
  },
  closeBtn: {
    position: "absolute",
    right: 8,
    top: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.borderGlass,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 17,
    fontWeight: "800",
    color: Colors.text,
    lineHeight: 22,
  },
  message: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textMuted,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.signalFill,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  ctaText: {
    color: Colors.textOnSignal,
    fontSize: 14,
    fontWeight: "600",
  },
  secondary: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  secondaryText: {
    fontSize: 13,
    fontWeight: "500",
    color: Colors.textMuted,
  },
  counter: {
    marginTop: 8,
    fontSize: 13,
    color: Colors.textMuted,
    fontFamily: Fonts.mono,
  },
});
