import React, { useState, useMemo, useRef, useEffect } from 'react';
import { speakingHistoryToCsv, getCompressionIteration, isExcludedSpeakingStat } from '../utils/speakingStatsHistory';

export const EXERCISE_TYPE_META = {
  all: { label: 'All Modes', icon: '🌐', color: '#38bdf8' },
  interview: { label: 'Interview', icon: '💼', color: '#a855f7' },
  fluency: { label: 'Fluency', icon: '⚡', color: '#22c55e' },
  conversation: { label: 'Conversation', icon: '💬', color: '#3b82f6' },
  paragraph: { label: 'Paragraph', icon: '📝', color: '#f59e0b' },
  compression: { label: '4/3/2', icon: '⏱️', color: '#ec4899' }
};

const CHART_METRICS = [
  { id: 'wpm', label: 'WPM', unit: ' WPM', color: '#38bdf8' },
  { id: 'netWpm', label: 'Net WPM', unit: ' WPM', color: '#22c55e' },
  { id: 'pauseRatePct', label: 'Pause Rate %', unit: '%', color: '#f59e0b' },
  { id: 'clarityPct', label: 'Clarity %', unit: '%', color: '#c084fc' }
];

const ITERATION_SERIES = [
  { take: 1, label: '4 (120s)', color: '#38bdf8' },
  { take: 2, label: '3 (90s)', color: '#f59e0b' },
  { take: 3, label: '2 (60s)', color: '#22c55e' }
];

function avgMetric(arr, key) {
  const vals = arr.map(x => x?.[key]).filter(v => typeof v === 'number' && !Number.isNaN(v));
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function computeRecentVs5DayDelta(sessionsNewestFirst, metricKey) {
  if (!Array.isArray(sessionsNewestFirst) || sessionsNewestFirst.length < 2) return null;
  const recent5 = sessionsNewestFirst.slice(0, 5);
  const cutoff = Date.now() - 5 * 24 * 60 * 60 * 1000;
  const last5Days = sessionsNewestFirst.filter(s => (s.timestamp || 0) >= cutoff);
  const recentAvg = avgMetric(recent5, metricKey);
  const fiveDayAvg = avgMetric(last5Days, metricKey);
  if (recentAvg === null || fiveDayAvg === null) return null;
  return Math.round(recentAvg - fiveDayAvg);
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

export default function SpeakingStatsSection({
  speakingHistory = [],
  title = '🎙️ WPM & Speaking Speed Stats',
  subtitle = 'Automatically recorded after every speaking exercise (4/3/2 drills are grouped separately).',
  showExport = false,
  showSessionTable = false,
  onDeleteSpeakingSession,
  onClearSpeakingHistory,
  onRefreshSpeakingStats,
  savedRecordingIds = null,
  onSelectSavedRecording
}) {
  const [exerciseFilter, setExerciseFilter] = useState('all');
  const [chartMetric, setChartMetric] = useState('wpm');
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const chartContainerRef = useRef(null);
  const [chartWidth, setChartWidth] = useState(900);

  // Filter strictly separates non-4/3/2 ('all' & specific modes) from 4/3/2 ('compression')
  const visibleHistory = useMemo(
    () => speakingHistory.filter(item => !isExcludedSpeakingStat(item)),
    [speakingHistory]
  );

  const filteredSpeaking = useMemo(() => {
    const sorted = [...visibleHistory].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    if (exerciseFilter === 'compression') {
      return sorted.filter(item => item.exerciseType === 'compression');
    }
    if (exerciseFilter === 'all') {
      return sorted.filter(item => item.exerciseType !== 'compression');
    }
    return sorted.filter(item => item.exerciseType === exerciseFilter);
  }, [visibleHistory, exerciseFilter]);

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setChartWidth(Math.max(320, Math.round(rect.width)));
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(entries => {
        for (const entry of entries) {
          const w = entry.contentRect?.width;
          if (w && w > 0) {
            setChartWidth(Math.max(320, Math.round(w)));
          }
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [filteredSpeaking.length, exerciseFilter]);

  const speakingSummary = useMemo(() => {
    const audioSessions = filteredSpeaking.filter(s => s.hasAudio);
    const totalDurationSec = audioSessions.reduce((sum, s) => sum + (s.totalDurationSec || 0), 0);

    const avgWpm = avgMetric(audioSessions, 'wpm');
    const avgNetWpm = avgMetric(audioSessions, 'netWpm');
    const avgPauseRate = avgMetric(audioSessions, 'pauseRatePct');
    const avgLongestPause = avgMetric(audioSessions, 'longestPauseSec');
    const avgClarity = avgMetric(audioSessions, 'clarityPct');
    const avgFillers = avgMetric(filteredSpeaking, 'fillerCount');

    let wpmDelta = null;
    let pauseDelta = null;
    let byIteration = null;

    if (exerciseFilter === 'compression') {
      byIteration = ITERATION_SERIES.map(cfg => {
        const iterAll = filteredSpeaking.filter(s => getCompressionIteration(s) === cfg.take);
        const iterAudio = iterAll.filter(s => s.hasAudio);
        const iterDur = iterAudio.reduce((sum, s) => sum + (s.totalDurationSec || 0), 0);
        const iWpm = avgMetric(iterAudio, 'wpm');
        const iNetWpm = avgMetric(iterAudio, 'netWpm');
        const iPause = avgMetric(iterAudio, 'pauseRatePct');
        const iMaxPause = avgMetric(iterAudio, 'longestPauseSec');
        const iClarity = avgMetric(iterAudio, 'clarityPct');
        const iFillers = avgMetric(iterAll, 'fillerCount');

        return {
          take: cfg.take,
          label: cfg.label,
          color: cfg.color,
          count: iterAll.length,
          audioCount: iterAudio.length,
          totalMinutes: (iterDur / 60).toFixed(1),
          avgWpm: iWpm !== null ? Math.round(iWpm) : null,
          avgNetWpm: iNetWpm !== null ? Math.round(iNetWpm) : null,
          wpmDelta: computeRecentVs5DayDelta(iterAudio, 'wpm'),
          avgPauseRate: iPause !== null ? Math.round(iPause) : null,
          avgLongestPause: iMaxPause !== null ? iMaxPause.toFixed(1) : null,
          pauseDelta: computeRecentVs5DayDelta(iterAudio, 'pauseRatePct'),
          avgClarity: iClarity !== null ? Math.round(iClarity) : null,
          clarityDelta: computeRecentVs5DayDelta(iterAudio, 'clarityPct'),
          avgFillers: iFillers !== null ? iFillers.toFixed(1) : null
        };
      });
    } else {
      wpmDelta = computeRecentVs5DayDelta(audioSessions, 'wpm');
      pauseDelta = computeRecentVs5DayDelta(audioSessions, 'pauseRatePct');
    }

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
      pauseDelta,
      deltaLabel: 'vs 5d avg',
      byIteration
    };
  }, [filteredSpeaking, exerciseFilter]);

  // Build chart data: 3 distinct lines when 4/3/2 is selected, 1 line otherwise
  const chartData = useMemo(() => {
    const activeMetricMeta = CHART_METRICS.find(m => m.id === chartMetric) || CHART_METRICS[0];
    const W = chartWidth;
    const H = 210;
    const padLeft = 36;
    const padRight = 16;
    const padTop = 20;
    const padBottom = 20;
    const innerW = Math.max(100, W - padLeft - padRight);
    const innerH = H - padTop - padBottom;

    if (exerciseFilter === 'compression') {
      const FIVE_MIN_MS = 5 * 60 * 1000;
      const validItems = filteredSpeaking
        .filter(s => s.hasAudio && typeof s[chartMetric] === 'number' && getCompressionIteration(s) !== null)
        .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

      const drillGroups = [];
      let currentGroup = null;
      validItems.forEach(item => {
        const iter = getCompressionIteration(item);
        const ts = item.timestamp || 0;
        if (
          !currentGroup ||
          (ts - currentGroup.lastTimestamp) > FIVE_MIN_MS ||
          currentGroup.takes[iter]
        ) {
          currentGroup = {
            date: item.date,
            firstTimestamp: ts,
            lastTimestamp: ts,
            takes: {}
          };
          drillGroups.push(currentGroup);
        } else {
          currentGroup.lastTimestamp = ts;
        }
        currentGroup.takes[iter] = item;
      });

      const recentGroups = drillGroups;
      const allVals = recentGroups.flatMap(g =>
        Object.values(g.takes).map(item => item[chartMetric])
      );

      if (allVals.length === 0) {
        const emptySeries = ITERATION_SERIES.map(cfg => ({
          ...cfg,
          points: [],
          pointByGroup: {},
          polyline: '',
          avg: null,
          delta5d: null
        }));
        return { isMulti: true, series: emptySeries, groups: [], totalPoints: 0, minVal: 0, maxVal: 100, metricMeta: activeMetricMeta, W, H, padLeft, padRight, padTop, padBottom, innerW, innerH, dotRadius: 4.5 };
      }

      const rawMin = Math.min(...allVals);
      const rawMax = Math.max(...allVals);
      const pad = Math.max(5, Math.round((rawMax - rawMin) * 0.15));
      const minVal = Math.max(0, rawMin - pad);
      const maxVal = rawMax + pad;
      const span = Math.max(1, maxVal - minVal);
      const groupCount = recentGroups.length;
      const dotRadius = groupCount > 50 ? 2.5 : (groupCount > 25 ? 3.5 : 4.5);

      const series = ITERATION_SERIES.map(cfg => {
        const allIterAudio = filteredSpeaking
          .filter(s => s.hasAudio && typeof s[chartMetric] === 'number' && getCompressionIteration(s) === cfg.take);
        const delta5d = computeRecentVs5DayDelta(allIterAudio, chartMetric);
        const points = [];
        const pointByGroup = {};

        recentGroups.forEach((grp, colIdx) => {
          const item = grp.takes[cfg.take];
          if (!item) return;
          const x = groupCount === 1
            ? padLeft + innerW / 2
            : padLeft + (colIdx / (groupCount - 1)) * innerW;
          const y = padTop + (1 - (item[chartMetric] - minVal) / span) * innerH;
          const pt = {
            x: Number(x.toFixed(1)),
            y: Number(y.toFixed(1)),
            groupIdx: colIdx,
            sessionId: item.id,
            value: item[chartMetric],
            date: item.date,
            timestamp: item.timestamp,
            label: `${cfg.label} · ${item.label || '4/3/2'}`
          };
          points.push(pt);
          pointByGroup[colIdx] = pt;
        });

        const avgVal = points.length > 0
          ? points.reduce((sum, p) => sum + p.value, 0) / points.length
          : null;

        return {
          ...cfg,
          points,
          pointByGroup,
          polyline: points.map(p => `${p.x},${p.y}`).join(' '),
          avg: avgVal !== null ? Math.round(avgVal) : null,
          delta5d
        };
      });

      return {
        isMulti: true,
        series,
        groups: recentGroups,
        totalPoints: groupCount,
        minVal,
        maxVal,
        metricMeta: activeMetricMeta,
        W,
        H,
        padLeft,
        padRight,
        padTop,
        padBottom,
        innerW,
        innerH,
        dotRadius
      };
    }

    const recentAudio = filteredSpeaking
      .filter(s => s.hasAudio && typeof s[chartMetric] === 'number')
      .reverse();

    if (recentAudio.length === 0) {
      return { isMulti: false, points: [], polyline: '', minVal: 0, maxVal: 100, metricMeta: activeMetricMeta, W, H, padLeft, padRight, padTop, padBottom, innerW, innerH, dotRadius: 4.5 };
    }

    const vals = recentAudio.map(s => s[chartMetric]);
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const pad = Math.max(5, Math.round((rawMax - rawMin) * 0.15));
    const minVal = Math.max(0, rawMin - pad);
    const maxVal = rawMax + pad;
    const span = Math.max(1, maxVal - minVal);
    const dotRadius = recentAudio.length > 50 ? 2.5 : (recentAudio.length > 25 ? 3.5 : 4.5);

    const points = recentAudio.map((item, idx) => {
      const x = recentAudio.length === 1 ? padLeft + innerW / 2 : padLeft + (idx / (recentAudio.length - 1)) * innerW;
      const y = padTop + (1 - (item[chartMetric] - minVal) / span) * innerH;
      return {
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        sessionId: item.id,
        value: item[chartMetric],
        date: item.date,
        timestamp: item.timestamp,
        label: item.label || item.exerciseType
      };
    });

    const polyline = points.map(p => `${p.x},${p.y}`).join(' ');
    return { isMulti: false, points, polyline, minVal, maxVal, metricMeta: activeMetricMeta, W, H, padLeft, padRight, padTop, padBottom, innerW, innerH, dotRadius };
  }, [filteredSpeaking, chartMetric, exerciseFilter, chartWidth]);

  const hasChartData = chartData.isMulti
    ? chartData.series.some(s => s.points.length > 0)
    : chartData.points.length > 0;

  return (
    <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#fff' }}>{title}</h3>
          <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: 'var(--text-secondary)' }}>{subtitle}</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {onRefreshSpeakingStats && (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={async () => {
                setIsRefreshing(true);
                try {
                  await onRefreshSpeakingStats();
                } finally {
                  setIsRefreshing(false);
                }
              }}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                background: 'rgba(34, 197, 94, 0.16)',
                border: '1px solid rgba(34, 197, 94, 0.4)',
                color: '#86efac',
                fontSize: '12px',
                fontWeight: '700',
                cursor: isRefreshing ? 'wait' : 'pointer',
                opacity: isRefreshing ? 0.7 : 1
              }}
              title="Reload local & cloud speaking stats without refreshing the page"
            >
              {isRefreshing ? '⏳ Refreshing...' : '🔄 Refresh'}
            </button>
          )}
          {showExport && speakingHistory.length > 0 && (
            <>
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
            </>
          )}
        </div>
      </div>

      {/* Mode Filter Pills */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {Object.entries(EXERCISE_TYPE_META).map(([key, meta]) => {
          const count = key === 'all'
            ? visibleHistory.filter(s => s.exerciseType !== 'compression').length
            : visibleHistory.filter(s => s.exerciseType === key).length;
          const active = exerciseFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => { setExerciseFilter(key); setHoveredIdx(null); }}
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
          {/* 4 KPI Summary Cards */}
          {exerciseFilter === 'compression' && speakingSummary.byIteration ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
              {/* Card 1: Recorded Sessions by 4 / 3 / 2 */}
              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontWeight: '700' }}>🎙️ RECORDED SESSIONS</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{speakingSummary.totalSessions} total · {speakingSummary.totalMinutes}m</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {speakingSummary.byIteration.map(it => (
                    <div key={it.take} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px' }}>
                      <span style={{ color: it.color, fontWeight: '700' }}>● {it.label}</span>
                      <span style={{ color: '#fff', fontWeight: '700' }}>
                        {it.count} <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '500' }}>({it.totalMinutes}m)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Card 2: Avg Speed (WPM) by 4 / 3 / 2 */}
              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                <div style={{ fontSize: '11.5px', color: '#7dd3fc', fontWeight: '700', marginBottom: '8px' }}>⚡ AVG SPEED (WPM)</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {speakingSummary.byIteration.map(it => (
                    <div key={it.take} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
                      <span style={{ color: it.color, fontWeight: '700' }}>● {it.label}</span>
                      <span style={{ color: '#fff', fontWeight: '800', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <span>{it.avgWpm !== null ? `${it.avgWpm} WPM` : '—'}</span>
                        {it.avgNetWpm !== null && (
                          <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)', fontWeight: '500' }}>({it.avgNetWpm})</span>
                        )}
                        {it.wpmDelta !== null && (
                          <span style={{ fontSize: '10.5px', fontWeight: '700', color: it.wpmDelta >= 0 ? '#6ee7b7' : '#fca5a5' }}>
                            {it.wpmDelta >= 0 ? `+${it.wpmDelta}` : it.wpmDelta}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Card 3: Avg Pause Rate by 4 / 3 / 2 */}
              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                <div style={{ fontSize: '11.5px', color: '#fcd34d', fontWeight: '700', marginBottom: '8px' }}>⏱️ AVG PAUSE RATE</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {speakingSummary.byIteration.map(it => (
                    <div key={it.take} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
                      <span style={{ color: it.color, fontWeight: '700' }}>● {it.label}</span>
                      <span style={{ color: '#fff', fontWeight: '800', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <span>{it.avgPauseRate !== null ? `${it.avgPauseRate}%` : '—'}</span>
                        {it.avgLongestPause !== null && (
                          <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)', fontWeight: '500' }}>(max {it.avgLongestPause}s)</span>
                        )}
                        {it.pauseDelta !== null && (
                          <span style={{ fontSize: '10.5px', fontWeight: '700', color: it.pauseDelta <= 0 ? '#6ee7b7' : '#fca5a5' }}>
                            {it.pauseDelta > 0 ? `+${it.pauseDelta}%` : `${it.pauseDelta}%`}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Card 4: Avg Clarity & Fillers by 4 / 3 / 2 */}
              <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(168, 85, 247, 0.08)', border: '1px solid rgba(168, 85, 247, 0.25)' }}>
                <div style={{ fontSize: '11.5px', color: '#e9d5ff', fontWeight: '700', marginBottom: '8px' }}>🎯 AVG CLARITY &amp; FILLERS</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {speakingSummary.byIteration.map(it => (
                    <div key={it.take} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
                      <span style={{ color: it.color, fontWeight: '700' }}>● {it.label}</span>
                      <span style={{ color: '#fff', fontWeight: '800', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <span>{it.avgClarity !== null ? `${it.avgClarity}%` : '—'}</span>
                        {it.avgFillers !== null && (
                          <span style={{ fontSize: '10.5px', color: 'var(--text-secondary)', fontWeight: '500' }}>· {it.avgFillers}f</span>
                        )}
                        {it.clarityDelta !== null && (
                          <span style={{ fontSize: '10.5px', fontWeight: '700', color: it.clarityDelta >= 0 ? '#6ee7b7' : '#fca5a5' }}>
                            {it.clarityDelta > 0 ? `+${it.clarityDelta}%` : `${it.clarityDelta}%`}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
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
                      {speakingSummary.wpmDelta >= 0 ? `+${speakingSummary.wpmDelta}` : speakingSummary.wpmDelta} {speakingSummary.deltaLabel}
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
                      {speakingSummary.pauseDelta > 0 ? `+${speakingSummary.pauseDelta}%` : `${speakingSummary.pauseDelta}%`} {speakingSummary.deltaLabel}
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
          )}

          {/* Trend Chart */}
          {hasChartData && (
            <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.5)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                <span style={{ fontSize: '12.5px', fontWeight: '700', color: '#fff' }}>
                  {chartData.isMulti
                    ? `📈 4/3/2 Iterations (${chartData.totalPoints} Drills) — ${chartData.metricMeta.label}`
                    : `📈 ${chartData.points.length} Audio Sessions — ${chartData.metricMeta.label}`}
                </span>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {CHART_METRICS.map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => { setChartMetric(m.id); setHoveredIdx(null); }}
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

              {/* 4/3/2 Legend & Per-Iteration Averages */}
              {chartData.isMulti && (
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '10px', fontSize: '12px' }}>
                  {chartData.series.map(sr => (
                    <span
                      key={sr.take}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '3px 10px',
                        borderRadius: '999px',
                        background: 'rgba(255,255,255,0.04)',
                        border: `1px solid ${sr.color}55`,
                        color: '#e2e8f0'
                      }}
                    >
                      <span style={{ width: '10px', height: '10px', borderRadius: '999px', background: sr.color, display: 'inline-block' }} />
                      <strong style={{ color: sr.color }}>{sr.label}</strong>
                      <span>
                        avg: {sr.avg !== null ? `${sr.avg}${chartData.metricMeta.unit}` : '—'} ({sr.points.length})
                      </span>
                      {sr.delta5d !== null && (() => {
                        const isGood = chartMetric === 'pauseRatePct' ? sr.delta5d <= 0 : sr.delta5d >= 0;
                        const unit = chartMetric === 'pauseRatePct' || chartMetric === 'clarityPct' ? '%' : '';
                        return (
                          <span style={{ fontWeight: '700', color: isGood ? '#6ee7b7' : '#fca5a5' }}>
                            {sr.delta5d > 0 ? `+${sr.delta5d}${unit}` : `${sr.delta5d}${unit}`} vs 5d
                          </span>
                        );
                      })()}
                    </span>
                  ))}
                </div>
              )}

              <div
                ref={chartContainerRef}
                style={{ position: 'relative', width: '100%' }}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (!rect.width) return;
                  const mouseX = e.clientX - rect.left;
                  const count = chartData.isMulti ? chartData.totalPoints : chartData.points.length;
                  if (count <= 0) return;
                  if (count === 1) {
                    setHoveredIdx(0);
                    return;
                  }
                  const ratio = Math.max(0, Math.min(1, (mouseX - chartData.padLeft) / chartData.innerW));
                  const idx = Math.round(ratio * (count - 1));
                  setHoveredIdx(Math.max(0, Math.min(count - 1, idx)));
                }}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => {
                  if (hoveredIdx === null || !onSelectSavedRecording || !savedRecordingIds) return;
                  if (chartData.isMulti) {
                    const match = chartData.series
                      .map(sr => sr.pointByGroup?.[hoveredIdx])
                      .find(pt => pt?.sessionId && savedRecordingIds.has(pt.sessionId));
                    if (match) onSelectSavedRecording(match.sessionId);
                  } else {
                    const pt = chartData.points[hoveredIdx];
                    if (pt?.sessionId && savedRecordingIds.has(pt.sessionId)) {
                      onSelectSavedRecording(pt.sessionId);
                    }
                  }
                }}
              >
                <svg
                  width={chartData.W}
                  height={chartData.H}
                  viewBox={`0 0 ${chartData.W} ${chartData.H}`}
                  style={{ width: '100%', height: `${chartData.H}px`, display: 'block', overflow: 'visible', cursor: 'crosshair' }}
                >
                  <line x1={chartData.padLeft} y1={chartData.padTop} x2={chartData.W - chartData.padRight} y2={chartData.padTop} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <line x1={chartData.padLeft} y1={chartData.padTop + chartData.innerH / 2} x2={chartData.W - chartData.padRight} y2={chartData.padTop + chartData.innerH / 2} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <line x1={chartData.padLeft} y1={chartData.H - chartData.padBottom} x2={chartData.W - chartData.padRight} y2={chartData.H - chartData.padBottom} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <text x="4" y={chartData.padTop + 4} fill="rgba(255,255,255,0.45)" fontSize="10">{chartData.maxVal}</text>
                  <text x="4" y={chartData.padTop + chartData.innerH / 2 + 4} fill="rgba(255,255,255,0.35)" fontSize="10">{Math.round((chartData.minVal + chartData.maxVal) / 2)}</text>
                  <text x="4" y={chartData.H - chartData.padBottom + 4} fill="rgba(255,255,255,0.45)" fontSize="10">{chartData.minVal}</text>

                  {hoveredIdx !== null && (() => {
                    const guideX = chartData.isMulti
                      ? (chartData.totalPoints <= 1 ? chartData.padLeft + chartData.innerW / 2 : chartData.padLeft + (hoveredIdx / (chartData.totalPoints - 1)) * chartData.innerW)
                      : chartData.points[hoveredIdx]?.x;
                    if (typeof guideX !== 'number') return null;
                    return (
                      <line
                        x1={guideX}
                        y1={chartData.padTop - 4}
                        x2={guideX}
                        y2={chartData.H - chartData.padBottom + 4}
                        stroke="rgba(255,255,255,0.3)"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                    );
                  })()}

                  {chartData.isMulti ? (
                    chartData.series.map(sr => (
                      <g key={sr.take}>
                        {sr.points.length > 1 && (
                          <polyline
                            fill="none"
                            stroke={sr.color}
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={sr.polyline}
                          />
                        )}
                        {sr.points.map((pt, i) => {
                          const isHovered = hoveredIdx === pt.groupIdx;
                          const hasSaved = Boolean(pt.sessionId && savedRecordingIds?.has(pt.sessionId));
                          const r = isHovered ? chartData.dotRadius + 2 : chartData.dotRadius;
                          return (
                            <g key={i}>
                              {hasSaved && (
                                <circle
                                  cx={pt.x}
                                  cy={pt.y}
                                  r={r + 3.5}
                                  fill="none"
                                  stroke="#ffffff"
                                  strokeOpacity="0.75"
                                  strokeWidth="1.5"
                                />
                              )}
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={r}
                                fill={sr.color}
                                stroke={isHovered ? '#fff' : '#0f172a'}
                                strokeWidth={isHovered ? 2 : 1.5}
                              />
                            </g>
                          );
                        })}
                      </g>
                    ))
                  ) : (
                    <>
                      {chartData.points.length > 1 && (
                        <polyline
                          fill="none"
                          stroke={chartData.metricMeta.color}
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={chartData.polyline}
                        />
                      )}
                      {chartData.points.map((pt, i) => {
                        const isHovered = hoveredIdx === i;
                        const hasSaved = Boolean(pt.sessionId && savedRecordingIds?.has(pt.sessionId));
                        const r = isHovered ? chartData.dotRadius + 2 : chartData.dotRadius;
                        return (
                          <g key={i}>
                            {hasSaved && (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={r + 3.5}
                                fill="none"
                                stroke="#ffffff"
                                strokeOpacity="0.75"
                                strokeWidth="1.5"
                              />
                            )}
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={r}
                              fill={chartData.metricMeta.color}
                              stroke={isHovered ? '#fff' : '#0f172a'}
                              strokeWidth={isHovered ? 2 : 1.5}
                            />
                          </g>
                        );
                      })}
                    </>
                  )}
                </svg>

                {hoveredIdx !== null && (() => {
                  const count = chartData.isMulti ? chartData.totalPoints : chartData.points.length;
                  const xPx = count <= 1 ? chartData.padLeft + chartData.innerW / 2 : chartData.padLeft + (hoveredIdx / (count - 1)) * chartData.innerW;
                  const pctX = (xPx / chartData.W) * 100;
                  const clampedLeft = Math.max(12, Math.min(88, pctX));

                  if (chartData.isMulti) {
                    const activeRows = chartData.series
                      .map(sr => ({ sr, pt: sr.pointByGroup?.[hoveredIdx] }))
                      .filter(r => r.pt);
                    if (activeRows.length === 0) return null;
                    const grp = chartData.groups?.[hoveredIdx];
                    const timeStr = grp?.firstTimestamp
                      ? new Date(grp.firstTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : '';
                    return (
                      <div
                        style={{
                          position: 'absolute',
                          top: '6px',
                          left: `${clampedLeft}%`,
                          transform: 'translateX(-50%)',
                          pointerEvents: 'none',
                          background: 'rgba(15, 23, 42, 0.96)',
                          border: '1px solid rgba(255,255,255,0.2)',
                          borderRadius: '10px',
                          padding: '8px 10px',
                          boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
                          fontSize: '11.5px',
                          color: '#fff',
                          whiteSpace: 'nowrap',
                          zIndex: 20
                        }}
                      >
                        <div style={{ fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                          4/3/2 Drill #{hoveredIdx + 1} · {grp?.date || activeRows[0].pt.date}{timeStr ? ` · ${timeStr}` : ''}
                        </div>
                        {activeRows.map(({ sr, pt }) => (
                          <div key={sr.take} style={{ display: 'flex', alignItems: 'center', gap: '6px', lineHeight: 1.5 }}>
                            <span style={{ width: '8px', height: '8px', borderRadius: '999px', background: sr.color, display: 'inline-block' }} />
                            <span style={{ color: sr.color, fontWeight: '700' }}>{sr.label}:</span>
                            <strong>{pt.value}{chartData.metricMeta.unit}</strong>
                            {pt.sessionId && savedRecordingIds?.has(pt.sessionId) && <span>🎧</span>}
                          </div>
                        ))}
                        {activeRows.some(({ pt }) => pt.sessionId && savedRecordingIds?.has(pt.sessionId)) && (
                          <div style={{ marginTop: '4px', fontSize: '10.5px', color: '#86efac', fontWeight: '700' }}>
                            🎧 Click point to play saved drill
                          </div>
                        )}
                      </div>
                    );
                  }

                  const pt = chartData.points[hoveredIdx];
                  if (!pt) return null;
                  const timeStr = pt.timestamp
                    ? new Date(pt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '';
                  const hasSaved = Boolean(pt.sessionId && savedRecordingIds?.has(pt.sessionId));
                  return (
                    <div
                      style={{
                        position: 'absolute',
                        top: '6px',
                        left: `${clampedLeft}%`,
                        transform: 'translateX(-50%)',
                        pointerEvents: 'none',
                        background: 'rgba(15, 23, 42, 0.96)',
                        border: `1px solid ${chartData.metricMeta.color}88`,
                        borderRadius: '10px',
                        padding: '8px 10px',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
                        fontSize: '11.5px',
                        color: '#fff',
                        whiteSpace: 'nowrap',
                        zIndex: 20
                      }}
                    >
                      <div style={{ fontWeight: '700', color: 'var(--text-secondary)' }}>
                        {pt.date}{timeStr ? ` · ${timeStr}` : ''}
                      </div>
                      <div style={{ fontSize: '13.5px', fontWeight: '800', color: chartData.metricMeta.color, marginTop: '2px' }}>
                        {pt.value}{chartData.metricMeta.unit}
                      </div>
                      {pt.label && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {pt.label}
                        </div>
                      )}
                      {hasSaved && (
                        <div style={{ marginTop: '4px', fontSize: '10.5px', color: '#86efac', fontWeight: '700' }}>
                          🎧 Click point to play saved recording
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Optional Session Log Table (used in Stats tab) */}
          {showSessionTable && (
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
                  {filteredSpeaking.map((s) => {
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
          )}
        </>
      )}
    </div>
  );
}
