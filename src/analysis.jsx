import { useState } from 'react';
import { Select, selectLabelFor } from './controls.jsx';

const settingFields = [
  ['time', 'Search time', [['1000', '1 s'], ['3000', '3 s'], ['8000', '8 s'], ['15000', '15 s']]],
  ['variations', 'Lines', [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']]],
  ['memory', 'Hash size', [['16', '16 MB'], ['32', '32 MB'], ['64', '64 MB']]],
];

function evaluation(line) {
  if (line.kind === 'mate') return '#' + line.value;
  const pawns = Math.round(line.value / 10) / 10;
  return (pawns > 0 ? '+' : '') + pawns.toFixed(1);
}

function whiteShare(line) {
  const centipawns = line.kind === 'mate'
    ? Math.sign(line.value) * (21 - Math.min(10, Math.abs(line.value))) * 100
    : Math.max(-1000, Math.min(1000, line.value));
  return 100 / (1 + Math.exp(-0.00368208 * centipawns));
}

function Arrow({ id, uci, flipped }) {
  if (!uci) return <path id={id} />;
  const square = (file, rank) => {
    const x = 'abcdefgh'.indexOf(file) + 0.5;
    const y = 8.5 - Number(rank);
    return flipped ? [8 - x, 8 - y] : [x, y];
  };
  const [x, y] = square(uci[0], uci[1]);
  const [endX, endY] = square(uci[2], uci[3]);
  const angle = Math.atan2(endY - y, endX - x) * 180 / Math.PI;
  const tip = Math.hypot(endX - x, endY - y) - 0.16;
  const neck = tip - 0.34;
  return (
    <path id={id} transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')'}
      d={'M .12 -.075 H ' + neck + ' V -.22 L ' + tip + ' 0 L ' + neck + ' .22 V .075 H .12 Z'} />
  );
}

export function AnalysisArrows({ enabled, analysis, flipped }) {
  return (
    <svg className="analysis-arrows" viewBox="0 0 8 8" aria-hidden="true">
      <Arrow id="best-arrow" uci={enabled && analysis.bestMove} flipped={flipped} />
      <Arrow id="threat-arrow" uci={enabled && analysis.analyzingThreat && analysis.threatMove} flipped={flipped} />
    </svg>
  );
}

export function EvaluationGauge({ enabled, analysis, result, flipped }) {
  const share = result ? { '1-0': 100, '0-1': 0, '1/2-1/2': 50 }[result] :
    analysis.gaugeLine ? whiteShare(analysis.gaugeLine) : undefined;
  return (
    <div id="eval-gauge" className={flipped ? 'eval-gauge is-flipped' : 'eval-gauge'} aria-hidden="true" hidden={!enabled}
      style={enabled && share !== undefined ? { '--white-share': share + '%' } : undefined}>
      <div className="eval-fill" />
      <div className="eval-ticks">
        <span /><span /><span /><span className="eval-midpoint" /><span /><span /><span />
      </div>
    </div>
  );
}

function analysisStatus(position, analysis) {
  if (analysis.failed) return 'Engine unavailable';
  if (position?.result) return position.result === '1/2-1/2' ? 'Stalemate' : 'Checkmate';
  if (analysis.paused) return 'Analysis paused';
  if (analysis.analyzingThreat) return position.turn === 'w' ? 'Black’s threat' : 'White’s threat';
  if (analysis.threat && position?.checked) return 'Threat analysis unavailable in check';
  if (position && !analysis.working && !analysis.shown.length) return 'Evaluation unavailable';
  return 'Stockfish 19 Lite';
}

export function AnalysisPanel({ enabled, onEnabled, position, analysis, settings, onSettings }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const line = analysis.shown[0];
  const result = position?.result;
  const score = result ? (result === '1/2-1/2' ? '0.0' : '#') : line ? evaluation(line) : '–';
  const canDeepen = Boolean(!analysis.failed && position && !result);
  const action = analysis.deep ? 'Pause analysis' : 'Analyze deeper';
  const expandLabel = expanded ? 'Collapse lines' : 'Expand lines';

  return (
    <section id="analysis" className="analysis-panel" aria-label="Engine analysis">
      <div className="panel-toggle-header">
        <label className="panel-toggle">
          <input id="engine-toggle" type="checkbox" aria-controls="analysis-body" checked={enabled}
            onChange={(event) => {
              if (!event.target.checked) analysis.reset();
              onEnabled(event.target.checked);
            }} />
          <span>Analysis</span>
        </label>
        <button id="engine-settings-button" className="analysis-icon" type="button" aria-label="Engine settings" title="Engine settings"
          aria-expanded={settingsOpen} aria-controls="engine-settings" onClick={() => setSettingsOpen(!settingsOpen)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h4m4 0h8M4 12h10m4 0h2M4 18h2m4 0h10M8 3v6m6 0v6m-8 0v6" /></svg>
        </button>
      </div>
      <div id="analysis-body" hidden={!enabled || !position}>
        <div className="analysis-summary">
          <span id="engine-score" className={analysis.shownThreat ? 'analysis-score threat-score' : 'analysis-score'}
            aria-label={'Evaluation: ' + score}>{score}</span>
          <div className="analysis-info">
            <span id="engine-status">{analysisStatus(position, analysis)}</span>
            <span id="engine-depth" hidden={!line}>{line && 'Depth ' + line.depth}</span>
          </div>
          <button id="engine-threat" className="analysis-icon" type="button" aria-label="Show threat"
            title="Show threat" aria-pressed={analysis.threat} disabled={!canDeepen || position.checked} onClick={analysis.toggleThreat}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6" /><path d="M12 3v3m0 12v3M3 12h3m12 0h3" /><circle cx="12" cy="12" r="1" /></svg>
          </button>
          <button id="engine-deeper" className={analysis.deep ? 'analysis-icon is-active' : 'analysis-icon'} type="button"
            aria-label={action} title={action} disabled={!canDeepen} onClick={analysis.toggleDeep}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={analysis.deep ? 'M9 6v12m6-12v12' : 'M12 6v12M6 12h12'} /></svg>
          </button>
        </div>
        <div id="analysis-variants" className={expanded ? 'analysis-variants is-expanded' : 'analysis-variants'}
          style={settings.variations !== '1' ? { '--variation-count': settings.variations } : undefined}>
          <ol id="engine-lines" className="analysis-lines">
            {analysis.shown.map((line, index) => (
              <li key={index}><span className="variation-evaluation">{evaluation(line)}</span><span className="variation-moves">{line.notation}</span></li>
            ))}
          </ol>
          <button id="engine-expand" className="analysis-icon" type="button" aria-label={expandLabel} title={expandLabel}
            aria-expanded={expanded} aria-controls="engine-lines" onClick={() => setExpanded(!expanded)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
        </div>
      </div>
      <div id="engine-settings" className="analysis-settings" hidden={!settingsOpen}>
        {settingFields.map(([name, label, options]) => {
          const id = 'engine-' + name;
          return (
            <Setting key={name} id={id} label={label} options={options} value={settings[name]}
              onChange={(value) => onSettings({ ...settings, [name]: value })} />
          );
        })}
        <p className="analysis-engine-name">Stockfish 19 Lite</p>
      </div>
    </section>
  );
}

function Setting({ id, label, ...props }) {
  return <><label htmlFor={selectLabelFor(id)}>{label}</label><Select id={id} label={label} {...props} /></>;
}
