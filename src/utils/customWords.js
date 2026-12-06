export const CUSTOM_WORDS_STORAGE_KEY = 'b1_custom_words';
export const DELETED_TECH_TERMS_STORAGE_KEY = 'b1_deleted_tech_terms';
export const VALID_CUSTOM_CATEGORIES = ['nouns', 'verbs', 'reflexive', 'adjectives', 'connectors', 'chunks', 'tech'];
const STANDARD_CATEGORIES = ['nouns', 'verbs', 'reflexive', 'adjectives', 'connectors'];

export function loadDeletedTechTerms() {
  try {
    const raw = localStorage.getItem(DELETED_TECH_TERMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(v => typeof v === 'string' && v.trim()) : [];
  } catch {
    return [];
  }
}

export function saveDeletedTechTerms(list) {
  try {
    localStorage.setItem(DELETED_TECH_TERMS_STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  } catch (e) {
    console.warn('Could not save deleted tech terms:', e);
  }
}

export function loadCustomWords() {
  try {
    const raw = localStorage.getItem(CUSTOM_WORDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomWords(list) {
  try {
    localStorage.setItem(CUSTOM_WORDS_STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  } catch (e) {
    console.warn('Could not save custom words:', e);
  }
}

export function normalizeCustomWord(item) {
  if (!item || typeof item !== 'object') return null;
  const word = String(item.word || '').trim();
  const meaning = String(item.meaning || '').trim();
  if (!word || !meaning) return null;

  const category = VALID_CUSTOM_CATEGORIES.includes(item.category) ? item.category : 'nouns';

  let priority = parseInt(item.priority, 10);
  if (category === 'chunks') {
    priority = priority === 5 ? 5 : 4;
  } else if (category === 'tech') {
    priority = 6;
  } else {
    priority = [1, 2, 3].includes(priority) ? priority : 1;
  }

  const examples = Array.isArray(item.examples)
    ? item.examples
        .filter(ex => ex && typeof ex.de === 'string' && ex.de.trim())
        .map(ex => ({ de: ex.de.trim(), en: String(ex.en || '').trim() }))
    : [];

  const createdAt = typeof item.createdAt === 'number' && item.createdAt > 0 ? item.createdAt : Date.now();
  const id = item.id
    ? String(item.id)
    : `custom_${createdAt}_${Math.random().toString(36).slice(2, 8)}`;

  const normalized = {
    id,
    category,
    word,
    meaning,
    priority,
    isCustom: true,
    createdAt
  };

  if (item.primaryCategory && String(item.primaryCategory).trim()) {
    normalized.primaryCategory = String(item.primaryCategory).trim();
  }
  if (item.conjugation && String(item.conjugation).trim()) {
    normalized.conjugation = String(item.conjugation).trim();
  }
  if (examples.length > 0) {
    normalized.examples = examples;
  }

  return normalized;
}

export function mergeCustomWordsIntoVocabData(rawVocabData, customWords) {
  if (!rawVocabData || typeof rawVocabData !== 'object') return rawVocabData;
  if (!Array.isArray(customWords) || customWords.length === 0) return rawVocabData;

  const result = { ...rawVocabData };
  STANDARD_CATEGORIES.forEach(cat => {
    const customForCat = customWords.filter(w => w && w.category === cat);
    if (customForCat.length > 0) {
      const base = Array.isArray(rawVocabData[cat]) ? rawVocabData[cat] : [];
      result[cat] = [...customForCat, ...base];
    }
  });
  return result;
}

export function mergeCustomWordsIntoList(baseList, customWords, category) {
  const base = Array.isArray(baseList) ? baseList : [];
  if (!Array.isArray(customWords) || customWords.length === 0) return base;
  const customForCat = customWords.filter(w => w && w.category === category);
  if (customForCat.length === 0) return base;
  return [...customForCat, ...base];
}
