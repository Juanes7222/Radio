import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, ChevronDown, List } from 'lucide-react';
import { Link } from 'react-router';
import type { LegalDocument, LegalSection } from '@/legal/legal-docs';

interface LegalDocPageProps {
  doc: LegalDocument;
  children?: ReactNode;
}

const INLINE_LINK = /\[([^\]]+)\]\((\/[^)]+)\)/g;

function LegalParagraph({ text }: { text: string }) {
  const parts = text.split(INLINE_LINK);
  return (
    <p>
      {parts.map((part, i) => {
        if (i % 3 === 0) return part;
        if (i % 3 === 2) return null;
        return <Link key={i} to={parts[i + 1]} className="font-medium text-primary underline underline-offset-4">{part}</Link>;
      })}
    </p>
  );
}

function DocumentSection({ section, id }: { section: LegalSection; id: string }) {
  const { heading, paragraphs, lists, after } = section;
  return (
    <section id={id} tabIndex={-1} className="border-t border-border py-7 outline-none sm:py-9">
      <h2 className="mb-4 text-balance text-xl font-semibold leading-snug tracking-tight sm:text-2xl">
        {heading}
      </h2>
      <div className="space-y-4 text-pretty leading-[1.75] text-foreground/85 sm:text-[1.0625rem] sm:leading-[1.75]">
        {paragraphs.map((text, i) => <LegalParagraph key={i} text={text} />)}
        {lists && (
          <ul className="list-disc space-y-2 pl-5 marker:text-primary">
            {lists.map((item, i) => <li key={i} className="pl-1">{item}</li>)}
          </ul>
        )}
        {after?.map((text, i) => <LegalParagraph key={i} text={text} />)}
      </div>
    </section>
  );
}

function sectionId(index: number) {
  return `apartado-${index + 1}`;
}

function Contents({ doc }: LegalDocPageProps) {
  const [expanded, setExpanded] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const links = Array.from(list.querySelectorAll('a'));
    const nativeTracking = CSS.supports('scroll-target-group: auto') && CSS.supports('selector(:target-current)');
    const mark = (active: HTMLAnchorElement | null) => {
      for (const link of links) {
        if (!nativeTracking) link.classList.toggle('current-section', link === active);
        if (link === active) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
      if (!active || list.clientHeight === 0) return;
      const top = active.offsetTop;
      if (top < list.scrollTop || top + active.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = top - list.clientHeight / 2;
      }
    };
    const target = document.getElementById(window.location.hash.slice(1));
    if (target && target.id.startsWith('apartado-')) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: 'instant' });
    }
    if (nativeTracking) {
      let frame = 0;
      const sync = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const current = list.querySelector<HTMLAnchorElement>('a:target-current');
          mark(current ?? links.find(link => link.hash === window.location.hash) ?? links[0]);
        });
      };
      sync();
      document.addEventListener('scrollend', sync);
      window.addEventListener('hashchange', sync);
      window.addEventListener('resize', sync);
      return () => {
        cancelAnimationFrame(frame);
        document.removeEventListener('scrollend', sync);
        window.removeEventListener('hashchange', sync);
        window.removeEventListener('resize', sync);
      };
    }
    const observer = new IntersectionObserver(() => {
      const current = links.find(link => {
        const section = document.getElementById(link.hash.slice(1));
        return section && section.getBoundingClientRect().bottom > 100;
      });
      mark(current ?? links[links.length - 1]);
    }, { rootMargin: '-100px 0px 0px 0px' });
    links.forEach(link => {
      const section = document.getElementById(link.hash.slice(1));
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, [doc]);

  return (
    <nav aria-label="Índice del documento" className="border-y border-border lg:sticky lg:row-span-2 lg:col-start-1 lg:row-start-1 lg:top-24 lg:self-start lg:border-0">
      <button type="button" className="flex min-h-14 w-full items-center gap-3 text-left font-medium lg:hidden"
        aria-controls="apartados" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <List className="size-5 text-primary" aria-hidden />
        Índice del documento
        <ChevronDown className={`ml-auto size-5 ${expanded ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      <p className="mb-4 hidden items-center gap-2 font-semibold lg:flex">
        <List className="size-5 text-primary" aria-hidden /> En esta página
      </p>
      <div id="apartados" ref={listRef}
        className={`document-index relative pb-3 lg:block lg:max-h-[calc(100dvh-14rem)] lg:overflow-y-auto lg:pb-0 lg:pr-2 ${expanded ? '' : 'hidden'}`}>
        {doc.sections.map(({ heading }, index) => (
          <a key={heading} href={`#${sectionId(index)}`} onClick={() => setExpanded(false)}
            className="flex min-h-11 items-center border-l-2 border-border py-2 pl-4 text-sm leading-snug text-muted-foreground hover:text-foreground focus-visible:-outline-offset-2 lg:min-h-9">
            {heading}
          </a>
        ))}
      </div>
    </nav>
  );
}

export default function LegalDocPage({ doc, children }: LegalDocPageProps) {
  return (
    <main id="documento" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-7 outline-none [overflow-wrap:anywhere] sm:px-8 sm:py-12">
      <div className="mx-auto grid max-w-[68ch] gap-6 lg:max-w-none lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-x-16">
        <header className="lg:col-start-2">
          <h1 className="fluid-title">{doc.title}</h1>
          <p className="mt-4 text-sm text-muted-foreground">Última actualización: {doc.updatedAt}</p>
        </header>
        <Contents key={doc.slug} doc={doc} />
        <article className="min-w-0 max-w-[68ch]">
          <p className="mb-7 text-pretty text-lg leading-relaxed sm:text-xl sm:leading-relaxed">{doc.intro}</p>
          {doc.sections.map((section, index) => (
            <DocumentSection key={section.heading} section={section} id={sectionId(index)} />
          ))}
          {children}
          <a href="#documento" className="inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline">
            <ArrowUp className="size-4" aria-hidden /> Volver al inicio del documento
          </a>
        </article>
      </div>
    </main>
  );
}
