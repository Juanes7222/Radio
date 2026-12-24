import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { BookOpen, ChevronRight, Pause, Play, ArrowRight } from "lucide-react";
import { chapterLink, fetchBookSlugs, fetchTodayReading } from "@/lib/bible";
import { formatChapters } from "@/lib/format";
import { useGlobalAudio } from "@/hooks/useGlobalAudio";
import type { BookSlugs } from "@/config/catalog";
import type { BibleReadingToday } from "@radio/types";

type ReadingState =
  | { status: "loading" }
  | { status: "ready"; reading: BibleReadingToday["reading"]; slugs: BookSlugs }
  | { status: "error"; message: string };

function LiveRadio() {
  const { playerState, togglePlay } = useGlobalAudio();
  const { isPlaying, isLoading } = playerState;
  return (
    <section className="mt-5 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-border pt-5 sm:mt-8 sm:pt-6">
      <div>
        <h2 className="text-lg font-semibold">Escucha la radio en vivo</h2>
        <Link to="/" className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-primary">
          Ir a La Voz de la Verdad <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <button type="button" onClick={togglePlay}
        aria-label={isLoading ? "Cancelar conexión" : isPlaying ? "Pausar la radio" : "Escuchar la radio en vivo"}
        className="inline-flex items-center justify-center gap-2 rounded-lg border border-primary/60 px-5 py-2 text-sm font-semibold text-primary hover:bg-primary/10">
        {isPlaying || isLoading
          ? <Pause className="size-4 fill-current" aria-hidden />
          : <Play className="size-4 fill-current" aria-hidden />}
        {isLoading ? "Cancelar conexión" : isPlaying ? "Pausar" : "Escuchar ahora"}
      </button>
    </section>
  );
}

/**
 * The reading the station has scheduled for today.
 *
 * The content is "today" by definition, so it cannot be a generated document:
 * it is fetched at runtime and the deploy has nothing to do with it. The
 * chapters link to the generated chapter pages, which are the ones that rank.
 */
export function ReadingTodayPage() {
  const [state, setState] = useState<ReadingState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    fetchTodayReading()
      .then(async (payload) => {
        const chapters = payload.reading?.chapters ?? [];
        // The links to the chapter pages need the slugs the build published.
        // Without that map the chapters are rendered without a link, which is
        // better than a link to a page that was never built.
        const slugs = chapters.length > 0 ? await fetchBookSlugs() : {};
        if (cancelled) return;
        setState({ status: "ready", reading: payload.reading, slugs });
      })
      .catch(() => {
        if (cancelled) return;
        setState({
          status: "error",
          message: "Comprueba tu conexión y vuelve a intentarlo.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((previous) => previous + 1);
  }, []);

  const reading = state.status === "ready" ? state.reading : null;
  const slugs = state.status === "ready" ? state.slugs : {};
  const chapters = reading?.chapters ?? [];

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-6 [overflow-wrap:anywhere] sm:px-8 sm:py-12">
      <header className="border-b border-border pb-5 sm:pb-6">
        <h1 className="fluid-title">Lectura bíblica de hoy</h1>
        <p className="mt-3 max-w-prose leading-relaxed text-muted-foreground">
          Sigue la lectura de La Voz de la Verdad, capítulo a capítulo.
        </p>
      </header>
      <section aria-label="Lectura del día" className="mt-5 sm:mt-10">
        {state.status === "loading" ? (
          <div role="status" className="animate-pulse space-y-4">
            <span className="sr-only">Cargando la lectura de hoy</span>
            <div className="h-7 w-1/3 rounded bg-muted" />
            <div className="h-24 rounded bg-muted" />
          </div>
        ) : state.status === "error" ? (
          <div role="alert">
            <h2 className="text-xl font-semibold">No pudimos cargar la lectura de hoy</h2>
            <p className="mt-2 text-destructive">{state.message}</p>
            <button type="button" onClick={retry} className="mt-4 rounded-lg border border-border px-5 font-medium hover:border-primary">
              Reintentar
            </button>
          </div>
        ) : chapters.length === 0 ? (
          <div className="py-5 text-center">
            <BookOpen className="mx-auto mb-4 size-9 text-primary" aria-hidden />
            <h2 className="text-xl font-semibold">No hay lectura programada</h2>
            <p className="mt-2 text-muted-foreground">Puedes escuchar la emisora en vivo o volver mañana.</p>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-12">
            <div>
              <p className="flex items-center gap-3 text-sm font-medium text-primary">
                <BookOpen className="size-5 shrink-0" aria-hidden />
                {reading?.rotationName || "Lectura del día"}
              </p>
              <h2 className="display-serif mt-3 text-4xl sm:text-5xl">{formatChapters(chapters)}</h2>
              {Object.keys(slugs).length > 0 && (
                <a href="/biblia/" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-primary">
                  Explorar la Biblia <ArrowRight className="size-4" aria-hidden />
                </a>
              )}
            </div>
            <ol className="divide-y divide-border/70">
              {chapters.map((chapter, index) => {
                const { href, label } = chapterLink(chapter.book, chapter.chapter, slugs);
                const content = (
                  <>
                    <span aria-hidden className="font-mono text-sm text-muted-foreground">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="flex-1 text-lg font-semibold">{label}</span>
                  </>
                );
                return (
                  <li key={label}>
                    {href ? (
                      <a href={href} className="flex items-center gap-4 py-3 transition-colors hover:text-primary sm:py-4">
                        {content}
                        <span className="flex items-center gap-2 text-sm text-primary">
                          Leer <ChevronRight className="size-4" aria-hidden />
                        </span>
                      </a>
                    ) : (
                      <div className="flex flex-wrap items-center gap-4 py-4">
                        {content}
                        <span className="text-sm text-muted-foreground">Texto no disponible</span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </section>
      <LiveRadio />
    </main>
  );
}

export default ReadingTodayPage;
