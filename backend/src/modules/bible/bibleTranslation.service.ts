import { prisma } from "../../infrastructure/database/prisma";
import { getTextSetting } from "../settings/settings.cache";

const withReadableText = {
  books: { some: { chapters: { some: { verses: { some: {} } } } } },
};

export async function listBibleTranslations(configured = getTextSetting("bible.defaultTranslation")) {
  const translations = await prisma.bibleTranslation.findMany({
    where: withReadableText,
    orderBy: { abbreviation: "asc" },
  });
  const active = translations.find((translation) => translation.abbreviation === configured)
    ?? translations[0];
  return translations
    .map((translation) => ({ ...translation, isDefault: translation === active }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

export async function getReadingTranslation(): Promise<string> {
  const configured = getTextSetting("bible.defaultTranslation");
  const [active] = await listBibleTranslations(configured);
  return active?.abbreviation ?? configured;
}

export async function hasReadableBibleTranslation(abbreviation: string): Promise<boolean> {
  const translation = await prisma.bibleTranslation.findFirst({
    where: { abbreviation, ...withReadableText },
    select: { id: true },
  });
  return translation !== null;
}
