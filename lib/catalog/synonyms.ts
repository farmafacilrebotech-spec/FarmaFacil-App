import { classifyFromLiteralText as classifySemantics } from './semantic-classify.ts';
import { generateSearchSynonyms as generateLexiconSynonyms } from './search-lexicon.ts';

export function generateSearchSynonyms(input: {
  name: string;
  brand?: string | null;
  format?: string | null;
  description?: string | null;
}): string[] {
  return generateLexiconSynonyms(input);
}

export function classifyFromLiteralText(text: string): { category: string | null; subcategory: string | null } {
  return classifySemantics(text);
}
