import React, { useState, useMemo } from 'react';
import { WORD_CHUNKS_DATA } from '../data/wordChunksData';
import { TECH_TERMS_DATA } from '../data/techTermsData';
import { getWordEditKey, applyWordEditsToList } from '../utils/wordEdits';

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
  onResetWordEdit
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

  // Get active word list
  const activeWords = useMemo(() => {
    if (activeCategory === 'chunks') return applyWordEditsToList(WORD_CHUNKS_DATA, wordEdits);
    if (activeCategory === 'tech') return applyWordEditsToList(TECH_TERMS_DATA, wordEdits);
    return vocabData[activeCategory] || [];
  }, [vocabData, activeCategory, wordEdits]);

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
            🧩 Word Chunks ({WORD_CHUNKS_DATA.length})
          </button>
          <button 
            className={`nav-button ${activeCategory === 'tech' ? 'active' : ''}`}
            onClick={() => { setActiveCategory('tech'); setSearchQuery(''); }}
          >
            💻 Tech Terms ({TECH_TERMS_DATA.length})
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

      {/* Word Count Indicator */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '0 10px',
        margin: '12px 0 16px',
        fontSize: '13px',
        color: 'var(--text-secondary)'
      }}>
        <span>Showing <strong>{filteredWords.length}</strong> {filteredWords.length === 1 ? 'word' : 'words'}</span>
      </div>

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
