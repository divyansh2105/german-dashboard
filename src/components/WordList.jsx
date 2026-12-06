import React, { useState, useMemo } from 'react';
import { WORD_CHUNKS_DATA } from '../data/wordChunksData';
import { TECH_TERMS_DATA } from '../data/techTermsData';
import { getWordEditKey, applyWordEditsToList } from '../utils/wordEdits';
import { mergeCustomWordsIntoList } from '../utils/customWords';

const CHUNK_CATEGORIES = Array.from(
  new Set(WORD_CHUNKS_DATA.map(c => c.primaryCategory).filter(Boolean))
);

const TECH_CATEGORIES = Array.from(
  new Set(TECH_TERMS_DATA.map(c => c.primaryCategory).filter(Boolean))
);

const CLASS_CATEGORIES = [
  "Arbeit, Beruf & Büro",
  "Gesundheit, Körper & Medizin",
  "Wohnen, Haushalt & Umzug",
  "Reise, Verkehr & Mobilität",
  "Einkaufen, Geld & Finanzen",
  "Essen, Trinken & Gastronomie",
  "Ausbildung, Schule & Wissenschaft",
  "Kommunikation, Medien & Technik",
  "Freizeit, Hobby & Sport",
  "Natur, Umwelt & Wetter",
  "Staat, Gesellschaft & Recht",
  "Familie, Mensch & Beziehungen",
  "Zeit, Datum & Dokumente",
  "Emotionen, Geist & Wahrnehmung",
  "Abstrakte Begriffe & Handlungen"
];

// Helper to get first letter of actual noun/verb, ignoring der/die/das/ein/eine/sich
const getActualWordFirstLetter = (word) => {
  let w = word.trim();
  w = w.replace(/^(der\/die\/das|der|die|das|ein|eine|sich)\s+/i, '')
       .replace(/\(sich(\s+etwas)?\)\s+/i, '')
       .replace(/^["(]*/, '')
       .trim();
       
  if (w.length === 0) return '';
  const firstChar = w.charAt(0).toUpperCase();
  if (firstChar === 'Ä') return 'A';
  if (firstChar === 'Ö') return 'O';
  if (firstChar === 'Ü') return 'U';
  
  return /[A-Z]/.test(firstChar) ? firstChar : '';
};

const normalizeCategory = (cat) => {
  if (!cat) return '';
  return cat.toLowerCase()
            .replace(/&amp;/g, '&')
            .replace(/&/g, 'and')
            .replace(/[^a-z0-9]/g, '')
            .trim();
};

export default function WordList({
  vocabData,
  myList = [],
  onToggleMyList,
  isAnonymous,
  wordEdits = {},
  onEditWord,
  onResetWordEdit,
  customWords = [],
  onAddCustomWord,
  onDeleteCustomWord,
  deletedTechTerms = [],
  onDeleteTechTerm,
  onRestoreTechTerm
}) {
  const [activeCategory, setActiveCategory] = useState('nouns');
  const [selectedLetter, setSelectedLetter] = useState('all');
  const [selectedClassFilter, setSelectedClassFilter] = useState('all');
  const [selectedPriorityFilter, setSelectedPriorityFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedWord, setExpandedWord] = useState(null);
  const [visibleCount, setVisibleCount] = useState(50);
  const [editingKey, setEditingKey] = useState(null);
  const [editWordVal, setEditWordVal] = useState('');
  const [editMeaningVal, setEditMeaningVal] = useState('');

  const [showAddForm, setShowAddForm] = useState(false);
  const [newCategory, setNewCategory] = useState('nouns');
  const [newWord, setNewWord] = useState('');
  const [newMeaning, setNewMeaning] = useState('');
  const [newPriority, setNewPriority] = useState('1');
  const [newPrimaryCategory, setNewPrimaryCategory] = useState('');
  const [newConjugation, setNewConjugation] = useState('');
  const [newExampleDe, setNewExampleDe] = useState('');
  const [newExampleEn, setNewExampleEn] = useState('');
  const [addFeedback, setAddFeedback] = useState('');
  const [addError, setAddError] = useState('');
  const [lastDeletedTech, setLastDeletedTech] = useState(null);

  const deletedTechTermsSet = useMemo(() => new Set(deletedTechTerms), [deletedTechTerms]);

  const allChunks = useMemo(
    () => applyWordEditsToList(mergeCustomWordsIntoList(WORD_CHUNKS_DATA, customWords, 'chunks'), wordEdits),
    [customWords, wordEdits]
  );

  const allTech = useMemo(() => {
    const merged = applyWordEditsToList(mergeCustomWordsIntoList(TECH_TERMS_DATA, customWords, 'tech'), wordEdits);
    if (deletedTechTermsSet.size === 0) return merged;
    return merged.filter(item => !deletedTechTermsSet.has(getWordEditKey(item)));
  }, [customWords, wordEdits, deletedTechTermsSet]);

  // Get active word list
  const activeWords = useMemo(() => {
    if (activeCategory === 'chunks') return allChunks;
    if (activeCategory === 'tech') return allTech;
    return vocabData[activeCategory] || [];
  }, [vocabData, activeCategory, allChunks, allTech]);

  // Find starting letters that actually contain items matching current filters
  const availableLetters = useMemo(() => {
    const letters = new Set();
    activeWords.forEach(item => {
      // Apply classification category filter check
      if ((activeCategory === 'nouns' || activeCategory === 'verbs' || activeCategory === 'reflexive' || activeCategory === 'chunks' || activeCategory === 'tech') && selectedClassFilter !== 'all') {
        const target = normalizeCategory(selectedClassFilter);
        const matchesClass = normalizeCategory(item.primaryCategory) === target || normalizeCategory(item.secondaryCategory) === target;
        if (!matchesClass) return;
      }
      // Apply priority filter check
      if (selectedPriorityFilter !== 'all') {
        const pVal = parseInt(selectedPriorityFilter);
        const itemPriority = parseInt(item.priority) || 1;
        if (itemPriority !== pVal) return;
      }
      // Apply search query check
      const query = searchQuery.toLowerCase().trim();
      if (query.length > 0) {
        const matchesQuery = item.word.toLowerCase().includes(query) || item.meaning.toLowerCase().includes(query);
        if (!matchesQuery) return;
      }

      const firstLetter = getActualWordFirstLetter(item.word);
      if (firstLetter) {
        letters.add(firstLetter);
      }
    });
    return Array.from(letters).sort();
  }, [activeWords, selectedClassFilter, selectedPriorityFilter, searchQuery, activeCategory]);

  // Reset filters when changing category tabs
  React.useEffect(() => {
    setSelectedClassFilter('all');
    setSelectedPriorityFilter('all');
    setSelectedLetter('all'); // Reset selected letter back to 'all' on category tab change
  }, [activeCategory]);

  // Reset visibleCount when any filters or categories change
  React.useEffect(() => {
    setVisibleCount(50);
  }, [activeCategory, selectedClassFilter, selectedPriorityFilter, searchQuery, selectedLetter]);

  // Handle snapping selectedLetter to the first available index when filters modify list
  React.useEffect(() => {
    if (selectedLetter === 'all') return;
    if (availableLetters.length > 0) {
      if (!availableLetters.includes(selectedLetter)) {
        setSelectedLetter(availableLetters[0]);
      }
    } else {
      setSelectedLetter('');
    }
  }, [availableLetters, selectedLetter]);

  // Filtered words
  const filteredWords = useMemo(() => {
    return activeWords.filter(item => {
      // 1. Classification Category Filter (for nouns, verbs, reflexive, chunks, and tech)
      if ((activeCategory === 'nouns' || activeCategory === 'verbs' || activeCategory === 'reflexive' || activeCategory === 'chunks' || activeCategory === 'tech') && selectedClassFilter !== 'all') {
        const target = normalizeCategory(selectedClassFilter);
        const matchesClass = normalizeCategory(item.primaryCategory) === target || normalizeCategory(item.secondaryCategory) === target;
        if (!matchesClass) return false;
      }

      // 1.5 Priority Filter
      if (selectedPriorityFilter !== 'all') {
        const pVal = parseInt(selectedPriorityFilter);
        const itemPriority = parseInt(item.priority) || 1;
        if (itemPriority !== pVal) return false;
      }

      // 2. Search Query Filter (globally searches German & English meaning)
      const query = searchQuery.toLowerCase().trim();
      if (query.length > 0) {
        return item.word.toLowerCase().includes(query) || item.meaning.toLowerCase().includes(query);
      }

      // 3. Alphabetical Letter Filter (ignored if classification filter is active)
      if ((activeCategory === 'nouns' || activeCategory === 'verbs' || activeCategory === 'reflexive' || activeCategory === 'chunks' || activeCategory === 'tech') && selectedClassFilter !== 'all') {
        return true;
      }
      
      if (selectedLetter === 'all') {
        return true;
      }

      const firstLetter = getActualWordFirstLetter(item.word);
      return selectedLetter ? firstLetter === selectedLetter : true;
    });
  }, [activeWords, selectedLetter, searchQuery, selectedClassFilter, selectedPriorityFilter, activeCategory]);

  const displayedWords = useMemo(() => {
    return filteredWords.slice(0, visibleCount);
  }, [filteredWords, visibleCount]);

  const toggleExpand = (word) => {
    if (expandedWord === word) {
      setExpandedWord(null);
    } else {
      setExpandedWord(word);
    }
  };

  const speakWord = (e, word) => {
    e.stopPropagation();
    if (window.speakGerman) {
      window.speakGerman(word.replace(/,.*$/, ''));
    }
  };

  const speakSentence = (e, sentence) => {
    e.stopPropagation();
    if (window.speakGerman) {
      window.speakGerman(sentence);
    }
  };

  return (
    <div className="explorer-layout animate-fade-in">
      <div className="filter-bar">
        <div className="app-nav">
          <button 
            className={`nav-button ${activeCategory === 'nouns' ? 'active' : ''}`}
            onClick={() => { setActiveCategory('nouns'); setSearchQuery(''); }}
          >
            🟢 Nouns ({vocabData.nouns?.length || 0})
          </button>
          <button 
            className={`nav-button ${activeCategory === 'verbs' ? 'active' : ''}`}
            onClick={() => { setActiveCategory('verbs'); setSearchQuery(''); }}
          >
            🔵 Verbs ({vocabData.verbs?.length || 0})
          </button>
          <button 
            className={`nav-button ${activeCategory === 'reflexive' ? 'active' : ''}`}
            onClick={() => { setActiveCategory('reflexive'); setSearchQuery(''); }}
          >
            🔄 Reflexive ({vocabData.reflexive?.length || 0})
          </button>
          <button 
            className={`nav-button ${activeCategory === 'adjectives' ? 'active' : ''}`}
            onClick={() => { setActiveCategory('adjectives'); setSearchQuery(''); }}
          >
            🟡 Adjectives ({vocabData.adjectives?.length || 0})
          </button>
          <button 
            className={`nav-button ${activeCategory === 'connectors' ? 'active' : ''}`}
            onClick={() => { setActiveCategory('connectors'); setSearchQuery(''); }}
          >
            🟣 Connectors ({vocabData.connectors?.length || 0})
          </button>
          <button 
            className={`nav-button ${activeCategory === 'chunks' ? 'active' : ''}`}
            onClick={() => { setActiveCategory('chunks'); setSearchQuery(''); }}
          >
            🧩 Word Chunks ({allChunks.length})
          </button>
          <button 
            className={`nav-button ${activeCategory === 'tech' ? 'active' : ''}`}
            onClick={() => { setActiveCategory('tech'); setSearchQuery(''); }}
          >
            💻 Tech Terms ({allTech.length})
          </button>
        </div>

        {/* Classification Filter Dropdown */}
        {(activeCategory === 'nouns' || activeCategory === 'verbs' || activeCategory === 'reflexive' || activeCategory === 'chunks' || activeCategory === 'tech') && (
          <div style={{display: 'flex', alignItems: 'center', gap: '10px'}}>
            <span style={{fontSize: '14px', color: 'var(--text-secondary)', fontWeight: '600'}}>Category:</span>
            <select
              value={selectedClassFilter}
              onChange={(e) => { setSelectedClassFilter(e.target.value); setSelectedLetter(''); }}
              className="search-input"
              style={{padding: '8px 12px', minWidth: '220px', fontSize: '14px', cursor: 'pointer', height: '42px'}}
            >
              <option value="all">All Categories</option>
              {(activeCategory === 'chunks' ? CHUNK_CATEGORIES : (activeCategory === 'tech' ? TECH_CATEGORIES : CLASS_CATEGORIES)).map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        )}

        {/* Priority Filter Dropdown */}
        {activeCategory !== 'tech' && (
          <div style={{display: 'flex', alignItems: 'center', gap: '10px'}}>
            <span style={{fontSize: '14px', color: 'var(--text-secondary)', fontWeight: '600'}}>Priority:</span>
            <select
              value={selectedPriorityFilter}
              onChange={(e) => setSelectedPriorityFilter(e.target.value)}
              className="search-input"
              style={{padding: '8px 12px', minWidth: '130px', fontSize: '14px', cursor: 'pointer', height: '42px', color: '#fff', background: '#0c0d14'}}
            >
              <option value="all">All Priorities</option>
              {activeCategory === 'chunks' ? (
                <>
                  <option value="4">🟣 High Priority</option>
                  <option value="5">🔵 Low Priority</option>
                </>
              ) : (
                <>
                  <option value="1">🟢 High Priority</option>
                  <option value="2">🟡 Medium Priority</option>
                  <option value="3">🔴 Low Priority</option>
                </>
              )}
            </select>
          </div>
        )}

        <div className="search-input-wrapper">
          <span className="search-icon">🔍</span>
          <input 
            type="text" 
            className="search-input" 
            placeholder="Search word or translation..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Alphabet Index (only visible when not searching and no category classification filter is selected) */}
      {searchQuery.trim().length === 0 && selectedClassFilter === 'all' && (
        <div className="alphabet-bar" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <button
            type="button"
            className={`letter-btn ${selectedLetter === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedLetter('all')}
            style={{ padding: '0 12px', minWidth: '45px', fontWeight: 'bold' }}
          >
            All
          </button>
          {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(letter => {
            const isAvailable = availableLetters.includes(letter);
            return (
              <button
                key={letter}
                className={`letter-btn ${selectedLetter === letter ? 'active' : ''} ${!isAvailable ? 'disabled' : ''}`}
                disabled={!isAvailable}
                onClick={() => setSelectedLetter(letter)}
              >
                {letter}
              </button>
            );
          })}
        </div>
      )}

      {/* Word Count Indicator & Add Custom Word Button */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '10px',
        padding: '0 10px',
        margin: '12px 0 16px',
        fontSize: '13px',
        color: 'var(--text-secondary)'
      }}>
        <span>Showing <strong>{filteredWords.length}</strong> {filteredWords.length === 1 ? 'word' : 'words'}</span>
        {onAddCustomWord && !isAnonymous && (
          <button
            type="button"
            onClick={() => {
              const nextOpen = !showAddForm;
              setShowAddForm(nextOpen);
              setAddError('');
              if (nextOpen) {
                setNewCategory(activeCategory);
                setNewPriority(activeCategory === 'chunks' ? '4' : (activeCategory === 'tech' ? '6' : '1'));
                setNewPrimaryCategory('');
              }
            }}
            style={{
              padding: '7px 14px',
              borderRadius: '10px',
              background: showAddForm ? 'rgba(239, 68, 68, 0.16)' : 'rgba(16, 185, 129, 0.2)',
              border: showAddForm ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid rgba(16, 185, 129, 0.45)',
              color: showAddForm ? '#fca5a5' : '#6ee7b7',
              fontSize: '12.5px',
              fontWeight: '700',
              cursor: 'pointer'
            }}
          >
            {showAddForm ? '✕ Close Form' : '+ Add Custom Word'}
          </button>
        )}
      </div>

      {addFeedback && (
        <div style={{ margin: '0 0 14px', padding: '9px 14px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.16)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6ee7b7', fontSize: '12.5px', fontWeight: '600' }}>
          {addFeedback}
        </div>
      )}

      {activeCategory === 'tech' && lastDeletedTech && (
        <div style={{ margin: '0 0 14px', padding: '9px 14px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#fecaca', fontSize: '12.5px', fontWeight: '600', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span>🗑️ Removed <strong>"{lastDeletedTech.word}"</strong> from Tech Terms.</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {!lastDeletedTech.isCustom && onRestoreTechTerm && (
              <button
                type="button"
                onClick={() => {
                  onRestoreTechTerm(lastDeletedTech.key);
                  setLastDeletedTech(null);
                }}
                style={{ padding: '4px 10px', borderRadius: '7px', background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.28)', color: '#fff', fontSize: '11.5px', fontWeight: '700', cursor: 'pointer' }}
              >
                ↩️ Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => setLastDeletedTech(null)}
              style={{ background: 'none', border: 'none', color: '#fecaca', cursor: 'pointer', fontSize: '14px' }}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {showAddForm && onAddCustomWord && !isAnonymous && (
        <form
          className="glass-card"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newWord.trim() || !newMeaning.trim()) {
              setAddError('Please enter both a German word/phrase and its English meaning.');
              return;
            }
            const examples = newExampleDe.trim()
              ? [{ de: newExampleDe.trim(), en: newExampleEn.trim() }]
              : [];
            const added = onAddCustomWord({
              category: newCategory,
              word: newWord.trim(),
              meaning: newMeaning.trim(),
              priority: parseInt(newPriority, 10),
              primaryCategory: newPrimaryCategory,
              conjugation: (newCategory === 'verbs' || newCategory === 'reflexive') ? newConjugation.trim() : '',
              examples
            });
            if (added) {
              if (activeCategory !== added.category) {
                setActiveCategory(added.category);
              }
              setNewWord('');
              setNewMeaning('');
              setNewConjugation('');
              setNewExampleDe('');
              setNewExampleEn('');
              setAddError('');
              setAddFeedback(`✅ Added "${added.word}" to ${added.category} (also available in Ankii Speaking).`);
              setTimeout(() => setAddFeedback(''), 4000);
            }
          }}
          style={{
            padding: '16px',
            marginBottom: '18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            background: 'rgba(15, 23, 42, 0.6)',
            border: '1px solid rgba(16, 185, 129, 0.35)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <strong style={{ fontSize: '14px', color: '#fff' }}>✨ Add Custom Word / Phrase</strong>
            <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
              Appears in WordList &amp; matching Ankii Speaking section
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
            <select
              value={newCategory}
              onChange={(e) => {
                const cat = e.target.value;
                setNewCategory(cat);
                setNewPriority(cat === 'chunks' ? '4' : (cat === 'tech' ? '6' : '1'));
                setNewPrimaryCategory('');
              }}
              className="search-input"
              style={{ padding: '8px 10px', fontSize: '13px', background: '#0c0d14', color: '#fff' }}
            >
              <option value="nouns">🟢 Nouns</option>
              <option value="verbs">🔵 Verbs</option>
              <option value="reflexive">🔄 Reflexive</option>
              <option value="adjectives">🟡 Adjectives</option>
              <option value="connectors">🟣 Connectors</option>
              <option value="chunks">🧩 Word Chunks</option>
              <option value="tech">💻 Tech Terms</option>
            </select>

            {newCategory === 'tech' ? (
              <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(6, 182, 212, 0.14)', border: '1px solid rgba(6, 182, 212, 0.35)', color: '#22d3ee', fontSize: '12.5px', fontWeight: '700', display: 'flex', alignItems: 'center' }}>
                💻 Tech Terms (Priority 6)
              </div>
            ) : (
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value)}
                className="search-input"
                style={{ padding: '8px 10px', fontSize: '13px', background: '#0c0d14', color: '#fff' }}
              >
                {newCategory === 'chunks' ? (
                  <>
                    <option value="4">🟣 Chunks (High Priority)</option>
                    <option value="5">🔵 Chunks (Low Priority)</option>
                  </>
                ) : (
                  <>
                    <option value="1">🟢 High Priority</option>
                    <option value="2">🟡 Medium Priority</option>
                    <option value="3">🔴 Low Priority</option>
                  </>
                )}
              </select>
            )}

            {(newCategory === 'nouns' || newCategory === 'verbs' || newCategory === 'reflexive' || newCategory === 'chunks' || newCategory === 'tech') && (
              <select
                value={newPrimaryCategory}
                onChange={(e) => setNewPrimaryCategory(e.target.value)}
                className="search-input"
                style={{ padding: '8px 10px', fontSize: '13px', background: '#0c0d14', color: '#fff' }}
              >
                <option value="">Sub-category (Optional)</option>
                {(newCategory === 'chunks' ? CHUNK_CATEGORIES : (newCategory === 'tech' ? TECH_CATEGORIES : CLASS_CATEGORIES)).map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
            <input
              type="text"
              value={newWord}
              onChange={(e) => setNewWord(e.target.value)}
              placeholder="German word / phrase (e.g. der Engpass, -e) *"
              className="search-input"
              style={{ padding: '9px 12px', fontSize: '13.5px' }}
              required
            />
            <input
              type="text"
              value={newMeaning}
              onChange={(e) => setNewMeaning(e.target.value)}
              placeholder="English meaning *"
              className="search-input"
              style={{ padding: '9px 12px', fontSize: '13.5px' }}
              required
            />
          </div>

          {(newCategory === 'verbs' || newCategory === 'reflexive') && (
            <input
              type="text"
              value={newConjugation}
              onChange={(e) => setNewConjugation(e.target.value)}
              placeholder="Conjugation (optional, e.g. schlägt vor, schlug vor, hat vorgeschlagen)"
              className="search-input"
              style={{ padding: '8px 12px', fontSize: '12.5px' }}
            />
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
            <input
              type="text"
              value={newExampleDe}
              onChange={(e) => setNewExampleDe(e.target.value)}
              placeholder="Example sentence DE (optional)"
              className="search-input"
              style={{ padding: '8px 12px', fontSize: '12.5px' }}
            />
            <input
              type="text"
              value={newExampleEn}
              onChange={(e) => setNewExampleEn(e.target.value)}
              placeholder="Example translation EN (optional)"
              className="search-input"
              style={{ padding: '8px 12px', fontSize: '12.5px' }}
            />
          </div>

          {addError && (
            <div style={{ fontSize: '12px', color: '#fca5a5' }}>{addError}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              style={{ padding: '7px 14px', borderRadius: '8px', background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', fontSize: '12.5px', cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={{ padding: '7px 16px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.25)', border: '1px solid rgba(16, 185, 129, 0.5)', color: '#6ee7b7', fontSize: '12.5px', fontWeight: '700', cursor: 'pointer' }}
            >
              💾 Save Custom Item
            </button>
          </div>
        </form>
      )}

      {/* Words list */}
      {filteredWords.length === 0 ? (
        <div className="empty-state glass-card">
          <p>No words found matching the filters.</p>
        </div>
      ) : (
        <div className="word-grid">
          {displayedWords.map((item, idx) => {
            const isExpanded = expandedWord === item.word;
            const isStarred = myList.some(starredItem => starredItem.word.toLowerCase() === item.word.toLowerCase());
            const itemEditKey = getWordEditKey(item);
            const isEditing = editingKey === itemEditKey;
            return (
              <div 
                key={idx}
                className={`glass-card word-card ${activeCategory.slice(0, -1)}`}
                onClick={() => { if (!isEditing) toggleExpand(item.word); }}
                style={{display: 'flex', flexDirection: 'column'}}
              >
                <div className="word-card-header" style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                  <span className="word-title" onClick={(e) => e.stopPropagation()}>{item.word}</span>
                  <div style={{display: 'flex', alignItems: 'center', gap: '4px'}}>
                    <button className="sound-btn" onClick={(e) => speakWord(e, item.word)} title="Listen Pronunciation" style={{fontSize: '18px', width: '32px', height: '32px'}}>
                      🔊
                    </button>
                    {onEditWord && !isAnonymous && (
                      <button
                        type="button"
                        className="sound-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isEditing) {
                            setEditingKey(null);
                          } else {
                            setEditingKey(itemEditKey);
                            setEditWordVal(item.word || '');
                            setEditMeaningVal(item.meaning || '');
                          }
                        }}
                        title="Edit word or meaning"
                        style={{fontSize: '15px', width: '32px', height: '32px', color: isEditing ? '#38bdf8' : 'var(--text-muted)'}}
                      >
                        ✏️
                      </button>
                    )}
                    {(activeCategory === 'tech' && onDeleteTechTerm && !isAnonymous) ? (
                      <button
                        type="button"
                        className="sound-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTechTerm(item);
                          setLastDeletedTech({
                            word: item.word,
                            key: itemEditKey,
                            isCustom: Boolean(item.isCustom)
                          });
                        }}
                        title="Delete from Tech Terms"
                        style={{fontSize: '15px', width: '32px', height: '32px', color: '#fca5a5'}}
                      >
                        🗑️
                      </button>
                    ) : (
                      item.isCustom && onDeleteCustomWord && !isAnonymous && (
                        <button
                          type="button"
                          className="sound-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Delete custom item "${item.word}"?`)) {
                              onDeleteCustomWord(item.id);
                            }
                          }}
                          title="Delete custom word"
                          style={{fontSize: '15px', width: '32px', height: '32px', color: '#fca5a5'}}
                        >
                          🗑️
                        </button>
                      )
                    )}
                    {onToggleMyList && !isAnonymous && (
                      <button 
                        type="button" 
                        className="sound-btn" 
                        onClick={(e) => { e.stopPropagation(); onToggleMyList({ ...item, category: activeCategory }); }} 
                        title={isStarred ? "Remove from My List" : "Add to My List"}
                        style={{fontSize: '18px', width: '32px', height: '32px', color: isStarred ? '#eab308' : 'var(--text-muted)'}}
                      >
                        {isStarred ? '★' : '☆'}
                      </button>
                    )}
                  </div>
                </div>
                
                {isEditing ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Escape') {
                        setEditingKey(null);
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        if (editWordVal.trim()) {
                          onEditWord(item, { word: editWordVal, meaning: editMeaningVal });
                          setEditingKey(null);
                        }
                      }
                    }}
                    style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '8px 0 10px', padding: '10px', borderRadius: '10px', background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(56, 189, 248, 0.35)' }}
                  >
                    <input
                      type="text"
                      value={editWordVal}
                      onChange={(e) => setEditWordVal(e.target.value)}
                      placeholder="German word..."
                      autoFocus
                      style={{ padding: '6px 10px', borderRadius: '7px', background: 'rgba(0,0,0,0.4)', border: '1px solid var(--border-color)', color: '#fff', fontSize: '13px', fontWeight: '600' }}
                    />
                    <input
                      type="text"
                      value={editMeaningVal}
                      onChange={(e) => setEditMeaningVal(e.target.value)}
                      placeholder="English meaning..."
                      style={{ padding: '6px 10px', borderRadius: '7px', background: 'rgba(0,0,0,0.4)', border: '1px solid var(--border-color)', color: '#fff', fontSize: '12.5px' }}
                    />
                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      {item._isEdited && onResetWordEdit && (
                        <button
                          type="button"
                          onClick={() => { onResetWordEdit(item); setEditingKey(null); }}
                          style={{ padding: '4px 10px', borderRadius: '6px', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.35)', color: '#fca5a5', fontSize: '11px', fontWeight: '700', cursor: 'pointer', marginRight: 'auto' }}
                        >
                          Reset
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingKey(null)}
                        style={{ padding: '4px 10px', borderRadius: '6px', background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '11px', cursor: 'pointer' }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editWordVal.trim()) {
                            onEditWord(item, { word: editWordVal, meaning: editMeaningVal });
                            setEditingKey(null);
                          }
                        }}
                        style={{ padding: '4px 12px', borderRadius: '6px', background: 'rgba(16, 185, 129, 0.25)', border: '1px solid rgba(16, 185, 129, 0.5)', color: '#6ee7b7', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {item.conjugation && (
                      <div className="word-conjugation" onClick={(e) => e.stopPropagation()}>{item.conjugation}</div>
                    )}
                    
                    <div className="word-meaning" onClick={(e) => e.stopPropagation()}>{item.meaning}</div>
                  </>
                )}

                {/* Primary/Secondary Class Badges & Priority Badge */}
                <div style={{display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '10px'}}>
                  {item.isCustom && (
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: '700',
                        padding: '3px 8px',
                        borderRadius: '10px',
                        background: 'rgba(16, 185, 129, 0.18)',
                        color: '#6ee7b7',
                        border: '1px solid rgba(16, 185, 129, 0.4)'
                      }}
                    >
                      ✨ Custom
                    </span>
                  )}
                  {(activeCategory === 'nouns' || activeCategory === 'verbs' || activeCategory === 'reflexive' || activeCategory === 'chunks' || activeCategory === 'tech') && item.primaryCategory && (
                    <span 
                      style={{
                        fontSize: '10px', 
                        fontWeight: '700', 
                        padding: '3px 8px', 
                        borderRadius: '10px', 
                        background: 'rgba(255, 255, 255, 0.05)', 
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-color)'
                      }}
                    >
                      🏷️ {item.primaryCategory}
                    </span>
                  )}
                  {(activeCategory === 'nouns' || activeCategory === 'verbs' || activeCategory === 'reflexive') && item.secondaryCategory && (
                    <span 
                      style={{
                        fontSize: '10px', 
                        fontWeight: '700', 
                        padding: '3px 8px', 
                        borderRadius: '10px', 
                        background: 'rgba(255, 255, 255, 0.02)', 
                        color: 'var(--text-muted)',
                        border: '1px dashed var(--border-color)'
                      }}
                    >
                      🏷️ {item.secondaryCategory}
                    </span>
                  )}
                  {item.priority && (
                    <span 
                      style={{
                        fontSize: '10px', 
                        fontWeight: '700', 
                        padding: '3px 8px', 
                        borderRadius: '10px', 
                        background: item.priority === 1 ? 'rgba(34, 197, 94, 0.15)' : (item.priority === 2 ? 'rgba(234, 179, 8, 0.15)' : (item.priority === 4 ? 'rgba(168, 85, 247, 0.15)' : (item.priority === 5 ? 'rgba(99, 102, 241, 0.15)' : (item.priority === 6 ? 'rgba(6, 182, 212, 0.15)' : 'rgba(239, 68, 68, 0.15)')))), 
                        color: item.priority === 1 ? '#22c55e' : (item.priority === 2 ? '#eab308' : (item.priority === 4 ? '#c084fc' : (item.priority === 5 ? '#818cf8' : (item.priority === 6 ? '#22d3ee' : '#ef4444')))),
                        border: `1px solid ${item.priority === 1 ? 'rgba(34, 197, 94, 0.25)' : (item.priority === 2 ? 'rgba(234, 179, 8, 0.25)' : (item.priority === 4 ? 'rgba(168, 85, 247, 0.25)' : (item.priority === 5 ? 'rgba(99, 102, 241, 0.25)' : (item.priority === 6 ? 'rgba(6, 182, 212, 0.25)' : 'rgba(239, 68, 68, 0.25)'))))}`,
                        textTransform: 'uppercase'
                      }}
                    >
                      {item.priority === 4 ? '🧩 Chunk · High' : (item.priority === 5 ? '🧩 Chunk · Low' : (item.priority === 6 ? '💻 Tech' : `⚡ ${item.priority === 1 ? 'High' : (item.priority === 2 ? 'Med' : 'Low')}`))}
                    </span>
                  )}
                </div>
                
                {isExpanded && item.examples && item.examples.length > 0 && (
                  <div className="word-example-section animate-fade-in" onClick={(e) => e.stopPropagation()} style={{marginTop: '12px'}}>
                    {item.examples.map((ex, exIdx) => (
                      <div key={exIdx} className="example-item" style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', margin: '8px 0'}}>
                        <div style={{flexGrow: 1, textAlign: 'left'}}>
                          <p className="example-de" style={{margin: 0}}>🇩🇪 {ex.de}</p>
                          <p className="example-en" style={{margin: '2px 0 0'}}>🇬🇧 {ex.en}</p>
                        </div>
                        <button 
                          className="sound-btn" 
                          onClick={(e) => speakSentence(e, ex.de)} 
                          title="Listen to sentence"
                        >
                          🔊
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                
                {isExpanded && (!item.examples || item.examples.length === 0) && (
                  <div className="word-example-section text-muted" style={{fontSize: '12px', fontStyle: 'italic', marginTop: '12px'}}>
                    No usage examples listed for this word.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {filteredWords.length > visibleCount && (
        <div style={{ display: 'flex', justifyContent: 'center', margin: '24px 0 12px' }}>
          <button
            onClick={() => setVisibleCount(prev => prev + 50)}
            className="nav-button active"
            style={{
              padding: '12px 24px',
              borderRadius: '12px',
              fontSize: '14px',
              fontWeight: '700',
              background: 'linear-gradient(135deg, var(--color-conn), var(--color-verb))',
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
              boxShadow: 'var(--shadow-premium)',
              width: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            📂 Load More Words ({filteredWords.length - visibleCount} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
