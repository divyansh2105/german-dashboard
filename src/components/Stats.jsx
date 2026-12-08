import React, { useState, useMemo } from 'react';
import { speakingHistoryToCsv } from '../utils/speakingStatsHistory';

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

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Stats({
  stats,
  reviews,
  onResetStats,
  speakingHistory = [],
  onDeleteSpeakingSession,
  onClearSpeakingHistory
}) {
  const [exerciseFilter, setExerciseFilter] = useState('all');
  const [chartMetric, setChartMetric] = useState('wpm');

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

    if (recentAudio.length === 0) return { points: [], polyline: '', minVal: 0, maxVal: 100, metricMeta: activeMetricMeta };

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
      const x = recentAudio.length === 1
        ? W / 2
        : padX + (idx / (recentAudio.length - 1)) * innerW;
      const y = padY + (1 - (item[chartMetric] - minVal) / span) * innerH;
      return {
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        value: item[chartMetric],
        date: item.date,
        label: item.label || item.exerciseType,
        type: item.exerciseType
      };
    });

    const polyline = points.map(p => `${p.x},${p.y}`).join(' ');
    return { points, polyline, minVal, maxVal, metricMeta: activeMetricMeta, W, H };
  }, [filteredSpeaking, chartMetric]);
  const getPercentage = (reviewed, total) => {
    if (!total || total === 0) return 0;
    return Math.round((reviewed / total) * 100);
  };

  const getRecentReviews = () => {
    // Sort reviews by timestamp descending
    return [...reviews].sort((a, b) => b.timestamp - a.timestamp).slice(0, 10);
  };

  return (
    <div className="stats-layout animate-fade-in">
      
      {/* Top Cards Section */}
      <div className="stats-summary-cards">
        <div className="glass-card stats-card-premium Nouns">
          <div className="stats-card-label">🔥 Practice Streak</div>
          <div className="stats-card-value">{stats.streak || 0} Days</div>
          <div className="stats-card-desc">Keep practicing daily to build your retention streak!</div>
        </div>
        
        <div className="glass-card stats-card-premium Verbs">
          <div className="stats-card-label">🧠 Total Cards Reviewed</div>
          <div className="stats-card-value">{stats.totalReviewed || 0} Words</div>
          <div className="stats-card-desc">Total unique flashcards practiced in your sessions.</div>
        </div>

        <div className="glass-card stats-card-premium Adjectives">
          <div className="stats-card-label">🎓 Estimated Mastery</div>
          <div className="stats-card-value">
            {getPercentage(stats.masteryCount, stats.totalReviewed)}%
          </div>
          <div className="stats-card-desc">Percentage of reviewed words rated as "Easy".</div>
        </div>
      </div>

      {/* Progress Bars Section */}
      <div className="glass-card">
        <h2 className="section-title">📊 Category Progress</h2>
        
        <div style={{display: 'flex', flexDirection: 'column', gap: '20px'}}>
          {/* Nouns */}
          <div className="stat-item">
            <div className="stat-header">
              <span className="stat-title">🟢 Nouns</span>
              <span className="stat-title">
                {stats.categoryProgress?.nouns?.reviewed || 0} / {stats.categoryProgress?.nouns?.total || 0} words ({getPercentage(stats.categoryProgress?.nouns?.reviewed, stats.categoryProgress?.nouns?.total)}%)
              </span>
            </div>
            <div className="progress-bar-container">
              <div 
                className="progress-bar nouns" 
                style={{width: `${getPercentage(stats.categoryProgress?.nouns?.reviewed, stats.categoryProgress?.nouns?.total)}%`}}
              />
            </div>
          </div>

          {/* Verbs */}
          <div className="stat-item">
            <div className="stat-header">
              <span className="stat-title">🔵 Verbs</span>
              <span className="stat-title">
                {stats.categoryProgress?.verbs?.reviewed || 0} / {stats.categoryProgress?.verbs?.total || 0} words ({getPercentage(stats.categoryProgress?.verbs?.reviewed, stats.categoryProgress?.verbs?.total)}%)
              </span>
            </div>
            <div className="progress-bar-container">
              <div 
                className="progress-bar verbs" 
                style={{width: `${getPercentage(stats.categoryProgress?.verbs?.reviewed, stats.categoryProgress?.verbs?.total)}%`}}
              />
            </div>
          </div>

          {/* Adjectives */}
          <div className="stat-item">
            <div className="stat-header">
              <span className="stat-title">🟡 Adjectives</span>
              <span className="stat-title">
                {stats.categoryProgress?.adjectives?.reviewed || 0} / {stats.categoryProgress?.adjectives?.total || 0} words ({getPercentage(stats.categoryProgress?.adjectives?.reviewed, stats.categoryProgress?.adjectives?.total)}%)
              </span>
            </div>
            <div className="progress-bar-container">
              <div 
                className="progress-bar adjectives" 
                style={{width: `${getPercentage(stats.categoryProgress?.adjectives?.reviewed, stats.categoryProgress?.adjectives?.total)}%`}}
              />
            </div>
          </div>

          {/* Connectors */}
          <div className="stat-item">
            <div className="stat-header">
              <span className="stat-title">🟣 Connectors</span>
              <span className="stat-title">
                {stats.categoryProgress?.connectors?.reviewed || 0} / {stats.categoryProgress?.connectors?.total || 0} words ({getPercentage(stats.categoryProgress?.connectors?.reviewed, stats.categoryProgress?.connectors?.total)}%)
              </span>
            </div>
            <div className="progress-bar-container">
              <div 
                className="progress-bar connectors" 
                style={{width: `${getPercentage(stats.categoryProgress?.connectors?.reviewed, stats.categoryProgress?.connectors?.total)}%`}}
              />
            </div>
          </div>

          {/* Reflexive Verbs */}
          <div className="stat-item">
            <div className="stat-header">
              <span className="stat-title">🔄 Reflexive Verbs</span>
              <span className="stat-title">
                {stats.categoryProgress?.reflexive?.reviewed || 0} / {stats.categoryProgress?.reflexive?.total || 0} words ({getPercentage(stats.categoryProgress?.reflexive?.reviewed, stats.categoryProgress?.reflexive?.total)}%)
              </span>
            </div>
            <div className="progress-bar-container">
              <div 
                className="progress-bar reflexive" 
                style={{width: `${getPercentage(stats.categoryProgress?.reflexive?.reviewed, stats.categoryProgress?.reflexive?.total)}%`, backgroundColor: '#ff00ff'}}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Speaking Progress Over Time Section */}
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 className="section-title" style={{ margin: 0 }}>🎙️ Speaking Progress Over Time</h2>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              Automatically recorded after every speaking exercise (WPM, pause rate, clarity, fillers &amp; connectors)
            </p>
          </div>
          {speakingHistory.length > 0 && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => downloadBlob(speakingHistoryToCsv(filteredSpeaking), `speaking_stats_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;')}
                style={{ padding: '6px 12px', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.16)', border: '1px solid rgba(56, 189, 248, 0.4)', color: '#7dd3fc', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
              >
                ⬇️ Export CSV
              </button>
              <button
                type="button"
                onClick={() => downloadBlob(JSON.stringify(filteredSpeaking, null, 2), `speaking_stats_${new Date().toISOString().slice(0, 10)}.json`, 'application/json')}
                style={{ padding: '6px 12px', borderRadius: '8px', background: 'rgba(168, 85, 247, 0.16)', border: '1px solid rgba(168, 85, 247, 0.4)', color: '#e9d5ff', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
              >
                ⬇️ Export JSON
              </button>
              {onClearSpeakingHistory && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Clear all stored speaking statistics? This cannot be undone.')) {
                      onClearSpeakingHistory();
                    }
                  }}
                  style={{ padding: '6px 12px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#fca5a5', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                >
                  🗑️ Clear Log
                </button>
              )}
            </div>
          )}
        </div>

        {/* Exercise Mode Filter Pills */}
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
            <p>No speaking sessions recorded yet for this filter. Complete any Speaking, Fluency, Interview, or Compression exercise to see your WPM &amp; pause-rate trends here.</p>
          </div>
        ) : (
          <>
            {/* 4 Speaking KPI Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontWeight: '700' }}>🎙️ RECORDED SESSIONS</div>
                <div style={{ fontSize: '24px', fontWeight: '800', color: '#fff', marginTop: '4px' }}>{speakingSummary.totalSessions}</div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {speakingSummary.audioCount} with audio · {speakingSummary.totalMinutes} min total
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

            {/* Trend Chart */}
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

            {/* Session Log Table */}
            <div style={{ overflowX: 'auto', maxHeight: '340px', overflowY: 'auto' }}>
              <table className="recent-reviews-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Mode</th>
                    <th>Topic</th>
                    <th>Time</th>
                    <th>WPM (Net)</th>
                    <th>Pause Rate</th>
                    <th>Clarity</th>
                    <th>Words</th>
                    <th>Fillers</th>
                    <th>Connectors</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSpeaking.slice(0, 30).map((s) => {
                    const meta = EXERCISE_TYPE_META[s.exerciseType] || { icon: '🎙️', label: s.exerciseType, color: '#94a3b8' };
                    return (
                      <tr key={s.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '12px', color: 'var(--text-secondary)' }}>
                          {s.date} {new Date(s.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td>
                          <span style={{ fontSize: '11.5px', fontWeight: '700', color: meta.color }}>
                            {meta.icon} {meta.label}
                          </span>
                        </td>
                        <td style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '12px' }} title={s.label}>
                          {s.label || '—'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '12px' }}>
                          {s.hasAudio && s.totalDurationSec !== null ? `${s.totalDurationSec}s` : 'Text'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontWeight: '700', color: '#7dd3fc' }}>
                          {s.hasAudio && s.wpm !== null ? `${s.wpm}${s.netWpm !== null ? ` (${s.netWpm})` : ''}` : '—'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', color: '#fcd34d' }}>
                          {s.hasAudio && s.pauseRatePct !== null
                            ? `${s.pauseRatePct}%${s.longestPauseSec ? ` (max ${s.longestPauseSec}s)` : ''}`
                            : '—'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {s.clarityPct !== null ? `${s.clarityPct}%` : '—'}
                        </td>
                        <td>{s.wordCount}w</td>
                        <td>{s.fillerCount}</td>
                        <td style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '11.5px', color: 'var(--text-secondary)' }} title={(s.connectorsFound || []).join(', ')}>
                          {s.connectorsCount > 0 ? `${s.connectorsCount} (${(s.connectorsFound || []).join(', ')})` : '0'}
                        </td>
                        <td>
                          {onDeleteSpeakingSession && (
                            <button
                              type="button"
                              onClick={() => onDeleteSpeakingSession(s.id)}
                              title="Delete session entry"
                              style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', fontSize: '13px' }}
                            >
                              🗑️
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Recent Reviews List */}
      <div className="glass-card">
        <h2 className="section-title">🕒 Recent Reviews (Last 10)</h2>
        {reviews.length === 0 ? (
          <div className="empty-state">
            <p>No recent reviews logged. Head over to the practice section to get started!</p>
          </div>
        ) : (
          <div style={{overflowX: 'auto'}}>
            <table className="recent-reviews-table">
              <thead>
                <tr>
                  <th>Word</th>
                  <th>Category</th>
                  <th>Feedback Given</th>
                  <th>Reviewed At</th>
                </tr>
              </thead>
              <tbody>
                {getRecentReviews().map((review, idx) => (
                  <tr key={idx}>
                    <td style={{fontWeight: 700}}>{review.word}</td>
                    <td>
                      <span className={`category-tag ${review.category}`}>
                        {review.category}
                      </span>
                    </td>
                    <td>
                      <span className={`status-badge ${review.rating}`}>
                        {review.rating}
                      </span>
                    </td>
                    <td style={{color: 'var(--text-secondary)'}}>
                      {new Date(review.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reset stats button */}
      <button 
        className="reset-btn"
        onClick={() => {
          if (window.confirm("Are you sure you want to clear your learning history? This will delete all study logs and reset progress to 0%.")) {
            onResetStats();
          }
        }}
      >
        ⚠️ Reset Study History
      </button>
    </div>
  );
}
