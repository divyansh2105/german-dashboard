import React, { useState, useMemo, useEffect } from 'react';
import {
  LOG_METRICS,
  getTodayDateKey,
  shiftDateKey,
  getWeekDateKeys,
  formatMinutesAsHours,
  normalizeDayLog
} from '../utils/practiceLogs';

const EXERCISE_TYPE_META = {
  all: { label: 'All Modes', icon: '🌐', color: '#38bdf8' },
  interview: { label: 'Interview', icon: '💼', color: '#a855f7' },
  fluency: { label: 'Fluency', icon: '⚡', color: '#22c55e' },
  conversation: { label: 'Conversation', icon: '💬', color: '#3b82f6' },
  paragraph: { label: 'Paragraph', icon: '📝', color: '#f59e0b' },
  compression: { label: 'Compression', icon: '⏱️', color: '#ec4899' }
};

const CHART_METRICS = [
  { id: 'wpm', label: 'WPM', unit: ' WPM', color: '#38bdf8' },
  { id: 'netWpm', label: 'Net WPM', unit: ' WPM', color: '#22c55e' },
  { id: 'pauseRatePct', label: 'Pause Rate %', unit: '%', color: '#f59e0b' },
  { id: 'clarityPct', label: 'Clarity %', unit: '%', color: '#c084fc' }
];

function avgMetric(arr, key) {
  const vals = arr.map(x => x?.[key]).filter(v => typeof v === 'number' && !Number.isNaN(v));
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function getDayTotalMinutes(dayLog) {
  if (!dayLog) return 0;
  return LOG_METRICS.reduce((sum, m) => sum + (dayLog[m.key] || 0), 0);
}

export default function Logging({ practiceLogs = {}, onUpdateDayLog, speakingHistory = [] }) {
  const todayKey = getTodayDateKey();
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [exerciseFilter, setExerciseFilter] = useState('all');
  const [chartMetric, setChartMetric] = useState('wpm');
  const [hoursDraft, setHoursDraft] = useState({});

  const dayLog = useMemo(
    () => normalizeDayLog(selectedDate, practiceLogs[selectedDate]),
    [practiceLogs, selectedDate]
  );

  // Sync numeric hours input drafts when selectedDate or stored dayLog changes
  useEffect(() => {
    const next = {};
    LOG_METRICS.forEach(m => {
      const hrs = Number(((dayLog[m.key] || 0) / 60).toFixed(2));
      next[m.key] = String(hrs);
    });
    setHoursDraft(next);
  }, [dayLog]);

  const adjustMetric = (metricKey, deltaMin) => {
    if (!onUpdateDayLog) return;
    const currentMin = dayLog[metricKey] || 0;
    const nextMin = Math.max(0, Math.min(24 * 60, currentMin + deltaMin));
    onUpdateDayLog(selectedDate, { [metricKey]: nextMin });
  };

  const commitHoursInput = (metricKey, rawValue) => {
    if (!onUpdateDayLog) return;
    const parsed = parseFloat(rawValue);
    if (Number.isNaN(parsed) || parsed < 0) {
      const resetHrs = Number(((dayLog[metricKey] || 0) / 60).toFixed(2));
      setHoursDraft(prev => ({ ...prev, [metricKey]: String(resetHrs) }));
      return;
    }
    const clampedMin = Math.max(0, Math.min(24 * 60, Math.round(parsed * 60)));
    onUpdateDayLog(selectedDate, { [metricKey]: clampedMin });
  };

  // Daily target totals (Active Listening 2h + Passive Listening 1h + Speaking 2h + STAR Ques 2h = 7h)
  const dailySummary = useMemo(() => {
    const dailyTargeted = LOG_METRICS.filter(m => typeof m.dailyTargetMin === 'number' && m.dailyTargetMin > 0);
    const totalTargetMin = dailyTargeted.reduce((s, m) => s + m.dailyTargetMin, 0);
    const totalDoneMin = dailyTargeted.reduce((s, m) => s + (dayLog[m.key] || 0), 0);
    const allDayMin = getDayTotalMinutes(dayLog);
    const pct = totalTargetMin > 0 ? Math.min(100, Math.round((totalDoneMin / totalTargetMin) * 100)) : 0;
    return { totalTargetMin, totalDoneMin, allDayMin, pct };
  }, [dayLog]);

  // Weekly totals (Mon-Sun of selectedDate's week)
  const weekInfo = useMemo(() => getWeekDateKeys(selectedDate), [selectedDate]);
  const weeklyTotals = useMemo(() => {
    const byMetric = {};
    LOG_METRICS.forEach(m => { byMetric[m.key] = 0; });
    weekInfo.keys.forEach(dk => {
      const entry = practiceLogs[dk];
      if (!entry) return;
      LOG_METRICS.forEach(m => {
        byMetric[m.key] += entry[m.key] || 0;
      });
    });
    const totalTargetMin = LOG_METRICS.reduce((s, m) => s + (m.weeklyTargetMin || 0), 0);
    const totalDoneMin = LOG_METRICS.reduce((s, m) => s + (byMetric[m.key] || 0), 0);
    const pct = totalTargetMin > 0 ? Math.min(100, Math.round((totalDoneMin / totalTargetMin) * 100)) : 0;
    return { byMetric, totalTargetMin, totalDoneMin, pct };
  }, [practiceLogs, weekInfo]);

  // Overall logging stats (streak, all-time hours, daily avg, recent logged days)
  const overallLoggingStats = useMemo(() => {
    const activeDays = Object.keys(practiceLogs)
      .filter(dk => getDayTotalMinutes(practiceLogs[dk]) > 0)
      .sort((a, b) => b.localeCompare(a));

    const activeSet = new Set(activeDays);
    let streak = 0;
    let cursor = activeSet.has(todayKey) ? todayKey : shiftDateKey(todayKey, -1);
    while (activeSet.has(cursor)) {
      streak += 1;
      cursor = shiftDateKey(cursor, -1);
    }

    const allTimeByMetric = {};
    LOG_METRICS.forEach(m => { allTimeByMetric[m.key] = 0; });
    let allTimeMin = 0;
    activeDays.forEach(dk => {
      const entry = practiceLogs[dk];
      LOG_METRICS.forEach(m => {
        const val = entry[m.key] || 0;
        allTimeByMetric[m.key] += val;
        allTimeMin += val;
      });
    });

    const avgActiveDayMin = activeDays.length > 0 ? Math.round(allTimeMin / activeDays.length) : 0;
    return {
      streak,
      activeDayCount: activeDays.length,
      allTimeMin,
      allTimeByMetric,
      avgActiveDayMin,
      recentDays: activeDays.slice(0, 14)
    };
  }, [practiceLogs, todayKey]);

  // Speaking WPM & Pause Rate stats (from speakingHistory)
  const filteredSpeaking = useMemo(() => {
    const sorted = [...speakingHistory].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    if (exerciseFilter === 'all') return sorted;
    return sorted.filter(item => item.exerciseType === exerciseFilter);
  }, [speakingHistory, exerciseFilter]);

  const speakingSummary = useMemo(() => {
    const audioSessions = filteredSpeaking.filter(s => s.hasAudio);
    const totalDurationSec = audioSessions.reduce((sum, s) => sum + (s.totalDurationSec || 0), 0);

    const avgWpm = avgMetric(audioSessions, 'wpm');
    const avgNetWpm = avgMetric(audioSessions, 'netWpm');
    const avgPauseRate = avgMetric(audioSessions, 'pauseRatePct');
    const avgLongestPause = avgMetric(audioSessions, 'longestPauseSec');
    const avgClarity = avgMetric(audioSessions, 'clarityPct');
    const avgFillers = avgMetric(filteredSpeaking, 'fillerCount');

    const recent5 = audioSessions.slice(0, 5);
    const prev5 = audioSessions.slice(5, 10);
    const wpmDelta = recent5.length > 0 && prev5.length > 0
      ? Math.round((avgMetric(recent5, 'wpm') || 0) - (avgMetric(prev5, 'wpm') || 0))
      : null;
    const pauseDelta = recent5.length > 0 && prev5.length > 0
      ? Math.round((avgMetric(recent5, 'pauseRatePct') || 0) - (avgMetric(prev5, 'pauseRatePct') || 0))
      : null;

    return {
      totalSessions: filteredSpeaking.length,
      audioCount: audioSessions.length,
      totalMinutes: (totalDurationSec / 60).toFixed(1),
      avgWpm: avgWpm !== null ? Math.round(avgWpm) : null,
      avgNetWpm: avgNetWpm !== null ? Math.round(avgNetWpm) : null,
      avgPauseRate: avgPauseRate !== null ? Math.round(avgPauseRate) : null,
      avgLongestPause: avgLongestPause !== null ? avgLongestPause.toFixed(1) : null,
      avgClarity: avgClarity !== null ? Math.round(avgClarity) : null,
      avgFillers: avgFillers !== null ? avgFillers.toFixed(1) : null,
      wpmDelta,
      pauseDelta
    };
  }, [filteredSpeaking]);

  const chartPoints = useMemo(() => {
    const activeMetricMeta = CHART_METRICS.find(m => m.id === chartMetric) || CHART_METRICS[0];
    const recentAudio = filteredSpeaking
      .filter(s => s.hasAudio && typeof s[chartMetric] === 'number')
      .slice(0, 20)
      .reverse();

    if (recentAudio.length === 0) return { points: [], polyline: '', minVal: 0, maxVal: 100, metricMeta: activeMetricMeta, W: 640, H: 160 };

    const vals = recentAudio.map(s => s[chartMetric]);
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const pad = Math.max(5, Math.round((rawMax - rawMin) * 0.15));
    const minVal = Math.max(0, rawMin - pad);
    const maxVal = rawMax + pad;
    const span = Math.max(1, maxVal - minVal);

    const W = 640;
    const H = 160;
    const padX = 28;
    const padY = 18;
    const innerW = W - padX * 2;
    const innerH = H - padY * 2;

    const points = recentAudio.map((item, idx) => {
      const x = recentAudio.length === 1 ? W / 2 : padX + (idx / (recentAudio.length - 1)) * innerW;
      const y = padY + (1 - (item[chartMetric] - minVal) / span) * innerH;
      return {
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        value: item[chartMetric],
        date: item.date,
        label: item.label || item.exerciseType
      };
    });

    const polyline = points.map(p => `${p.x},${p.y}`).join(' ');
    return { points, polyline, minVal, maxVal, metricMeta: activeMetricMeta, W, H };
  }, [filteredSpeaking, chartMetric]);

  return (
    <div className="stats-layout animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Top Header + Date Picker */}
      <div className="glass-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 className="section-title" style={{ margin: 0 }}>📊 Daily &amp; Weekly Practice Logging</h2>
          <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
            Log your daily hours as you go — edit any day anytime. Synced automatically with your sync code.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="nav-button"
            onClick={() => setSelectedDate(prev => shiftDateKey(prev, -1))}
            style={{ padding: '6px 12px', fontSize: '12.5px' }}
          >
            ← Prev Day
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => { if (e.target.value) setSelectedDate(e.target.value); }}
            style={{
              padding: '6px 10px',
              borderRadius: '10px',
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid var(--border-color)',
              color: '#fff',
              fontSize: '13px',
              fontWeight: '600'
            }}
          />
          <button
            type="button"
            className="nav-button"
            onClick={() => setSelectedDate(prev => shiftDateKey(prev, 1))}
            style={{ padding: '6px 12px', fontSize: '12.5px' }}
          >
            Next Day →
          </button>
          {selectedDate !== todayKey && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayKey)}
              style={{
                padding: '6px 12px',
                borderRadius: '10px',
                background: 'rgba(56, 189, 248, 0.2)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#7dd3fc',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer'
              }}
            >
              Today
            </button>
          )}
        </div>
      </div>

      {/* Quick Logger for Selected Date */}
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#fff' }}>
            ✏️ Log Hours for {selectedDate === todayKey ? `Today (${selectedDate})` : selectedDate}
          </h3>
          <span style={{ fontSize: '12.5px', fontWeight: '700', color: '#6ee7b7' }}>
            Total Logged: {formatMinutesAsHours(dailySummary.allDayMin)}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {LOG_METRICS.map(m => {
            const mins = dayLog[m.key] || 0;
            const targetMin = m.dailyTargetMin;
            const pct = targetMin ? Math.min(100, Math.round((mins / targetMin) * 100)) : null;
            const met = targetMin ? mins >= targetMin : false;
            return (
              <div
                key={m.key}
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'rgba(255,255,255,0.03)',
                  border: met ? `1px solid ${m.color}` : '1px solid rgba(255,255,255,0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '17px' }}>{m.icon}</span>
                    <span style={{ fontSize: '14px', fontWeight: '700', color: '#fff' }}>{m.label}</span>
                    <span style={{
                      fontSize: '11.5px',
                      fontWeight: '700',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: 'rgba(255,255,255,0.06)',
                      color: m.color
                    }}>
                      {formatMinutesAsHours(mins)}
                      {targetMin ? ` / ${formatMinutesAsHours(targetMin)} daily` : ` (Weekly: ${formatMinutesAsHours(m.weeklyTargetMin)})`}
                    </span>
                    {met && <span title="Daily target reached">✅</span>}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => adjustMetric(m.key, -15)}
                      disabled={mins === 0}
                      style={{
                        padding: '5px 9px',
                        borderRadius: '8px',
                        background: 'rgba(239, 68, 68, 0.14)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        color: '#fca5a5',
                        fontSize: '11.5px',
                        fontWeight: '700',
                        cursor: mins === 0 ? 'not-allowed' : 'pointer',
                        opacity: mins === 0 ? 0.45 : 1
                      }}
                    >
                      -15m
                    </button>
                    {[
                      { label: '+15m', delta: 15 },
                      { label: '+30m', delta: 30 },
                      { label: '+1h', delta: 60 }
                    ].map(btn => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => adjustMetric(m.key, btn.delta)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '8px',
                          background: 'rgba(56, 189, 248, 0.14)',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          color: '#e0f2fe',
                          fontSize: '11.5px',
                          fontWeight: '700',
                          cursor: 'pointer'
                        }}
                      >
                        {btn.label}
                      </button>
                    ))}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '4px' }}>
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        max="24"
                        value={hoursDraft[m.key] ?? '0'}
                        onChange={(e) => setHoursDraft(prev => ({ ...prev, [m.key]: e.target.value }))}
                        onBlur={(e) => commitHoursInput(m.key, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitHoursInput(m.key, e.currentTarget.value);
                          }
                        }}
                        aria-label={`${m.label} hours`}
                        style={{
                          width: '66px',
                          padding: '5px 8px',
                          borderRadius: '8px',
                          background: 'rgba(0,0,0,0.4)',
                          border: '1px solid var(--border-color)',
                          color: '#fff',
                          fontSize: '12.5px',
                          fontWeight: '700',
                          textAlign: 'right'
                        }}
                      />
                      <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>hrs</span>
                    </div>
                  </div>
                </div>

                {targetMin && (
                  <div style={{ height: '6px', borderRadius: '999px', background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${pct}%`,
                        background: m.color,
                        borderRadius: '999px',
                        transition: 'width 0.25s ease'
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Optional Note for Selected Day */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', paddingTop: '4px' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: '600' }}>📝 Day Note:</span>
          <input
            type="text"
            value={dayLog.note || ''}
            onChange={(e) => onUpdateDayLog && onUpdateDayLog(selectedDate, { note: e.target.value })}
            placeholder="Optional note (e.g. Easy German podcast + 3 STAR stories + coffee chat with friend)"
            className="search-input"
            style={{ flex: 1, minWidth: '220px', padding: '7px 12px', fontSize: '12.5px' }}
          />
        </div>
      </div>

      {/* Daily vs Weekly Targets Comparison */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
        {/* Daily Target Card */}
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '800', color: '#fff' }}>🎯 Daily Target ({selectedDate})</h3>
            <span style={{ fontSize: '13px', fontWeight: '800', color: dailySummary.pct >= 100 ? '#6ee7b7' : '#7dd3fc' }}>
              {formatMinutesAsHours(dailySummary.totalDoneMin)} / {formatMinutesAsHours(dailySummary.totalTargetMin)} ({dailySummary.pct}%)
            </span>
          </div>
          <div style={{ height: '8px', borderRadius: '999px', background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${dailySummary.pct}%`,
                background: 'linear-gradient(90deg, #38bdf8, #22c55e)',
                transition: 'width 0.25s ease'
              }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
            {LOG_METRICS.filter(m => m.dailyTargetMin).map(m => {
              const val = dayLog[m.key] || 0;
              const pct = Math.min(100, Math.round((val / m.dailyTargetMin) * 100));
              return (
                <div key={m.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>{m.icon} {m.label}</span>
                  <span style={{ fontWeight: '700', color: val >= m.dailyTargetMin ? '#6ee7b7' : '#fff' }}>
                    {formatMinutesAsHours(val)} / {formatMinutesAsHours(m.dailyTargetMin)} ({pct}%) {val >= m.dailyTargetMin ? '✅' : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Weekly Target Card */}
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '800', color: '#fff' }}>
              📅 Weekly Target ({weekInfo.start} → {weekInfo.end})
            </h3>
            <span style={{ fontSize: '13px', fontWeight: '800', color: weeklyTotals.pct >= 100 ? '#6ee7b7' : '#e9d5ff' }}>
              {formatMinutesAsHours(weeklyTotals.totalDoneMin)} / {formatMinutesAsHours(weeklyTotals.totalTargetMin)} ({weeklyTotals.pct}%)
            </span>
          </div>
          <div style={{ height: '8px', borderRadius: '999px', background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${weeklyTotals.pct}%`,
                background: 'linear-gradient(90deg, #a855f7, #ec4899)',
                transition: 'width 0.25s ease'
              }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', marginTop: '4px' }}>
            {LOG_METRICS.map(m => {
              const val = weeklyTotals.byMetric[m.key] || 0;
              const pct = Math.min(100, Math.round((val / m.weeklyTargetMin) * 100));
              return (
                <div key={m.key} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>{m.icon} {m.label}</span>
                    <span style={{ fontWeight: '700', color: val >= m.weeklyTargetMin ? '#6ee7b7' : '#fff' }}>
                      {formatMinutesAsHours(val)} / {formatMinutesAsHours(m.weeklyTargetMin)} ({pct}%) {val >= m.weeklyTargetMin ? '✅' : ''}
                    </span>
                  </div>
                  <div style={{ height: '5px', borderRadius: '999px', background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: m.color, transition: 'width 0.25s ease' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Logging Overview Stats & Recent Days */}
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#fff' }}>📈 Logging Stats Summary</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
          <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontWeight: '700' }}>🔥 LOGGING STREAK</div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#fff', marginTop: '4px' }}>{overallLoggingStats.streak} Days</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {overallLoggingStats.activeDayCount} active days logged
            </div>
          </div>

          <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(168, 85, 247, 0.08)', border: '1px solid rgba(168, 85, 247, 0.25)' }}>
            <div style={{ fontSize: '11.5px', color: '#e9d5ff', fontWeight: '700' }}>📅 THIS WEEK TOTAL</div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#fff', marginTop: '4px' }}>{formatMinutesAsHours(weeklyTotals.totalDoneMin)}</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {weeklyTotals.pct}% of {formatMinutesAsHours(weeklyTotals.totalTargetMin)} goal
            </div>
          </div>

          <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.25)' }}>
            <div style={{ fontSize: '11.5px', color: '#86efac', fontWeight: '700' }}>⏱️ ALL-TIME HOURS</div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#fff', marginTop: '4px' }}>{formatMinutesAsHours(overallLoggingStats.allTimeMin)}</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Daily avg (active): {formatMinutesAsHours(overallLoggingStats.avgActiveDayMin)}
            </div>
          </div>

          <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
            <div style={{ fontSize: '11.5px', color: '#7dd3fc', fontWeight: '700' }}>🏅 ALL-TIME BREAKDOWN</div>
            <div style={{ fontSize: '11.5px', color: '#e2e8f0', marginTop: '6px', lineHeight: 1.55 }}>
              {LOG_METRICS.map(m => (
                <div key={m.key} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{m.icon} {m.label}</span>
                  <strong>{formatMinutesAsHours(overallLoggingStats.allTimeByMetric[m.key])}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Recent Logged Days Table */}
        {overallLoggingStats.recentDays.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table className="recent-reviews-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>🎧 Active</th>
                  <th>📻 Passive</th>
                  <th>🗣️ Speaking</th>
                  <th>⭐ STAR</th>
                  <th>👥 Friends</th>
                  <th>Total</th>
                  <th>Note</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {overallLoggingStats.recentDays.map(dk => {
                  const row = practiceLogs[dk];
                  const tot = getDayTotalMinutes(row);
                  const isCurrent = dk === selectedDate;
                  return (
                    <tr key={dk} style={{ background: isCurrent ? 'rgba(56, 189, 248, 0.08)' : undefined }}>
                      <td style={{ fontWeight: '700', whiteSpace: 'nowrap' }}>{dk}</td>
                      <td>{formatMinutesAsHours(row.activeListening)}</td>
                      <td>{formatMinutesAsHours(row.passiveListening)}</td>
                      <td>{formatMinutesAsHours(row.speaking)}</td>
                      <td>{formatMinutesAsHours(row.starQues)}</td>
                      <td>{formatMinutesAsHours(row.speakingFriends)}</td>
                      <td style={{ fontWeight: '800', color: '#6ee7b7' }}>{formatMinutesAsHours(tot)}</td>
                      <td style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '12px', color: 'var(--text-secondary)' }} title={row.note || ''}>
                        {row.note || '—'}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => setSelectedDate(dk)}
                          style={{
                            padding: '3px 9px',
                            borderRadius: '6px',
                            background: 'rgba(56, 189, 248, 0.16)',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            color: '#7dd3fc',
                            fontSize: '11px',
                            fontWeight: '700',
                            cursor: 'pointer'
                          }}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* WPM & Speaking Progress Stats */}
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#fff' }}>🎙️ WPM &amp; Speaking Speed Stats</h3>
          <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
            Synced from your recorded exercises in Speaking, Fluency, Interview Informal Talk &amp; Compression Drill
          </p>
        </div>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {Object.entries(EXERCISE_TYPE_META).map(([key, meta]) => {
            const count = key === 'all'
              ? speakingHistory.length
              : speakingHistory.filter(s => s.exerciseType === key).length;
            const active = exerciseFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setExerciseFilter(key)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '18px',
                  fontSize: '12px',
                  fontWeight: active ? '700' : '500',
                  background: active ? 'rgba(56, 189, 248, 0.22)' : 'rgba(255,255,255,0.04)',
                  border: active ? `1px solid ${meta.color}` : '1px solid rgba(255,255,255,0.1)',
                  color: active ? '#fff' : 'var(--text-secondary)',
                  cursor: 'pointer'
                }}
              >
                {meta.icon} {meta.label} ({count})
              </button>
            );
          })}
        </div>

        {filteredSpeaking.length === 0 ? (
          <div className="empty-state">
            <p>No speaking recordings logged yet for this filter. Record an exercise to see your WPM, pause rate, and clarity trends here.</p>
          </div>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontWeight: '700' }}>🎙️ RECORDED SESSIONS</div>
                <div style={{ fontSize: '24px', fontWeight: '800', color: '#fff', marginTop: '4px' }}>{speakingSummary.totalSessions}</div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {speakingSummary.audioCount} with audio · {speakingSummary.totalMinutes} min recorded
                </div>
              </div>

              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                <div style={{ fontSize: '11.5px', color: '#7dd3fc', fontWeight: '700' }}>⚡ AVG SPEED (WPM)</div>
                <div style={{ fontSize: '24px', fontWeight: '800', color: '#fff', marginTop: '4px', display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                  <span>{speakingSummary.avgWpm !== null ? `${speakingSummary.avgWpm} WPM` : '—'}</span>
                  {speakingSummary.wpmDelta !== null && (
                    <span style={{ fontSize: '12px', fontWeight: '700', color: speakingSummary.wpmDelta >= 0 ? '#6ee7b7' : '#fca5a5' }}>
                      {speakingSummary.wpmDelta >= 0 ? `+${speakingSummary.wpmDelta}` : speakingSummary.wpmDelta} vs prev 5
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Net (active): {speakingSummary.avgNetWpm !== null ? `${speakingSummary.avgNetWpm} WPM` : '—'}
                </div>
              </div>

              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                <div style={{ fontSize: '11.5px', color: '#fcd34d', fontWeight: '700' }}>⏱️ AVG PAUSE RATE</div>
                <div style={{ fontSize: '24px', fontWeight: '800', color: '#fff', marginTop: '4px', display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                  <span>{speakingSummary.avgPauseRate !== null ? `${speakingSummary.avgPauseRate}%` : '—'}</span>
                  {speakingSummary.pauseDelta !== null && (
                    <span style={{ fontSize: '12px', fontWeight: '700', color: speakingSummary.pauseDelta <= 0 ? '#6ee7b7' : '#fca5a5' }}>
                      {speakingSummary.pauseDelta > 0 ? `+${speakingSummary.pauseDelta}%` : `${speakingSummary.pauseDelta}%`} vs prev 5
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Avg longest pause: {speakingSummary.avgLongestPause !== null ? `${speakingSummary.avgLongestPause}s` : '—'}
                </div>
              </div>

              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(168, 85, 247, 0.08)', border: '1px solid rgba(168, 85, 247, 0.25)' }}>
                <div style={{ fontSize: '11.5px', color: '#e9d5ff', fontWeight: '700' }}>🎯 AVG CLARITY &amp; FILLERS</div>
                <div style={{ fontSize: '24px', fontWeight: '800', color: '#fff', marginTop: '4px' }}>
                  {speakingSummary.avgClarity !== null ? `${speakingSummary.avgClarity}%` : '—'}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Avg fillers/session: {speakingSummary.avgFillers ?? '—'}
                </div>
              </div>
            </div>

            {chartPoints.points.length > 0 && (
              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.5)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                  <span style={{ fontSize: '12.5px', fontWeight: '700', color: '#fff' }}>
                    📈 Last {chartPoints.points.length} Audio Sessions — {chartPoints.metricMeta.label}
                  </span>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {CHART_METRICS.map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setChartMetric(m.id)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          fontSize: '11.5px',
                          fontWeight: '700',
                          background: chartMetric === m.id ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.03)',
                          border: chartMetric === m.id ? `1px solid ${m.color}` : '1px solid rgba(255,255,255,0.08)',
                          color: chartMetric === m.id ? m.color : 'var(--text-muted)',
                          cursor: 'pointer'
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <svg viewBox={`0 0 ${chartPoints.W} ${chartPoints.H}`} style={{ width: '100%', height: '165px', display: 'block', overflow: 'visible' }}>
                  <line x1="28" y1="18" x2="612" y2="18" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <line x1="28" y1="80" x2="612" y2="80" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <line x1="28" y1="142" x2="612" y2="142" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <text x="4" y="22" fill="rgba(255,255,255,0.45)" fontSize="10">{chartPoints.maxVal}</text>
                  <text x="4" y="145" fill="rgba(255,255,255,0.45)" fontSize="10">{chartPoints.minVal}</text>
                  {chartPoints.points.length > 1 && (
                    <polyline
                      fill="none"
                      stroke={chartPoints.metricMeta.color}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={chartPoints.polyline}
                    />
                  )}
                  {chartPoints.points.map((pt, i) => (
                    <circle
                      key={i}
                      cx={pt.x}
                      cy={pt.y}
                      r="4.5"
                      fill={chartPoints.metricMeta.color}
                      stroke="#0f172a"
                      strokeWidth="1.5"
                    >
                      <title>{`${pt.date} · ${pt.label}: ${pt.value}${chartPoints.metricMeta.unit}`}</title>
                    </circle>
                  ))}
                </svg>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
