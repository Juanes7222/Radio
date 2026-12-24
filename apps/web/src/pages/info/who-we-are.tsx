import { ArrowUpRight, MapPin, BookOpen, Cross, Users, Flame } from 'lucide-react';
import { Link } from 'react-router';
import { SOCIAL_LINKS } from '@/utils/socialLinks';

const beliefs = [
  {
    icon: BookOpen,
    title: 'La Palabra de Dios',
    description: 'Nuestra identidad y predicación se fundamentan en la sana doctrina de las Escrituras.',
  },
  {
    icon: Cross,
    title: 'La Trinidad',
    description: 'Creemos en el Padre, el Hijo y el Espíritu Santo: un solo Dios en tres personas.',
  },
  {
    icon: Flame,
    title: 'Poder pentecostal',
    description: 'Somos una iglesia pentecostal que cree en el poder transformador del Espíritu Santo.',
  },
  {
    icon: Users,
    title: 'Misión mundial',
    description: 'Como parte del Movimiento Misionero Mundial, llevamos el Evangelio de Jesucristo a quienes aún no lo conocen.',
  },
];

function StationLandscape() {
  return (
    <svg viewBox="0 0 520 316" aria-hidden="true" fill="none"
      className="mx-auto w-full max-w-[18rem] text-primary sm:max-w-lg">
      <defs>
        <radialGradient id="station-sky">
          <stop stopColor="currentColor" stopOpacity=".34" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hill-fade" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <pattern id="hatching" patternUnits="userSpaceOnUse" width="6" height="6">
          <path d="M0 6L6 0" stroke="currentColor" strokeOpacity=".36" />
        </pattern>
      </defs>
      <ellipse cx="254" cy="180" rx="254" ry="156" fill="url(#station-sky)" />
      <circle cx="214" cy="174" r="76" fill="currentColor" opacity=".8" />
      <g stroke="currentColor" strokeLinecap="round">
        <path d="M80 113h36m-14 7h48m209 20h48m-24-8h50M111 84h6m-3-3v6m285-26h6m-3-3v6" opacity=".6" />
        <path d="M12 241l66-47 22 6 34-25 29 9 40-34 28 13 32-13 50 40 52-25 17 4 28-15 98 69" className="fill-background" />
        <path d="M12 241l66-47 22 6 34-25 29 9 40-34 28 13 32-13 50 40 52-25 17 4 28-15 98 69L242 267Z" fill="url(#hatching)" stroke="none" />
        <path d="M34 259L118 208L150 209L192 187L257 220L302 192L337 181L370 195L403 191L492 259" className="fill-background" />
        <path d="M34 259L118 208L150 209L192 187L257 220L302 192L337 181L370 195L403 191L492 259" fill="url(#hill-fade)" stroke="none" />
        <g strokeWidth="2" strokeLinejoin="round">
          <path d="M298 209L315 85L332 209M315 85V60M302 179L326 151L308 129L319 111M328 179L304 151L322 129L311 111M300 179H330M305 151H325M308 129H322M309 110H321" />
          <circle cx="315" cy="60" r="5" fill="currentColor" />
          {[19, 34, 50].map(radius => (
            <path key={radius} opacity={1 - radius / 75}
              d={`M${315 - radius * .7} ${60 - radius * .7}a${radius} ${radius} 0 0 0 0 ${radius * 1.4}M${315 + radius * .7} ${60 - radius * .7}a${radius} ${radius} 0 0 1 0 ${radius * 1.4}`} />
          ))}
        </g>
        <path d="M22 275Q92 224 151 249C196 268 252 185 320 193Q389 200 492 271" className="fill-background" />
        <path d="M22 275Q92 224 151 249C196 268 252 185 320 193Q389 200 492 271L255 303Z" fill="url(#hill-fade)" stroke="none" />
        {[0, 1, 2, 3, 4].map(i => (
          <path key={i} d={`M${75+i*24} ${264+i*7}Q175 ${293+i*4} 242 ${236+i*9}T${458-i*16} ${263+i*7}`} opacity={.45-i*.08} />
        ))}
      </g>
    </svg>
  );
}

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-6 sm:px-8 sm:py-12">
      <header className="grid items-center gap-4 md:grid-cols-[1.1fr_1fr] md:gap-8">
        <div>
          <h1 className="fluid-title">¿Quiénes somos?</h1>
          <p className="mt-5 max-w-[48ch] text-pretty text-lg leading-relaxed sm:text-xl sm:leading-relaxed">
            La Voz de la Verdad es la emisora de la Iglesia Cristiana Pentecostal del Movimiento Misionero Mundial en Cartago, Colombia.
          </p>
          <p className="mt-4 max-w-[52ch] text-pretty leading-7 text-muted-foreground">
            Te acompañamos las 24 horas con alabanzas, lecturas bíblicas y mensajes de fe.
          </p>
        </div>
        <StationLandscape />
      </header>
      <section className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-y border-border py-5 sm:mt-10 sm:py-6">
        <div className="flex items-start gap-4">
          <MapPin className="mt-1 size-6 shrink-0 text-primary" aria-hidden />
          <div>
            <h2 className="text-lg font-semibold">Visítanos en Cartago</h2>
            <address className="mt-1 not-italic leading-relaxed text-muted-foreground">
              Carrera 7 #13-35, barrio La Libertad, Valle del Cauca
            </address>
          </div>
        </div>
        <a href="https://maps.app.goo.gl/rvDGGceqMb1w8bgV7" target="_blank" rel="noopener noreferrer"
          className="ml-10 inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary/60 px-4 text-sm font-semibold text-primary transition-colors hover:bg-primary/10">
          Ver en Google Maps <ArrowUpRight className="size-4" aria-hidden />
          <span className="sr-only">(se abre en otra pestaña)</span>
        </a>
      </section>
      <section className="grid gap-6 py-9 lg:grid-cols-[1fr_2fr] lg:gap-12 lg:py-12">
        <h2 className="display-serif text-4xl sm:text-5xl">Lo que creemos</h2>
        <div className="grid gap-7 sm:grid-cols-2 sm:gap-x-10">
          {beliefs.map(({ icon: Icon, title, description }) => (
            <div key={title}>
              <h3 className="flex items-center gap-3 text-lg font-semibold">
                <Icon className="size-5 shrink-0 text-primary" aria-hidden />{title}
              </h3>
              <p className="mt-2 text-pretty leading-relaxed text-muted-foreground">{description}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="grid gap-4 border-t border-border py-7 lg:grid-cols-[1fr_2fr] lg:gap-12">
        <h2 className="display-serif text-4xl sm:text-5xl">Sigamos en contacto</h2>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link to="/opiniones" className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline">Escríbenos</Link>
          {SOCIAL_LINKS.filter(link => link.label !== 'Google Play').map(({ label, href }) => (
            <a key={label} href={href} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 text-muted-foreground hover:text-foreground">
              {label} <ArrowUpRight className="size-4" aria-hidden />
              <span className="sr-only">(se abre en otra pestaña)</span>
            </a>
          ))}
        </div>
      </section>
    </main>
  );
}
