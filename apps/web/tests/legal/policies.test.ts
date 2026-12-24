import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEGAL_DOCS, type LegalSection } from '../../src/legal/legal-docs';

const files: Record<string, string> = {
  privacy: 'politica-privacidad.md',
  'data-treatment': 'politica-tratamiento-datos-personales.md',
  terms: 'terminos-y-condiciones.md',
  cookies: 'politica-cookies.md',
};

function sectionMarkdown(section: LegalSection): string {
  return [
    `## ${section.heading}`,
    ...section.paragraphs,
    ...(section.lists ? [section.lists.map(item => `- ${item}`).join('\n')] : []),
    ...(section.after ?? []),
  ].join('\n\n');
}

describe('published policy exports', () => {
  it.each(LEGAL_DOCS)('matches the Markdown copy of $title', (doc) => {
    const published = [
      `# ${doc.title}`,
      `**La Voz de la Verdad** · Última actualización: ${doc.updatedAt}`,
      doc.intro,
      ...doc.sections.map(sectionMarkdown),
    ].join('\n\n').replace(/\]\(\/info\/([\w-]+)(#[^)]+)?\)/g, (_link, slug: string, anchor?: string) =>
      `](${anchor ? `https://lavozverdad.com/info/${slug}/${anchor}` : files[slug]})`);

    const exported = readFileSync(new URL(`../../../../docs/legal/${files[doc.slug]}`, import.meta.url), 'utf8');
    expect(exported.replace(/\r\n/g, '\n').trimEnd()).toBe(published);
  });
});
