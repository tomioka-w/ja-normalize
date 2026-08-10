/** Terminal rendering for the session dashboard. */

import { relativeTime, oneLine } from './collect.mjs';

const useColor = process.env.NO_COLOR === undefined && process.stdout.isTTY !== false;
const paint = (code) => (s) => (useColor ? `[${code}m${s}[0m` : String(s));

const c = {
  bold: paint('1'),
  dim: paint('2'),
  red: paint('31'),
  green: paint('32'),
  yellow: paint('33'),
  blue: paint('34'),
  magenta: paint('35'),
  cyan: paint('36'),
};

const KIND_LABEL = {
  detour: { icon: '🔧', label: '手直し', color: c.yellow },
  steer: { icon: '↩️ ', label: '方針変更', color: c.magenta },
  advance: { icon: '▶', label: '前進', color: c.cyan },
  followup: { icon: '·', label: '追加', color: c.dim },
  main: { icon: '★', label: '本筋', color: c.bold },
};

function bar(ratio, width = 18) {
  const filled = Math.round(ratio * width);
  return `${'█'.repeat(filled)}${'░'.repeat(Math.max(0, width - filled))}`;
}

function progressLine(progress) {
  if (!progress) return c.dim('進捗: todo未使用');
  const pct = Math.round(progress.ratio * 100);
  const color = pct === 100 ? c.green : pct >= 50 ? c.cyan : c.yellow;
  return `進捗: ${color(bar(progress.ratio))} ${color(`${pct}%`)} ${c.dim(`(${progress.done}/${progress.total})`)}`;
}

function renderSession(s, { verbose }) {
  const f = s.focus;
  const out = [];

  const status = s.running ? c.green('● 実行中') : c.dim('○ 停止');
  const branch = s.gitBranch ? c.dim(` ${s.gitBranch}`) : '';
  out.push(`  ${status}  ${c.bold(oneLine(f.goal ?? '(プロンプトなし)', 68))}`);
  out.push(
    `      ${c.dim(`${s.sessionId.slice(0, 8)} · ${relativeTime(s.lastSeen)}`)}${branch}`,
  );
  out.push(`      ${progressLine(f.progress)}`);

  if (f.active) {
    out.push(`      ${c.cyan('▶ 進行中')} ${oneLine(f.active.activeForm ?? f.active.content, 66)}`);
  }

  const pending = f.pending.slice(0, verbose ? 20 : 3);
  for (const t of pending) {
    out.push(`      ${c.dim('○')} ${c.dim(oneLine(t.content, 66))}`);
  }
  if (f.pending.length > pending.length) {
    out.push(`      ${c.dim(`  … 他 ${f.pending.length - pending.length} 件`)}`);
  }

  const subs = verbose ? f.subTasks : f.subTasks.slice(-3);
  if (subs.length) {
    out.push(`      ${c.yellow('サブ / 手直し')}`);
    for (const p of subs) {
      const meta = KIND_LABEL[p.kind];
      out.push(`        ${meta.icon} ${meta.color(oneLine(p.text, 62))}`);
    }
    if (f.subTasks.length > subs.length) {
      out.push(`        ${c.dim(`… 他 ${f.subTasks.length - subs.length} 件`)}`);
    }
  }

  if (f.offTrack && f.resume) {
    out.push(`      ${c.magenta('⬅ 本筋に戻る:')} ${oneLine(f.resume.text, 58)}`);
  }

  const stats = [
    `${s.prompts.length} 指示`,
    `${s.editedFiles.length} ファイル`,
    `${s.commits} commit`,
  ];
  if (s.interruptions) stats.push(`${s.interruptions} 中断`);
  if (s.subagentTurns) stats.push(`${s.subagentTurns} subagent`);
  out.push(`      ${c.dim(stats.join(' · '))}`);

  if (verbose && s.editedFiles.length) {
    const files = s.editedFiles.slice(0, 8).map((f2) => f2.path.split('/').slice(-2).join('/'));
    out.push(`      ${c.dim(`触ったファイル: ${files.join(', ')}`)}`);
  }

  return out.join('\n');
}

export function renderTerminal(data, { verbose = false } = {}) {
  const lines = [];
  const totalSessions = data.sessions.length;
  const running = data.sessions.filter((s) => s.running).length;
  const offTrack = data.sessions.filter((s) => s.focus.offTrack).length;

  lines.push('');
  lines.push(
    c.bold('  Claude Code セッション ダッシュボード') +
      c.dim(`  ${new Date(data.generatedAt).toLocaleString('ja-JP')}`),
  );
  lines.push(
    c.dim(
      `  ${data.projects.length} プロジェクト · ${totalSessions} セッション · 実行中 ${running} · 脱線中 ${offTrack}`,
    ),
  );
  lines.push('');

  if (!totalSessions) {
    lines.push(c.dim('  対象セッションなし。--days を増やすか --all を試してください。'));
    lines.push('');
    return lines.join('\n');
  }

  for (const project of data.projects) {
    const anyRunning = project.sessions.some((s) => s.running);
    const marker = anyRunning ? c.green('▌') : c.dim('▌');
    lines.push(`${marker} ${c.bold(c.blue(project.name))} ${c.dim(project.cwd)}`);
    for (const s of project.sessions) {
      lines.push(renderSession(s, { verbose }));
      lines.push('');
    }
  }

  return lines.join('\n');
}
