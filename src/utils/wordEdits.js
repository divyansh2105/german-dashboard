export const WORD_EDITS_STORAGE_KEY = 'b1_word_edits';

export function getWordEditKey(itemOrWord) {
  if (!itemOrWord) return '';
  if (typeof itemOrWord === 'string') return itemOrWord.toLowerCase().trim();
  return String(itemOrWord._originalWord || itemOrWord.word || '').toLowerCase().trim();
}

export function loadWordEdits() {
  try {
    const raw = localStorage.getItem(WORD_EDITS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
}

export function saveWordEdits(edits) {
  try {
    localStorage.setItem(WORD_EDITS_STORAGE_KEY, JSON.stringify(edits || {}));
  } catch (e) {
    console.warn('Could not save word edits:', e);
  }
}

export function applyWordEditsToItem(item, wordEdits) {
  if (!item || !wordEdits) return item;
  const key = getWordEditKey(item);
  if (!key) return item;
  const override = wordEdits[key];
  if (!override) return item;
  return {
    ...item,
    _originalWord: item._originalWord || item.word,
    word: override.word ?? item.word,
    meaning: override.meaning ?? item.meaning,
    _isEdited: true
  };
}

export function applyWordEditsToList(list, wordEdits) {
  if (!Array.isArray(list)) return [];
  if (!wordEdits || Object.keys(wordEdits).length === 0) return list;
  return list.map(item => applyWordEditsToItem(item, wordEdits));
}

export function applyWordEditsToVocabData(rawVocabData, wordEdits) {
  if (!rawVocabData || typeof rawVocabData !== 'object') return rawVocabData;
  if (!wordEdits || Object.keys(wordEdits).length === 0) return rawVocabData;
  const result = {};
  Object.keys(rawVocabData).forEach(cat => {
    const items = rawVocabData[cat];
    result[cat] = Array.isArray(items) ? applyWordEditsToList(items, wordEdits) : items;
  });
  return result;
}
