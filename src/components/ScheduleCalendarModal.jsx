import React, { useState, useEffect, useMemo } from 'react';

// Timeline runs chronologically from 9:00 AM (540 min) to 1:00 AM next day (1500 min)
const START_HOUR = 9;
const END_HOUR = 25; // 25 = 1:00 AM
const HOUR_HEIGHT = 64; // px per hour

export const CATEGORY_META = {
  wakeup: {
    label: 'Wakeup',
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.16)',
    border: 'rgba(251, 191, 36, 0.5)',
    icon: '☀️'
  },
  active: {
    label: 'Active Listening',
    color: '#3b82f6',
    bg: 'rgba(59, 130, 246, 0.2)',
    border: 'rgba(59, 130, 246, 0.55)',
    icon: '🎧'
  },
  speaking: {
    label: 'Speaking',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.2)',
    border: 'rgba(16, 185, 129, 0.55)',
    icon: '🗣️'
  },
  passive: {
    label: 'Passive Listening',
    color: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.2)',
    border: 'rgba(168, 85, 247, 0.55)',
    icon: '🍳'
  },
  star: {
    label: 'STAR',
    color: '#f97316',
    bg: 'rgba(249, 115, 22, 0.2)',
    border: 'rgba(249, 115, 22, 0.55)',
    icon: '⭐'
  }
};

// Daily recurring schedule (minutes from midnight; >= 1440 means after midnight)
export const DAILY_EVENTS = [
  {
    id: 'wakeup',
    title: 'Wakeup',
    startMin: 9 * 60,
    endMin: 9 * 60 + 30,
    category: 'wakeup',
    isMilestone: true
  },
  {
    id: 'active-1',
    title: 'Active Listening',
    startMin: 10 * 60,
    endMin: 11 * 60,
    category: 'active'
  },
  {
    id: 'speaking-1',
    title: 'Speaking',
    startMin: 11 * 60 + 30,
    endMin: 12 * 60 + 30,
    category: 'speaking'
  },
  {
    id: 'cooking-passive',
    title: 'Cooking (Passive Listening)',
    startMin: 13 * 60,
    endMin: 14 * 60,
    category: 'passive'
  },
  {
    id: 'active-2',
    title: 'Active Listening',
    startMin: 15 * 60,
    endMin: 15 * 60 + 30,
    category: 'active'
  },
  {
    id: 'speaking-2',
    title: 'Speaking',
    startMin: 16 * 60,
    endMin: 16 * 60 + 30,
    category: 'speaking'
  },
  {
    id: 'active-3',
    title: 'Active Listening (with smoothie)',
    startMin: 19 * 60,
    endMin: 19 * 60 + 30,
    category: 'active'
  },
  {
    id: 'star',
    title: 'STAR',
    startMin: 20 * 60,
    endMin: 22 * 60,
    category: 'star'
  },
  {
    id: 'speaking-3',
    title: 'Speaking',
    startMin: 24 * 60,
    endMin: 24 * 60 + 30,
    category: 'speaking'
  }
];

function formatHourLabel(hour24) {
  const h = hour24 % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

export function formatTime(totalMin) {
  const m = totalMin % (24 * 60);
  const h24 = Math.floor(m / 60);
  const mins = m % 60;
  const suffix = h24 < 12 ? 'AM' : 'PM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return mins === 0 ? `${h12}:00 ${suffix}` : `${h12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function formatDuration(startMin, endMin) {
  const mins = endMin - startMin;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
  }
  return `${mins}m`;
}

function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function getMonday(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export default function ScheduleCalendarModal({
  isOpen,
  onClose,
  alarmEnabled = true,
  onToggleAlarm,
  onTestAlarm
}) {
  const [now, setNow] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [viewMode, setViewMode] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return 'day';
    return 'week';
  });
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [hiddenCategories, setHiddenCategories] = useState(() => new Set());
  const [isNarrow, setIsNarrow] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 900 : false));

  useEffect(() => {
    if (!isOpen) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 60000);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (selectedEvent) setSelectedEvent(null);
        else onClose();
      }
    };
    const onResize = () => setIsNarrow(window.innerWidth < 900);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      clearInterval(id);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [isOpen, onClose, selectedEvent]);

  const hours = useMemo(() => {
    const arr = [];
    for (let h = START_HOUR; h <= END_HOUR; h++) arr.push(h);
    return arr;
  }, []);

  const visibleEvents = useMemo(
    () => DAILY_EVENTS.filter(ev => !hiddenCategories.has(ev.category)),
    [hiddenCategories]
  );

  // Totals by study category
  const categoryTotals = useMemo(() => {
    const totals = { active: 0, speaking: 0, passive: 0, star: 0 };
    DAILY_EVENTS.forEach(ev => {
      if (ev.category in totals) {
        totals[ev.category] += ev.endMin - ev.startMin;
      }
    });
    return totals;
  }, []);

  const totalStudyMin = Object.values(categoryTotals).reduce((a, b) => a + b, 0);

  // Columns based on viewMode
  const columns = useMemo(() => {
    if (viewMode === 'day') {
      return [new Date(selectedDate)];
    }
    const monday = getMonday(selectedDate);
    const count = viewMode === 'workweek' ? 5 : 7;
    return Array.from({ length: count }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, [selectedDate, viewMode]);

  // Mini month calendar cells
  const miniMonth = useMemo(() => {
    const year = selectedDate.getFullYear();
    const month = selectedDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7; // Mon=0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
    return {
      label: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      cells
    };
  }, [selectedDate]);

  // Current time indicator position relative to 9:00 AM -> 1:00 AM timeline
  const rawMinutesNow = now.getHours() * 60 + now.getMinutes();
  const adjustedNowMin = rawMinutesNow < START_HOUR * 60 ? rawMinutesNow + 24 * 60 : rawMinutesNow;
  const isNowInRange = adjustedNowMin >= START_HOUR * 60 && adjustedNowMin <= END_HOUR * 60;
  const nowTopPx = ((adjustedNowMin - START_HOUR * 60) / 60) * HOUR_HEIGHT;

  const activeNowEvent = useMemo(
    () => DAILY_EVENTS.find(ev => adjustedNowMin >= ev.startMin && adjustedNowMin < ev.endMin) || null,
    [adjustedNowMin]
  );

  const nextUpEvent = useMemo(
    () => DAILY_EVENTS.find(ev => ev.startMin > adjustedNowMin) || DAILY_EVENTS[0],
    [adjustedNowMin]
  );

  const toggleCategory = (cat) => {
    setHiddenCategories(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const shiftRange = (dir) => {
    const d = new Date(selectedDate);
    if (viewMode === 'day') d.setDate(d.getDate() + dir);
    else d.setDate(d.getDate() + dir * 7);
    setSelectedDate(d);
  };

  const headerTitle = useMemo(() => {
    if (viewMode === 'day') {
      return selectedDate.toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric'
      });
    }
    const first = columns[0];
    const last = columns[columns.length - 1];
    if (first.getMonth() === last.getMonth()) {
      return `${first.toLocaleDateString(undefined, { month: 'long' })} ${first.getDate()}–${last.getDate()}, ${last.getFullYear()}`;
    }
    return `${first.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${last.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  }, [viewMode, selectedDate, columns]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: '#0b1120',
        color: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'inherit',
        overflow: 'hidden'
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Daily Schedule Calendar"
    >
      {/* Outlook-style Top Ribbon / Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '10px 18px',
          background: '#111827',
          borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
          flexWrap: 'wrap',
          flexShrink: 0
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '800', fontSize: '16px' }}>
            <span
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '15px'
              }}
            >
              📅
            </span>
            <span>Calendar</span>
          </div>

          <button
            type="button"
            onClick={() => setSelectedDate(new Date())}
            style={{
              padding: '5px 12px',
              borderRadius: '6px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'rgba(255,255,255,0.05)',
              color: '#f8fafc',
              fontSize: '12.5px',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            Today
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              type="button"
              onClick={() => shiftRange(-1)}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                background: 'transparent',
                color: '#cbd5e1',
                cursor: 'pointer',
                fontSize: '14px'
              }}
              title="Previous"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => shiftRange(1)}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                background: 'transparent',
                color: '#cbd5e1',
                cursor: 'pointer',
                fontSize: '14px'
              }}
              title="Next"
            >
              ›
            </button>
          </div>

          <div style={{ fontSize: '14.5px', fontWeight: '700', color: '#e2e8f0' }}>
            {headerTitle}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Status chip: Now / Next */}
          {activeNowEvent ? (
            <div
              style={{
                fontSize: '12px',
                fontWeight: '700',
                padding: '4px 10px',
                borderRadius: '999px',
                background: CATEGORY_META[activeNowEvent.category].bg,
                border: `1px solid ${CATEGORY_META[activeNowEvent.category].border}`,
                color: CATEGORY_META[activeNowEvent.category].color
              }}
            >
              ● Now: {activeNowEvent.title}
            </div>
          ) : nextUpEvent ? (
            <div
              style={{
                fontSize: '12px',
                fontWeight: '600',
                padding: '4px 10px',
                borderRadius: '999px',
                background: 'rgba(148, 163, 184, 0.12)',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                color: '#cbd5e1'
              }}
            >
              Next: {nextUpEvent.title} ({formatTime(nextUpEvent.startMin)})
            </div>
          ) : null}

          {/* Alarm Toggle & Test */}
          {onToggleAlarm && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <button
                type="button"
                onClick={onToggleAlarm}
                style={{
                  padding: '5px 10px',
                  borderRadius: '8px',
                  border: alarmEnabled
                    ? '1px solid rgba(16, 185, 129, 0.5)'
                    : '1px solid rgba(148, 163, 184, 0.3)',
                  background: alarmEnabled
                    ? 'rgba(16, 185, 129, 0.16)'
                    : 'rgba(255, 255, 255, 0.04)',
                  color: alarmEnabled ? '#6ee7b7' : '#94a3b8',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
                title="Toggle alarm chime when a scheduled event starts"
              >
                {alarmEnabled ? '🔔 Alarm: ON' : '🔕 Alarm: OFF'}
              </button>
              {alarmEnabled && onTestAlarm && (
                <button
                  type="button"
                  onClick={onTestAlarm}
                  style={{
                    padding: '5px 8px',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.25)',
                    background: 'rgba(255,255,255,0.05)',
                    color: '#cbd5e1',
                    fontSize: '11.5px',
                    fontWeight: '600',
                    cursor: 'pointer'
                  }}
                  title="Play test alarm chime (also unlocks browser audio)"
                >
                  Test
                </button>
              )}
            </div>
          )}

          {/* View Switcher */}
          <div
            style={{
              display: 'inline-flex',
              background: 'rgba(255,255,255,0.05)',
              borderRadius: '8px',
              padding: '2px',
              border: '1px solid rgba(148, 163, 184, 0.25)'
            }}
          >
            {[
              { id: 'day', label: 'Day' },
              { id: 'workweek', label: 'Work Week' },
              { id: 'week', label: 'Week' }
            ].map(v => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: 'none',
                  background: viewMode === v.id ? '#2563eb' : 'transparent',
                  color: viewMode === v.id ? '#fff' : '#94a3b8',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                {v.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              background: 'rgba(239, 68, 68, 0.14)',
              color: '#fca5a5',
              fontSize: '12.5px',
              fontWeight: '700',
              cursor: 'pointer'
            }}
          >
            ✕ Close
          </button>
        </div>
      </div>

      {/* Main Body: Left Sidebar + Right Time Grid */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Outlook-like Left Sidebar */}
        {!isNarrow && (
          <aside
            style={{
              width: '260px',
              flexShrink: 0,
              background: '#0f172a',
              borderRight: '1px solid rgba(148, 163, 184, 0.18)',
              padding: '16px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              overflowY: 'auto'
            }}
          >
            {/* Mini Month Calendar */}
            <div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: '#e2e8f0', marginBottom: '10px', textAlign: 'center' }}>
                {miniMonth.label}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', textAlign: 'center', marginBottom: '6px' }}>
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, idx) => (
                  <div key={idx} style={{ fontSize: '10.5px', fontWeight: '700', color: '#64748b' }}>
                    {d}
                  </div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
                {miniMonth.cells.map((cell, idx) => {
                  if (!cell) return <div key={idx} />;
                  const isTodayCell = isSameDay(cell, now);
                  const isSelectedCell = isSameDay(cell, selectedDate);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedDate(cell)}
                      style={{
                        height: '28px',
                        borderRadius: '999px',
                        border: isSelectedCell && !isTodayCell ? '1px solid #3b82f6' : 'none',
                        background: isTodayCell ? '#2563eb' : isSelectedCell ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                        color: isTodayCell ? '#fff' : '#cbd5e1',
                        fontSize: '11.5px',
                        fontWeight: isTodayCell || isSelectedCell ? '800' : '500',
                        cursor: 'pointer'
                      }}
                    >
                      {cell.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Filters & Daily Breakdown */}
            <div>
              <div style={{ fontSize: '11px', fontWeight: '800', color: '#94a3b8', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '10px' }}>
                My Schedule · {totalStudyMin / 60}h/day
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {Object.entries(CATEGORY_META).map(([key, meta]) => {
                  const isHidden = hiddenCategories.has(key);
                  const mins = categoryTotals[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleCategory(key)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '7px 9px',
                        borderRadius: '8px',
                        border: '1px solid rgba(148, 163, 184, 0.14)',
                        background: isHidden ? 'transparent' : 'rgba(255,255,255,0.03)',
                        opacity: isHidden ? 0.45 : 1,
                        cursor: 'pointer',
                        color: '#e2e8f0',
                        fontSize: '12px',
                        fontWeight: '600'
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          style={{
                            width: '10px',
                            height: '10px',
                            borderRadius: '3px',
                            background: isHidden ? 'transparent' : meta.color,
                            border: `2px solid ${meta.color}`
                          }}
                        />
                        <span>{meta.label}</span>
                      </span>
                      {mins > 0 && (
                        <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: '700' }}>
                          {mins / 60}h
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Event Details OR Quick Agenda */}
            <div
              style={{
                borderTop: '1px solid rgba(148, 163, 184, 0.16)',
                paddingTop: '14px'
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: '800', color: '#94a3b8', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '8px' }}>
                {selectedEvent ? 'Block Details' : 'Daily Timeline'}
              </div>
              {selectedEvent ? (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: CATEGORY_META[selectedEvent.category].bg,
                    border: `1px solid ${CATEGORY_META[selectedEvent.category].border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}
                >
                  <div style={{ fontSize: '13.5px', fontWeight: '800', color: '#fff' }}>
                    {CATEGORY_META[selectedEvent.category].icon} {selectedEvent.title}
                  </div>
                  <div style={{ fontSize: '12px', color: '#e2e8f0' }}>
                    {formatTime(selectedEvent.startMin)} – {formatTime(selectedEvent.endMin)}
                  </div>
                  <div style={{ fontSize: '11px', color: '#cbd5e1' }}>
                    Duration: {formatDuration(selectedEvent.startMin, selectedEvent.endMin)} · Repeats daily
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(null)}
                    style={{
                      marginTop: '6px',
                      alignSelf: 'flex-start',
                      fontSize: '11px',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      border: '1px solid rgba(255,255,255,0.2)',
                      background: 'rgba(0,0,0,0.25)',
                      color: '#fff',
                      cursor: 'pointer'
                    }}
                  >
                    Show full list
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  {DAILY_EVENTS.map(ev => {
                    const meta = CATEGORY_META[ev.category];
                    return (
                      <div
                        key={ev.id}
                        style={{
                          fontSize: '11.5px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '6px',
                          color: '#cbd5e1'
                        }}
                      >
                        <span style={{ color: meta.color, fontWeight: '700', whiteSpace: 'nowrap' }}>
                          {formatTime(ev.startMin).replace(':00 ', '')}
                        </span>
                        <span style={{ textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {ev.title}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Right Scrollable Outlook Time Grid */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
          {/* Column Day Headers */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `64px repeat(${columns.length}, minmax(0, 1fr))`,
              background: '#0f172a',
              borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
              flexShrink: 0
            }}
          >
            <div style={{ fontSize: '10px', color: '#64748b', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: '6px' }}>
              GMT{now.getTimezoneOffset() <= 0 ? `+${-now.getTimezoneOffset() / 60}` : -now.getTimezoneOffset() / 60}
            </div>
            {columns.map((col, idx) => {
              const isTodayCol = isSameDay(col, now);
              return (
                <div
                  key={idx}
                  style={{
                    padding: '8px 6px',
                    textAlign: 'center',
                    borderLeft: '1px solid rgba(148, 163, 184, 0.14)',
                    background: isTodayCol ? 'rgba(37, 99, 235, 0.1)' : 'transparent'
                  }}
                >
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: '700',
                      textTransform: 'uppercase',
                      color: isTodayCol ? '#60a5fa' : '#94a3b8'
                    }}
                  >
                    {col.toLocaleDateString(undefined, { weekday: 'short' })}
                  </div>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '30px',
                      height: '30px',
                      marginTop: '2px',
                      borderRadius: '999px',
                      background: isTodayCol ? '#2563eb' : 'transparent',
                      color: isTodayCol ? '#fff' : '#f1f5f9',
                      fontSize: '15px',
                      fontWeight: '800'
                    }}
                  >
                    {col.getDate()}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Scrollable Hours & Event Blocks */}
          <div style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `64px repeat(${columns.length}, minmax(0, 1fr))`,
                height: `${(END_HOUR - START_HOUR + 1) * HOUR_HEIGHT}px`,
                position: 'relative'
              }}
            >
              {/* Left Hour Axis */}
              <div style={{ position: 'relative', background: '#0b1120' }}>
                {hours.map((h, i) => (
                  <div
                    key={h}
                    style={{
                      position: 'absolute',
                      top: `${i * HOUR_HEIGHT - 8}px`,
                      right: '8px',
                      fontSize: '10.5px',
                      fontWeight: '600',
                      color: '#64748b',
                      userSelect: 'none'
                    }}
                  >
                    {i === 0 ? formatHourLabel(h) : formatHourLabel(h)}
                  </div>
                ))}
              </div>

              {/* Day Columns */}
              {columns.map((col, colIdx) => {
                const isTodayCol = isSameDay(col, now);
                return (
                  <div
                    key={colIdx}
                    style={{
                      position: 'relative',
                      borderLeft: '1px solid rgba(148, 163, 184, 0.14)',
                      background: isTodayCol ? 'rgba(37, 99, 235, 0.03)' : 'transparent'
                    }}
                  >
                    {/* Horizontal hour lines + subtle half-hour dashed lines */}
                    {hours.map((h, i) => (
                      <React.Fragment key={h}>
                        <div
                          style={{
                            position: 'absolute',
                            top: `${i * HOUR_HEIGHT}px`,
                            left: 0,
                            right: 0,
                            borderTop: '1px solid rgba(148, 163, 184, 0.14)',
                            pointerEvents: 'none'
                          }}
                        />
                        {i < hours.length - 1 && (
                          <div
                            style={{
                              position: 'absolute',
                              top: `${i * HOUR_HEIGHT + HOUR_HEIGHT / 2}px`,
                              left: 0,
                              right: 0,
                              borderTop: '1px dashed rgba(148, 163, 184, 0.07)',
                              pointerEvents: 'none'
                            }}
                          />
                        )}
                      </React.Fragment>
                    ))}

                    {/* Current-time red indicator */}
                    {isTodayCol && isNowInRange && (
                      <div
                        style={{
                          position: 'absolute',
                          top: `${nowTopPx}px`,
                          left: 0,
                          right: 0,
                          height: '2px',
                          background: '#ef4444',
                          zIndex: 5,
                          pointerEvents: 'none'
                        }}
                      >
                        <div
                          style={{
                            position: 'absolute',
                            left: '-5px',
                            top: '-4px',
                            width: '10px',
                            height: '10px',
                            borderRadius: '999px',
                            background: '#ef4444'
                          }}
                        />
                      </div>
                    )}

                    {/* Event Blocks */}
                    {visibleEvents.map(ev => {
                      const meta = CATEGORY_META[ev.category];
                      const top = ((ev.startMin - START_HOUR * 60) / 60) * HOUR_HEIGHT;
                      const height = Math.max(26, ((ev.endMin - ev.startMin) / 60) * HOUR_HEIGHT - 2);
                      const isCompact = ev.endMin - ev.startMin <= 30;
                      const isCurrent = isTodayCol && adjustedNowMin >= ev.startMin && adjustedNowMin < ev.endMin;

                      return (
                        <button
                          key={`${colIdx}-${ev.id}`}
                          type="button"
                          onClick={() => setSelectedEvent(ev)}
                          style={{
                            position: 'absolute',
                            top: `${top + 1}px`,
                            left: '4px',
                            right: '4px',
                            height: `${height}px`,
                            borderRadius: '6px',
                            border: `1px solid ${isCurrent ? '#fff' : meta.border}`,
                            borderLeft: `4px solid ${meta.color}`,
                            background: meta.bg,
                            color: '#f8fafc',
                            padding: isCompact ? '3px 7px' : '6px 8px',
                            textAlign: 'left',
                            cursor: 'pointer',
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: isCompact ? 'row' : 'column',
                            alignItems: isCompact ? 'center' : 'flex-start',
                            justifyContent: isCompact ? 'space-between' : 'flex-start',
                            gap: isCompact ? '6px' : '2px',
                            boxShadow: isCurrent ? `0 0 12px ${meta.border}` : '0 2px 6px rgba(0,0,0,0.2)',
                            zIndex: isCurrent ? 4 : 2,
                            boxSizing: 'border-box'
                          }}
                          title={`${ev.title} (${formatTime(ev.startMin)} – ${formatTime(ev.endMin)})`}
                        >
                          <div
                            style={{
                              fontSize: isCompact ? '11px' : '12px',
                              fontWeight: '800',
                              lineHeight: 1.2,
                              whiteSpace: isCompact ? 'nowrap' : 'normal',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              maxWidth: '100%'
                            }}
                          >
                            {meta.icon} {ev.title}
                          </div>
                          <div
                            style={{
                              fontSize: '10px',
                              color: '#e2e8f0',
                              opacity: 0.9,
                              whiteSpace: 'nowrap',
                              flexShrink: 0
                            }}
                          >
                            {isCompact
                              ? formatTime(ev.startMin).replace(':00 ', '')
                              : `${formatTime(ev.startMin)} – ${formatTime(ev.endMin)} · ${formatDuration(ev.startMin, ev.endMin)}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
