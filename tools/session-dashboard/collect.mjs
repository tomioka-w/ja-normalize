/**
 * Reads Claude Code session transcripts off disk and boils each one down to
 * "what was this session actually about, and where did it drift to".
 *
 * Everything here is pure enough to test: `parseTranscript` takes JSONL lines,
 * only `collect` touches the filesystem.
 */

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * Transcript text that is machinery, not something the human typed.
 *
 * Flags like `isMeta` would cover most of this, but a session that was resumed
 * or synced from another machine replays its earlier events with every flag
 * stripped — so the text itself has to be the fallback discriminator.
 */
const META_PREFIXES = [
  '<system-reminder>',
  '<local-command-stdout>',
  '<local-command-stderr>',
  '<local-command-caveat>',
  '<command-message>',
  '<user-prompt-submit-hook>',
  '<github-webhook-activity>',
  '<untrusted_external_data',
  '<post-tool-use-hook>',
  '<stop-hook>',
  'Base directory for this skill:',
  'This session is being continued from a previous conversation',
  '[Image:',
  'Caveat:',
  'API Error',
];

/** `/clear` wipes the context, so the main line restarts after it. */
const RESET_COMMANDS = new Set(['/clear', '/compact']);

const INTERRUPT_MARKERS = ['[Request interrupted', '[Request cancelled'];

/**
 * Prompts that read as "small fix / cleanup", i.e. the detail work that pulls
 * you off the main line. Deliberately generous on Japanese phrasing.
 */
const DETOUR_PATTERNS = [
  /直し(て|た)?/,
  /なおして/,
  /修正/,
  /バグ/,
  /エラー/,
  /落ちて/,
  /失敗して/,
  /通らない/,
  /動かない/,
  /抜けて/,
  /漏れて/,
  /タイポ/,
  /誤字/,
  /表記/,
  /整えて/,
  /揃えて/,
  /リネーム/,
  /フォーマット/,
  /インデント/,
  /コメント(を)?(足|付|つ)/,
  /ついでに/,
  /細かい/,
  /ちょっとだけ/,
  /一箇所/,
  /\bfix\b/i,
  /\bbug\b/i,
  /\btypo\b/i,
  /\blint\b/i,
  /\bformat(ting)?\b/i,
  /\brename\b/i,
  /failing test/i,
  /\bnit\b/i,
];

/** Prompts that redirect or undo — course corrections, not detail work. */
const STEER_PATTERNS = [
  /やめて/,
  /中止/,
  /戻して/,
  /元に戻/,
  /取り消/,
  /そうじゃな/,
  /違う/,
  /ではなく/,
  /じゃなく/,
  /やり直/,
  /作り直/,
  /方針(を)?変/,
  /\brevert\b/i,
  /\bundo\b/i,
  /roll ?back/i,
  /\bstop\b/i,
  /instead of/i,
  /never mind/i,
];

/** Prompts that push the main line forward. */
const ADVANCE_PATTERNS = [
  /次(は|に)/,
  /続け(て|る)/,
  /進めて/,
  /実装して/,
  /追加して/,
  /作って/,
  /対応して/,
  /テスト(を)?(書|追加)/,
  /ドキュメント/,
  /リファクタ/,
  /設計/,
  /\bimplement\b/i,
  /\badd\b/i,
  /\bbuild\b/i,
  /\bcontinue\b/i,
  /\bnext\b/i,
  /\bdesign\b/i,
  /\brefactor\b/i,
];

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'create_or_update_file']);

/**
 * How much of a prompt carries the instruction. People put the ask first and
 * paste the material after, so matching keywords across a 10k-character pasted
 * document classifies on its prose rather than on the request.
 */
const INSTRUCTION_WINDOW = 200;

/**
 * Buckets a human prompt. `index === 0` is always the main line: the first
 * thing you asked for is, by definition, what the session is about.
 */
export function classifyPrompt(text, index = 1) {
  if (index === 0) return 'main';
  const head = String(text).slice(0, INSTRUCTION_WINDOW);
  if (STEER_PATTERNS.some((re) => re.test(head))) return 'steer';
  if (DETOUR_PATTERNS.some((re) => re.test(head))) return 'detour';
  if (ADVANCE_PATTERNS.some((re) => re.test(head))) return 'advance';
  return 'followup';
}

/** Collapses a prompt to a single readable line. */
export function oneLine(text, max = 120) {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function isMeta(text) {
  const t = text.trimStart();
  return META_PREFIXES.some((p) => t.startsWith(p));
}

/** Pulls plain text out of a message body, which may be a string or blocks. */
function messageText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n');
}

/** `<command-name>/foo</command-name>` wrappers are real user actions. */
function slashCommand(text) {
  const m = text.match(/<command-name>\s*(\/[^<\s]+)/);
  return m ? m[1] : null;
}

/**
 * Turns one transcript's JSONL lines into a session summary.
 *
 * @param {string[]|string} input lines (or the whole file body)
 * @param {{sessionId?: string, file?: string}} [meta]
 */
export function parseTranscript(input, meta = {}) {
  const lines = Array.isArray(input) ? input : String(input).split('\n');

  const session = {
    sessionId: meta.sessionId ?? null,
    file: meta.file ?? null,
    cwd: null,
    gitBranch: null,
    version: null,
    entrypoint: null,
    title: null,
    firstSeen: null,
    lastSeen: null,
    prompts: [],
    resets: 0,
    todos: [],
    todoSource: null,
    editedFiles: [],
    commits: 0,
    interruptions: 0,
    assistantTurns: 0,
    toolCalls: 0,
    subagentTurns: 0,
    errors: [],
  };

  const editedSeen = new Map();
  let promptIndex = 0;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line[0] !== '{') continue;

    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue; // a half-written last line is normal on a live session
    }

    if (ev.sessionId && !session.sessionId) session.sessionId = ev.sessionId;
    // The session's home is where it started. `cwd` follows the shell, so a
    // single `cd` would otherwise move the session into another project group.
    if (ev.cwd && !session.cwd) session.cwd = ev.cwd;
    if (ev.gitBranch) session.gitBranch = ev.gitBranch;
    if (ev.version) session.version = ev.version;
    if (ev.entrypoint) session.entrypoint = ev.entrypoint;
    if (ev.timestamp) {
      if (!session.firstSeen || ev.timestamp < session.firstSeen) session.firstSeen = ev.timestamp;
      if (!session.lastSeen || ev.timestamp > session.lastSeen) session.lastSeen = ev.timestamp;
    }

    // Compaction summaries make the best session titles when present.
    if (ev.type === 'summary' && typeof ev.summary === 'string') {
      session.title = oneLine(ev.summary, 90);
      continue;
    }

    if (ev.isSidechain) {
      if (ev.type === 'assistant') session.subagentTurns += 1;
      continue; // subagent chatter is not the human's train of thought
    }

    if (ev.type === 'user') {
      // Tool results are plumbing, not prompts. `isMeta`/`sourceToolUseID` mark
      // content a tool injected into the conversation — a Skill body, a hook's
      // output — which arrives as a user turn but nobody typed it.
      if (ev.toolUseResult !== undefined || ev.sourceToolAssistantUUID) continue;
      if (ev.isMeta === true || ev.sourceToolUseID) continue;
      if (ev.isCompactSummary === true) continue;

      const text = messageText(ev.message?.content);
      if (!text.trim()) continue;

      if (INTERRUPT_MARKERS.some((m) => text.includes(m))) {
        session.interruptions += 1;
        continue;
      }

      // `/clear` wipes the context the session was working against, so whatever
      // came before it is no longer the main line — the next prompt starts one.
      const cmd = slashCommand(text);
      if (cmd) {
        if (RESET_COMMANDS.has(cmd)) {
          session.prompts.length = 0;
          session.resets += 1;
          promptIndex = 0;
        }
        // Other slash commands (/save, /gitsync, /model) are housekeeping, not
        // a statement of intent — they would otherwise read as the main line.
        continue;
      }

      if (isMeta(text)) continue;
      if (ev.origin && ev.origin.kind && ev.origin.kind !== 'human') continue;

      session.prompts.push({
        index: promptIndex,
        at: ev.timestamp ?? null,
        text: oneLine(text, 400),
        kind: classifyPrompt(text, promptIndex),
      });
      promptIndex += 1;
      continue;
    }

    if (ev.type === 'assistant') {
      session.assistantTurns += 1;
      const blocks = Array.isArray(ev.message?.content) ? ev.message.content : [];
      for (const b of blocks) {
        if (b?.type !== 'tool_use') continue;
        session.toolCalls += 1;

        if (b.name === 'TodoWrite' && Array.isArray(b.input?.todos)) {
          session.todos = b.input.todos.map((t) => ({
            content: String(t.content ?? ''),
            status: String(t.status ?? 'pending'),
            activeForm: t.activeForm ? String(t.activeForm) : null,
          }));
          session.todoSource = 'transcript';
        }

        if (EDIT_TOOLS.has(b.name)) {
          const path = b.input?.file_path ?? b.input?.path ?? b.input?.notebook_path;
          if (path) editedSeen.set(path, (editedSeen.get(path) ?? 0) + 1);
        }

        if (b.name === 'Bash' && typeof b.input?.command === 'string') {
          const commits = b.input.command.match(/git\s+commit/g);
          if (commits) session.commits += commits.length;
        }
      }
    }
  }

  session.editedFiles = [...editedSeen.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([path, count]) => ({ path, count }));

  if (!session.title && session.prompts.length) {
    session.title = oneLine(session.prompts[0].text, 90);
  }

  return session;
}

/**
 * Derives the "so where am I" view: the main goal, todo progress, the detail
 * work that happened since, and what to pick back up.
 */
export function deriveFocus(session) {
  const prompts = session.prompts;
  const main = prompts.find((p) => p.kind === 'main') ?? null;
  const since = prompts.slice(1);

  const total = session.todos.length;
  const done = session.todos.filter((t) => t.status === 'completed').length;
  const active = session.todos.find((t) => t.status === 'in_progress') ?? null;
  const pending = session.todos.filter((t) => t.status === 'pending');

  const latest = prompts.length ? prompts[prompts.length - 1] : null;
  const offTrack = Boolean(latest && latest.index > 0 && (latest.kind === 'detour' || latest.kind === 'steer'));

  // What to return to: the in-flight todo, else the next pending one, else the
  // last prompt that pushed the main line forward.
  let resume = null;
  if (active) resume = { source: 'todo', text: active.activeForm ?? active.content };
  else if (pending.length) resume = { source: 'todo', text: pending[0].content };
  else {
    const lastAdvance = [...prompts].reverse().find((p) => p.kind === 'main' || p.kind === 'advance');
    if (lastAdvance) resume = { source: 'prompt', text: lastAdvance.text };
  }

  const goal = main ? main.text : session.title;

  // Pointing back at the goal already printed at the top of the card tells the
  // reader nothing — drop the callout in that case.
  if (resume && resume.text === goal) resume = null;

  return {
    goal,
    progress: total ? { done, total, ratio: done / total } : null,
    active,
    pending,
    subTasks: since.filter((p) => p.kind === 'detour' || p.kind === 'steer'),
    followUps: since.filter((p) => p.kind !== 'detour' && p.kind !== 'steer'),
    latest,
    offTrack,
    resume,
  };
}

/** Sessions whose PID is still alive, per `~/.claude/sessions/*.json`. */
function readLiveSessions(claudeDir) {
  const dir = join(claudeDir, 'sessions');
  const live = new Map();
  if (!existsSync(dir)) return live;

  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const info = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (!info.sessionId || !info.pid) continue;
      let running = false;
      try {
        process.kill(info.pid, 0);
        running = true;
      } catch {
        running = false; // stale registry entry
      }
      if (running) live.set(info.sessionId, { pid: info.pid, name: info.name ?? null });
    } catch {
      /* skip unreadable entry */
    }
  }
  return live;
}

/**
 * `~/.claude/todos/<sessionId>-agent-*.json` is the live todo state and wins
 * over whatever the transcript last recorded.
 */
function readTodoFiles(claudeDir) {
  const dir = join(claudeDir, 'todos');
  const bySession = new Map();
  if (!existsSync(dir)) return bySession;

  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const sessionId = name.replace(/\.json$/, '').split('-agent-')[0];
    const path = join(dir, name);
    try {
      const st = statSync(path);
      const parsed = JSON.parse(readFileSync(path, 'utf8'));
      const todos = Array.isArray(parsed) ? parsed : parsed?.todos;
      if (!Array.isArray(todos) || todos.length === 0) continue;
      const prev = bySession.get(sessionId);
      if (prev && prev.mtime >= st.mtimeMs) continue;
      bySession.set(sessionId, {
        mtime: st.mtimeMs,
        todos: todos.map((t) => ({
          content: String(t.content ?? ''),
          status: String(t.status ?? 'pending'),
          activeForm: t.activeForm ? String(t.activeForm) : null,
        })),
      });
    } catch {
      /* skip unreadable entry */
    }
  }
  return bySession;
}

/**
 * Scans every project transcript under a Claude Code home directory.
 *
 * @param {{claudeDir?: string, days?: number, project?: string, limit?: number, includeEmpty?: boolean}} [opts]
 */
export function collect(opts = {}) {
  const claudeDir = opts.claudeDir ?? join(homedir(), '.claude');
  const projectsDir = join(claudeDir, 'projects');
  if (!existsSync(projectsDir)) {
    return { claudeDir, generatedAt: new Date().toISOString(), sessions: [], projects: [] };
  }

  const cutoff =
    typeof opts.days === 'number' && Number.isFinite(opts.days)
      ? Date.now() - opts.days * 86_400_000
      : null;

  const live = readLiveSessions(claudeDir);
  const todoFiles = readTodoFiles(claudeDir);
  const sessions = [];

  for (const projectDir of readdirSync(projectsDir)) {
    const dir = join(projectsDir, projectDir);
    let entries;
    try {
      if (!statSync(dir).isDirectory()) continue;
      entries = readdirSync(dir);
    } catch {
      continue;
    }

    for (const name of entries) {
      if (!name.endsWith('.jsonl')) continue;
      const file = join(dir, name);
      let st;
      try {
        st = statSync(file);
      } catch {
        continue;
      }
      if (cutoff !== null && st.mtimeMs < cutoff) continue;

      let body;
      try {
        body = readFileSync(file, 'utf8');
      } catch {
        continue;
      }

      const session = parseTranscript(body, {
        sessionId: name.replace(/\.jsonl$/, ''),
        file,
      });
      if (!session.prompts.length && !opts.includeEmpty) continue;

      const liveTodos = todoFiles.get(session.sessionId);
      if (liveTodos) {
        session.todos = liveTodos.todos;
        session.todoSource = 'todos-file';
      }

      session.projectDir = projectDir;
      session.project = session.cwd ? session.cwd.split('/').filter(Boolean).pop() : projectDir;
      session.mtime = new Date(st.mtimeMs).toISOString();
      session.lastSeen = session.lastSeen ?? session.mtime;
      session.running = live.has(session.sessionId);
      session.pid = live.get(session.sessionId)?.pid ?? null;
      session.focus = deriveFocus(session);
      sessions.push(session);
    }
  }

  if (opts.project) {
    const needle = opts.project.toLowerCase();
    const filtered = sessions.filter(
      (s) =>
        (s.cwd ?? '').toLowerCase().includes(needle) ||
        (s.project ?? '').toLowerCase().includes(needle),
    );
    sessions.length = 0;
    sessions.push(...filtered);
  }

  sessions.sort((a, b) => {
    if (a.running !== b.running) return a.running ? -1 : 1;
    return String(b.lastSeen).localeCompare(String(a.lastSeen));
  });

  const trimmed = opts.limit ? sessions.slice(0, opts.limit) : sessions;

  return {
    claudeDir,
    generatedAt: new Date().toISOString(),
    sessions: trimmed,
    projects: groupByProject(trimmed),
  };
}

/** Groups sessions under their working directory. */
export function groupByProject(sessions) {
  const byCwd = new Map();
  for (const s of sessions) {
    const key = s.cwd ?? s.projectDir ?? 'unknown';
    if (!byCwd.has(key)) {
      byCwd.set(key, { cwd: key, name: s.project ?? key, sessions: [] });
    }
    byCwd.get(key).sessions.push(s);
  }
  return [...byCwd.values()].sort((a, b) => {
    const aRunning = a.sessions.some((s) => s.running);
    const bRunning = b.sessions.some((s) => s.running);
    if (aRunning !== bRunning) return aRunning ? -1 : 1;
    const aLast = a.sessions[0]?.lastSeen ?? '';
    const bLast = b.sessions[0]?.lastSeen ?? '';
    return String(bLast).localeCompare(String(aLast));
  });
}

/** "3分前" / "2時間前" / "4日前" */
export function relativeTime(iso, now = Date.now()) {
  if (!iso) return '不明';
  const diff = now - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return '不明';
  if (diff < 60_000) return 'たった今';
  const min = Math.floor(diff / 60_000);
  if (min < 60) return `${min}分前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour}時間前`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day}日前`;
  return `${Math.floor(day / 30)}ヶ月前`;
}
