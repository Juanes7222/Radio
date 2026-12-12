import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readComponent = (file: string) =>
  readFileSync(new URL(`../../components/bible/${file}`, import.meta.url), 'utf8');

describe('Bible search results', () => {
  it('keeps the result cards virtualized with book and chapter choices inside the list header', () => {
    const search = readComponent('BibleSearch.tsx');
    const list = readComponent('BibleSearchVerseList.tsx');

    expect(search).not.toMatch(/ScrollView/);
    expect(search).toMatch(/<BibleSearchVerseList[\s\S]*?header=\{showHeader \? <SearchResultsHeader/);
    expect(list).toMatch(/<FlashList[\s\S]*?data=\{verses\}[\s\S]*?ListHeaderComponent=\{header\}/);
  });

  it('keeps the current result list mounted while the reader edits the next query', () => {
    const search = readComponent('BibleSearch.tsx');

    expect(search).toMatch(/<Animated\.View\s+key=\{submittedQuery\}/);
  });
});
