import { usePanelPreference } from '@/hooks/usePanelPreference';
import { AudioLines, Library, Megaphone, NotebookPen } from 'lucide-react';
import StatusDashboard from './StatusDashboard';
import AnnouncementSettings from './AnnouncementSettings';
import AnnouncementBudget from './AnnouncementBudget';
import TemplateEditor from './TemplateEditor';
import AudioBank from './AudioBank';
import { SectionRail, type RailSection } from './SectionRail';

/**
 * The locutor console, split into four rack units.
 *
 * Stacking every area on one page meant the operator scrolled past the credit
 * pool to reach the templates and past the templates to reach the audio bank.
 * The order below is the order of questions, not the order of the module:
 * which engine speaks, when may it speak, what will it say, what has it said.
 *
 * Units stay mounted while hidden on purpose. Unmounting would drop the
 * template form the operator is halfway through, the audio bank selection and
 * the polled engine status the moment they glance at another unit, and all
 * three are cheap to keep.
 */

const SECTIONS: RailSection[] = [
  {
    id: 'motor',
    label: 'Motor',
    caption: 'Voz y créditos',
    icon: AudioLines,
  },
  {
    id: 'plan',
    label: 'Plan de hoy',
    caption: 'Cuándo puede hablar',
    icon: Megaphone,
  },
  {
    id: 'voz',
    label: 'Voz',
    caption: 'Plantillas y texto',
    icon: NotebookPen,
  },
  {
    id: 'banco',
    label: 'Banco',
    caption: 'Audios generados',
    icon: Library,
  },
];

export default function LocutorAdminPanel() {
  const [activeId, setActiveId] = usePanelPreference('locutor.tab', SECTIONS[0].id, (v): v is string => SECTIONS.some(section => section.id === v));

  return (
    <div>
      <header className="mb-5 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Locutor</h1>
        <p className="text-sm text-muted-foreground">
          Supervisa el motor de voz, ajusta el horario y revisa los anuncios antes de emitirlos.
        </p>
      </header>

      <SectionRail sections={SECTIONS} activeId={activeId} onChange={setActiveId} />

      {SECTIONS.map((section) => (
        <div
          key={section.id}
          id={`panel-${section.id}`}
          role="tabpanel"
          aria-labelledby={`rail-${section.id}`}
          hidden={section.id !== activeId}
          className="mt-4 rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          tabIndex={0}
        >
          {section.id === 'motor' && <StatusDashboard active={activeId === section.id} />}
          {section.id === 'plan' && (
            <div className="space-y-4">
              <AnnouncementSettings />
              {/* Budget, window and retries live in the settings catalog, not in
                  the singleton the rest of this tab still reads. */}
              <AnnouncementBudget />
            </div>
          )}
          {section.id === 'voz' && <TemplateEditor />}
          {section.id === 'banco' && <AudioBank />}
        </div>
      ))}
    </div>
  );
}
