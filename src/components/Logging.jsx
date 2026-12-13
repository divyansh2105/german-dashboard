import React, { useState, useMemo, useEffect } from 'react';
import {
  LOG_METRICS,
  getTodayDateKey,
  shiftDateKey,
  getWeekDateKeys,
  formatMinutesAsHours,
  normalizeDayLog
} from '../utils/practiceLogs';
import SpeakingStatsSection from './SpeakingStatsSection';

function getDayTotalMinutes(dayLog) {
  if (!dayLog) return 0;
  return LOG_METRICS.reduce((sum, m) => sum + (dayLog[m.key] || 0), 0);
}

export default function Logging({ practiceLogs = {}, onUpdateDayLog, speakingHistory = [], onRefreshSpeakingStats }) {
  const todayKey = getTodayDateKey();
  const [selectedDate, setSelectedDate] = useState(todayKey);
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
    const targetedMetrics = LOG_METRICS.filter(m => typeof m.weeklyTargetMin === 'number' && m.weeklyTargetMin > 0);
    const totalTargetMin = targetedMetrics.reduce((s, m) => s + m.weeklyTargetMin, 0);
    const targetedDoneMin = targetedMetrics.reduce((s, m) => s + (byMetric[m.key] || 0), 0);
    const totalDoneMin = LOG_METRICS.reduce((s, m) => s + (byMetric[m.key] || 0), 0);
    const pct = totalTargetMin > 0 ? Math.min(100, Math.round((targetedDoneMin / totalTargetMin) * 100)) : 0;
    return { byMetric, totalTargetMin, targetedDoneMin, totalDoneMin, pct };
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
                      {targetMin
                        ? ` / ${formatMinutesAsHours(targetMin)} daily`
                        : (m.weeklyTargetMin ? ` (Weekly: ${formatMinutesAsHours(m.weeklyTargetMin)})` : ' (Optional · no target)')}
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
              {formatMinutesAsHours(weeklyTotals.targetedDoneMin)} / {formatMinutesAsHours(weeklyTotals.totalTargetMin)} ({weeklyTotals.pct}%)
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
              if (!m.weeklyTargetMin) {
                return (
                  <div key={m.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px', paddingTop: '2px' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>{m.icon} {m.label}</span>
                    <span style={{ fontWeight: '700', color: 'var(--text-secondary)' }}>
                      {formatMinutesAsHours(val)} logged · optional
                    </span>
                  </div>
                );
              }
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
                  <th>📚 Other</th>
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
                      <td>{formatMinutesAsHours(row.other)}</td>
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
      <SpeakingStatsSection
        speakingHistory={speakingHistory}
        title="🎙️ WPM & Speaking Speed Stats"
        subtitle="4/3/2 drills are grouped separately with 3 iteration lines (4 / 3 / 2); All Modes & other tabs show non-4/3/2 stats."
        onRefreshSpeakingStats={onRefreshSpeakingStats}
      />
    </div>
  );
}
