import { useEffect, useState, useCallback } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Megaphone, Plus, Trash2, Pencil, RefreshCw, Users, Layers, Clock3, Film } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AdminPagination } from "@/components/ui-custom/AdminPagination";
import { ConfirmDialog } from "@/components/ui-custom/ConfirmDialog";
import { toast } from "sonner";
import { useAdminApi } from "@/hooks/useAdminApi";
import { formatDateTime } from "@/lib/format";
import { resolveNoticeMediaSrc } from "@/lib/noticeMedia";
import { NoticeFormDialog } from "@/components/admin/notices/NoticeFormDialog";
import { AUDIENCE_LABELS, VARIANT_CFG, getNoticeStatus } from "@/components/admin/notices/noticeConfig";
import type { AppNotice } from "@radio/types";

export default function AdminNotices() {
  const { getNotices, deleteNotice, getDeviceZones } = useAdminApi();
  const shouldReduceMotion = useReducedMotion();

  const [rows, setRows] = useState<AppNotice[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [zones, setZones] = useState<string[]>([]);
  const [editing, setEditing] = useState<AppNotice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppNotice | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getNotices({ page, limit: 12 });
      setRows(res.rows);
      setFailed(false);
      setTotalPages(Math.max(1, res.totalPages));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [getNotices, page]);

  // Fetch on mount and whenever the loader identity changes; the `.then` chain
  // is the deliberate choice recorded in docs/frontend-context.md.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    getDeviceZones()
      .then((r) => {
        if (!cancelled) setZones(r.zones);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getDeviceZones]);

  const openCreate = () => {
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (notice: AppNotice) => {
    setEditing(notice);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
  };

  const handleSaved = () => {
    void load();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteNotice(deleteTarget.id);
      toast.success("Aviso eliminado");
      setDeleteTarget(null);
      void load();
    } catch {
      toast.error("No se pudo eliminar");
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Avisos para oyentes</h1>
          <p className="mt-1 text-sm text-muted-foreground">Programa avisos para la web y la app por fecha, frecuencia y zona.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={loading ? "motion-safe:animate-spin" : ""} />{failed ? "Reintentar" : "Actualizar"}
          </Button>
          <Button size="sm" onClick={openCreate}><Plus />Nuevo aviso</Button>
        </div>
      </header>
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border bg-sunken/30 py-3">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-faint" />
            <CardTitle className="text-sm">Tablón</CardTitle>
            <span className="ml-auto font-mono text-xs text-faint">{failed ? "" : loading ? "Cargando…" : `${rows.length} en esta página`}</span>
          </div>
        </CardHeader>
        <CardContent className="p-3 sm:p-4">
          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-44 animate-pulse rounded-xl bg-sunken" />
              ))}
            </div>
          ) : failed ? (
            <p className="py-6 text-center text-sm text-destructive" role="alert">No se pudo cargar el tablón. Pulsa Reintentar.</p>
          ) : rows.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm text-muted-foreground">Todavía no hay avisos. Usa Nuevo aviso para publicar el primero.</p>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <AnimatePresence initial={false}>
                  {rows.map((notice, idx) => {
                    const status = getNoticeStatus(notice);
                    const cfg = VARIANT_CFG[notice.variant];
                    const mode = (notice as unknown as { displayMode?: string }).displayMode ?? "toast";
                    const gallery: Array<{ type: string; url: string; posterUrl: string | null }> = (notice as unknown as { gallery?: Array<{ type: string; url: string; posterUrl: string | null }> }).gallery ?? [];
                    const hasGallery = gallery.length > 0;
                    const video = (notice as unknown as { videoUrl?: string | null }).videoUrl ?? null;
                    return (
                      <motion.div
                        key={notice.id}
                        layout={!shouldReduceMotion}
                        initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ delay: Math.min(idx * 0.03, 0.12) }}
                        className={`group relative flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground border-border`}
                      >
                        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-sunken/40 px-3 py-2">
                          <span className={`h-2 w-2 rounded-full ${cfg.dot}`} aria-hidden />
                          <span className="font-mono text-[10px] uppercase tracking-widest text-faint">{cfg.label}</span>
                          <span
                            className={`inline-flex items-center rounded-full border px-1.5 py-0.5 font-mono text-[10px] ${mode === "modal" ? "border-warning/30 bg-warning/10 text-warning" : "border-border bg-card text-faint"}`}
                          >
                            {mode === "modal" ? "● Central" : "▬ Discreto"}
                          </span>
                          {hasGallery ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
                              <Film className="h-3 w-3" />
                              Carrusel · {gallery.length}
                            </span>
                          ) : video ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
                              <Film className="h-3 w-3" />
                              Video
                            </span>
                          ) : (
                            notice.imageUrl && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] text-faint">
                                <Layers className="h-3 w-3" />
                                Imagen
                              </span>
                            )
                          )}
                          <Badge variant="outline" className={`ml-auto rounded-full border text-xs ${status.tone}`}>
                            {status.label}
                          </Badge>
                        </div>
                        {hasGallery ? (
                          <div className="relative">
                            {gallery[0].type === "video" ? (
                              <video
                                src={resolveNoticeMediaSrc(gallery[0].url) ?? ""}
                                poster={gallery[0].posterUrl ? (resolveNoticeMediaSrc(gallery[0].posterUrl) ?? undefined) : undefined}
                                className="aspect-[16/8] w-full object-cover bg-black"
                                muted
                                playsInline
                                preload="metadata"
                              />
                            ) : (
                              <img src={resolveNoticeMediaSrc(gallery[0].url) ?? ""} alt="" className="aspect-[16/8] w-full object-cover" />
                            )}
                            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 font-mono text-[10px] text-white">
                              <Film className="h-3 w-3" />
                              {gallery.length} elementos
                            </span>
                            {gallery.length > 1 && (
                              <span className="absolute bottom-2 right-2 flex gap-1">
                                {gallery.slice(0, 4).map((_, i) => (
                                  <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === 0 ? "bg-white" : "bg-white/40"}`} aria-hidden />
                                ))}
                                {gallery.length > 4 && <span className="font-mono text-[10px] text-white">+{gallery.length - 4}</span>}
                              </span>
                            )}
                          </div>
                        ) : video ? (
                          <div className="relative">
                            <video src={resolveNoticeMediaSrc(video) ?? ""} className="aspect-[16/8] w-full object-cover bg-black" muted playsInline />
                            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 font-mono text-[10px] text-white">
                              <Film className="h-3 w-3" />
                              Video
                            </span>
                          </div>
                        ) : notice.imageUrl ? (
                          <img src={resolveNoticeMediaSrc(notice.imageUrl) ?? ""} alt="" className="aspect-[16/8] w-full object-cover" />
                        ) : null}
                        <div className="flex flex-1 flex-col gap-2 p-3">
                          <h3 className="line-clamp-2 font-display text-[15px] font-semibold leading-tight">
                            {notice.title}
                          </h3>
                          <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{notice.body}</p>
                          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
                            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-sunken px-2 py-0.5 font-mono text-[11px] text-faint">
                              <Users className="h-3 w-3" />
                              {AUDIENCE_LABELS[notice.audience]}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-sunken px-2 py-0.5 font-mono text-[11px] text-faint">
                              <Clock3 className="h-3 w-3" />
                              {notice.maxDisplaysPerUser === 0 ? "∞" : `${notice.maxDisplaysPerUser}×`} por usuario
                            </span>
                          </div>
                          <p className="font-mono text-[11px] text-faint">
                            {formatDateTime(notice.startsAt)} → {formatDateTime(notice.endsAt)}
                          </p>
                          <div className="flex gap-1.5 pt-1">
                            <Button variant="outline" size="sm" onClick={() => openEdit(notice)} className="h-7 flex-1 gap-1 rounded-full text-xs">
                              <Pencil className="h-3 w-3" />
                              Editar
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setDeleteTarget(notice)}
                              className="h-7 gap-1 rounded-full text-xs text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
              {totalPages > 1 && (
                <div className="pt-4">
                  <AdminPagination page={page} totalPages={totalPages} onPageChange={setPage} />
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {showForm && <NoticeFormDialog notice={editing} zones={zones} onClose={closeForm} onSaved={handleSaved} />}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="¿Eliminar aviso?"
        description={`Se eliminará "${deleteTarget?.title ?? ""}".`}
        confirmLabel="Eliminar"
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
