/**
 * Standalone HTML rendering for the session dashboard.
 *
 * Self-contained: no external CSS, fonts or scripts, so the output can be
 * opened straight off disk or published as-is.
 */

import { relativeTime } from './collect.mjs';

/**
 * Prompt-kind colors. Three categorical slots, validated all-pairs in both
 * light and dark (worst CVD ΔE 9.2 / 9.4, normal-vision 24.0 / 20.9), which is
 * the documented cap for the all-pairs case — so "本筋" and "前進" share the
 * main-line hue rather than claiming a fourth slot. Every badge also carries an
 * icon and a text label, so the kind never rests on color alone.
 */
const KINDS = {
  main: { icon: '★', label: '本筋', slot: 1 },
  advance: { icon: '▶', label: '前進', slot: 1 },
  detour: { icon: '🔧', label: '手直し', slot: 2 },
  steer: { icon: '↩', label: '方針変更', slot: 3 },
  followup: { icon: '·', label: '追加指示', slot: 0 },
};

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const STYLE = `
:root {
  color-scheme: light;
  --surface-0: #f4f3f0;
  --surface-1: #fcfcfb;
  --surface-2: #f0efec;
  --border: #dedcd6;
  --border-strong: #c3c2b7;
  --text-primary: #0b0b0b;
  --text-secondary: #52514e;
  --text-muted: #78766f;
  --slot-1: #2a78d6;
  --slot-2: #eb6834;
  --slot-3: #1baf7a;
  --track: #cde2fb;
  --good: #0ca30c;
  --warning: #fab219;
  --critical: #d03b3b;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --surface-0: #121211;
    --surface-1: #1a1a19;
    --surface-2: #252523;
    --border: #383835;
    --border-strong: #52514e;
    --text-primary: #ffffff;
    --text-secondary: #c3c2b7;
    --text-muted: #97958c;
    --slot-1: #3987e5;
    --slot-2: #d95926;
    --slot-3: #199e70;
    --track: #184f95;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --surface-0: #121211;
  --surface-1: #1a1a19;
  --surface-2: #252523;
  --border: #383835;
  --border-strong: #52514e;
  --text-primary: #ffffff;
  --text-secondary: #c3c2b7;
  --text-muted: #97958c;
  --slot-1: #3987e5;
  --slot-2: #d95926;
  --slot-3: #199e70;
  --track: #184f95;
}

* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 24px 16px 64px;
  background: var(--surface-0);
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP",
    "Yu Gothic UI", Meiryo, system-ui, sans-serif;
  font-size: 15px;
  line-height: 1.6;
  -webkit-text-size-adjust: 100%;
}
.wrap { max-width: 940px; margin: 0 auto; }

h1 { font-size: 20px; font-weight: 650; margin: 0 0 4px; letter-spacing: .01em; }
.sub { color: var(--text-muted); font-size: 13px; margin-bottom: 20px; }

/* KPI row */
.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
  margin-bottom: 24px;
}
.kpi {
  background: var(--surface-1);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
}
.kpi .label { font-size: 12px; color: var(--text-secondary); }
.kpi .value {
  font-size: 34px;
  font-weight: 600;
  font-variant-numeric: proportional-nums;
  line-height: 1.15;
}
.kpi .note { font-size: 11px; color: var(--text-muted); }

/* filter row */
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 20px;
}
.filters .hint { font-size: 12px; color: var(--text-muted); margin-right: 4px; }
.chip {
  font: inherit;
  font-size: 13px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  background: var(--surface-1);
  color: var(--text-secondary);
  cursor: pointer;
}
.chip[aria-pressed="true"] {
  background: var(--slot-1);
  border-color: var(--slot-1);
  color: #fff;
}

/* project + session */
.project { margin-bottom: 28px; }
.project > h2 {
  font-size: 14px;
  font-weight: 650;
  margin: 0 0 2px;
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.project .cwd {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  word-break: break-all;
}
.project .rule { height: 1px; background: var(--border); margin: 8px 0 12px; }

.card {
  background: var(--surface-1);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 14px 16px;
  margin-bottom: 10px;
}
.card.off-track { border-color: var(--warning); }
.card-head { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
.goal { font-size: 15.5px; font-weight: 600; flex: 1 1 240px; min-width: 0; }

.pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 500;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--text-secondary);
  white-space: nowrap;
}
.dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.dot.run { background: var(--good); }
.dot.idle { background: var(--border-strong); }

.meta {
  font-size: 11.5px;
  color: var(--text-muted);
  margin-top: 2px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  word-break: break-all;
}

/* meter */
.meter { margin: 12px 0 4px; }
.meter .top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 5px;
}
.meter .track {
  height: 8px;
  border-radius: 4px;
  background: var(--track);
  overflow: hidden;
}
.meter .fill {
  height: 100%;
  border-radius: 0 4px 4px 0;
  background: var(--slot-1);
  min-width: 2px;
}
.meter .fill.done { background: var(--good); border-radius: 4px; }
.meter .none { font-size: 12px; color: var(--text-muted); }

/* task lists */
.tasks { margin: 10px 0 0; padding: 0; list-style: none; }
.tasks li {
  display: flex;
  gap: 8px;
  font-size: 13.5px;
  padding: 2px 0;
  color: var(--text-secondary);
}
.tasks li .mark { flex: none; width: 1.2em; text-align: center; }
.tasks li.active { color: var(--text-primary); font-weight: 550; }
.tasks li.active .mark { color: var(--slot-1); }
.tasks li.done { color: var(--text-muted); text-decoration: line-through; }

.section-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: .06em;
  color: var(--text-muted);
  margin: 14px 0 4px;
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  flex: none;
  color: var(--text-secondary);
}
.swatch { width: 9px; height: 9px; border-radius: 2px; flex: none; }
.swatch.s1 { background: var(--slot-1); }
.swatch.s2 { background: var(--slot-2); }
.swatch.s3 { background: var(--slot-3); }
.swatch.s0 { background: var(--border-strong); }

.subs { margin: 0; padding: 0; list-style: none; }
.subs li {
  display: flex;
  gap: 8px;
  align-items: baseline;
  font-size: 13.5px;
  padding: 3px 0;
  color: var(--text-secondary);
}
.subs li .txt { min-width: 0; overflow-wrap: anywhere; }
.subs li time { flex: none; font-size: 11px; color: var(--text-muted); }

.resume {
  margin-top: 12px;
  padding: 9px 12px;
  border-radius: 8px;
  background: var(--surface-2);
  border-left: 3px solid var(--warning);
  font-size: 13.5px;
}
.resume .lead { font-weight: 600; color: var(--text-primary); }

.stats {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
  font-size: 11.5px;
  color: var(--text-muted);
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

/* table view */
details.table-view { margin-top: 32px; }
details.table-view summary {
  cursor: pointer;
  font-size: 13px;
  color: var(--text-secondary);
  padding: 6px 0;
}
.scroller { overflow-x: auto; margin-top: 10px; }
table { border-collapse: collapse; width: 100%; font-size: 12.5px; min-width: 620px; }
th, td {
  text-align: left;
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
th { color: var(--text-secondary); font-weight: 600; white-space: nowrap; }
td.num { text-align: right; font-variant-numeric: tabular-nums; }

.empty { color: var(--text-muted); font-size: 14px; padding: 32px 0; }
footer { margin-top: 40px; font-size: 11.5px; color: var(--text-muted); }
`;

const SCRIPT = `
(function () {
  var chips = document.querySelectorAll('.chip[data-filter]');
  var cards = Array.prototype.slice.call(document.querySelectorAll('.card'));
  function apply(mode) {
    cards.forEach(function (card) {
      var ok =
        mode === 'all' ||
        (mode === 'running' && card.dataset.running === '1') ||
        (mode === 'offtrack' && card.dataset.offtrack === '1');
      card.hidden = !ok;
    });
    document.querySelectorAll('.project').forEach(function (p) {
      var visible = p.querySelectorAll('.card:not([hidden])').length;
      p.hidden = visible === 0;
    });
  }
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c === chip)); });
      apply(chip.dataset.filter);
    });
  });
})();
`;

function meter(progress) {
  if (!progress) {
    return '<div class="meter"><div class="none">todo未使用 — 進捗は指示履歴から読んでください</div></div>';
  }
  const pct = Math.round(progress.ratio * 100);
  const done = pct === 100 ? ' done' : '';
  return `<div class="meter">
      <div class="top"><span>本筋の進捗</span><span>${pct}% <span style="color:var(--text-muted)">(${progress.done}/${progress.total})</span></span></div>
      <div class="track" role="img" aria-label="進捗 ${pct}パーセント、${progress.total}件中${progress.done}件完了">
        <div class="fill${done}" style="width:${pct}%"></div>
      </div>
    </div>`;
}

function badge(kind) {
  const k = KINDS[kind] ?? KINDS.followup;
  return `<span class="badge"><span class="swatch s${k.slot}"></span>${k.icon} ${k.label}</span>`;
}

function sessionCard(s) {
  const f = s.focus;
  const parts = [];

  parts.push(
    `<article class="card${f.offTrack ? ' off-track' : ''}" data-running="${s.running ? 1 : 0}" data-offtrack="${f.offTrack ? 1 : 0}">`,
  );
  parts.push('<div class="card-head">');
  parts.push(`<div class="goal">${esc(f.goal ?? '(プロンプトなし)')}</div>`);
  parts.push(
    s.running
      ? '<span class="pill"><span class="dot run"></span>実行中</span>'
      : '<span class="pill"><span class="dot idle"></span>停止</span>',
  );
  parts.push('</div>');

  const meta = [s.sessionId ? s.sessionId.slice(0, 8) : '', relativeTime(s.lastSeen)];
  if (s.gitBranch) meta.push(s.gitBranch);
  parts.push(`<div class="meta">${esc(meta.filter(Boolean).join('  ·  '))}</div>`);

  parts.push(meter(f.progress));

  if (f.active || f.pending.length) {
    parts.push('<ul class="tasks">');
    if (f.active) {
      parts.push(
        `<li class="active"><span class="mark">▶</span><span>${esc(f.active.activeForm ?? f.active.content)}</span></li>`,
      );
    }
    for (const t of f.pending.slice(0, 6)) {
      parts.push(`<li><span class="mark">○</span><span>${esc(t.content)}</span></li>`);
    }
    if (f.pending.length > 6) {
      parts.push(
        `<li><span class="mark"></span><span>… 他 ${f.pending.length - 6} 件</span></li>`,
      );
    }
    parts.push('</ul>');
  }

  if (f.subTasks.length) {
    parts.push(`<div class="section-label">サブ / 手直し (${f.subTasks.length})</div>`);
    parts.push('<ul class="subs">');
    for (const p of f.subTasks.slice(-6)) {
      parts.push(
        `<li>${badge(p.kind)}<span class="txt">${esc(p.text)}</span><time>${esc(relativeTime(p.at))}</time></li>`,
      );
    }
    parts.push('</ul>');
  }

  if (f.offTrack && f.resume) {
    parts.push(
      `<div class="resume">⚠ <span class="lead">本筋に戻る:</span> ${esc(f.resume.text)}</div>`,
    );
  }

  const stats = [
    `${s.prompts.length} 指示`,
    `${s.editedFiles.length} ファイル編集`,
    `${s.commits} commit`,
  ];
  if (s.interruptions) stats.push(`${s.interruptions} 中断`);
  if (s.subagentTurns) stats.push(`${s.subagentTurns} subagent`);
  parts.push(`<div class="stats">${stats.map((x) => `<span>${esc(x)}</span>`).join('')}</div>`);
  parts.push('</article>');

  return parts.join('\n');
}

function tableView(sessions) {
  const rows = sessions
    .map((s) => {
      const f = s.focus;
      const pct = f.progress ? `${Math.round(f.progress.ratio * 100)}%` : '—';
      return `<tr>
        <td>${esc(s.project ?? '')}</td>
        <td>${esc(f.goal ?? '')}</td>
        <td>${s.running ? '実行中' : '停止'}</td>
        <td class="num">${pct}</td>
        <td>${esc(f.active ? (f.active.activeForm ?? f.active.content) : '—')}</td>
        <td class="num">${f.subTasks.length}</td>
        <td>${esc(relativeTime(s.lastSeen))}</td>
      </tr>`;
    })
    .join('\n');

  return `<details class="table-view">
    <summary>全セッションを表で見る</summary>
    <div class="scroller">
      <table>
        <thead><tr>
          <th>プロジェクト</th><th>本筋</th><th>状態</th><th>進捗</th>
          <th>進行中タスク</th><th>サブ</th><th>最終更新</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </details>`;
}

/** @param {{title?: string, note?: string}} [opts] */
export function renderHtml(data, opts = {}) {
  const total = data.sessions.length;
  const running = data.sessions.filter((s) => s.running).length;
  const offTrack = data.sessions.filter((s) => s.focus.offTrack).length;
  const subTotal = data.sessions.reduce((n, s) => n + s.focus.subTasks.length, 0);

  const kpi = (label, value, note) =>
    `<div class="kpi"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="note">${esc(note)}</div></div>`;

  const body = total
    ? data.projects
        .map(
          (p) => `<section class="project">
          <h2>${esc(p.name)} <span class="cwd">${esc(p.cwd)}</span></h2>
          <div class="rule"></div>
          ${p.sessions.map(sessionCard).join('\n')}
        </section>`,
        )
        .join('\n')
    : '<p class="empty">対象セッションがありません。--days を増やすか --all を指定してください。</p>';

  const title = opts.title ?? 'Claude Code セッション ダッシュボード';

  return `<title>${esc(title)}</title>
<style>${STYLE}</style>
<div class="wrap">
  <h1>${esc(title)}</h1>
  <div class="sub">生成: ${esc(new Date(data.generatedAt).toLocaleString('ja-JP'))}${
    opts.note ? ` · ${esc(opts.note)}` : ''
  }</div>

  <div class="kpis">
    ${kpi('プロジェクト', String(data.projects.length), '作業ディレクトリ単位')}
    ${kpi('セッション', String(total), '集計対象')}
    ${kpi('実行中', String(running), 'プロセス生存')}
    ${kpi('脱線中', String(offTrack), '最新指示が手直し / 方針変更')}
    ${kpi('サブタスク', String(subTotal), '本筋から外れた指示の総数')}
  </div>

  <div class="filters">
    <span class="hint">表示:</span>
    <button class="chip" data-filter="all" aria-pressed="true">すべて</button>
    <button class="chip" data-filter="running" aria-pressed="false">実行中のみ</button>
    <button class="chip" data-filter="offtrack" aria-pressed="false">脱線中のみ</button>
  </div>

  ${body}
  ${total ? tableView(data.sessions) : ''}

  <footer>
    「本筋」= セッション最初の指示。「サブ / 手直し」= それ以降の修正・方針変更系の指示。
    進捗は TodoWrite の状態から算出しています。
  </footer>
</div>
<script>${SCRIPT}</script>
`;
}
