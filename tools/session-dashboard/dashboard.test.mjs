import { describe, it, expect } from 'vitest';
import {
  parseTranscript,
  deriveFocus,
  classifyPrompt,
  oneLine,
  relativeTime,
  groupByProject,
} from './collect.mjs';
import { renderHtml } from './render-html.mjs';
import { renderTerminal } from './render-term.mjs';

/** Builds a transcript line with the fields the real format carries. */
function line(obj) {
  return JSON.stringify({
    sessionId: 'sess-1',
    cwd: '/work/demo',
    gitBranch: 'main',
    version: '2.1.226',
    isSidechain: false,
    ...obj,
  });
}

const humanPrompt = (text, at) =>
  line({
    type: 'user',
    timestamp: at,
    origin: { kind: 'human' },
    message: { role: 'user', content: text },
  });

const toolResult = (at) =>
  line({
    type: 'user',
    timestamp: at,
    toolUseResult: { ok: true },
    message: { role: 'user', content: [{ type: 'tool_result', content: 'done' }] },
  });

const assistantTools = (blocks, at) =>
  line({ type: 'assistant', timestamp: at, message: { role: 'assistant', content: blocks } });

describe('classifyPrompt', () => {
  it('treats the first prompt as the main line regardless of wording', () => {
    expect(classifyPrompt('typoを直して', 0)).toBe('main');
  });

  it('detects Japanese fix-up requests as detours', () => {
    for (const t of ['テストが落ちてるので直して', '誤字を修正', 'ついでにlintかけて']) {
      expect(classifyPrompt(t, 1)).toBe('detour');
    }
  });

  it('detects course corrections as steers', () => {
    for (const t of ['それはやめて', 'さっきの変更を戻して', 'not that, use a map instead of an array']) {
      expect(classifyPrompt(t, 2)).toBe('steer');
    }
  });

  it('detects main-line pushes as advances', () => {
    for (const t of ['次にCLIを実装して', 'テストを追加して', 'continue with the parser']) {
      expect(classifyPrompt(t, 3)).toBe('advance');
    }
  });

  it('falls back to followup for anything unclassified', () => {
    expect(classifyPrompt('どう思う？', 1)).toBe('followup');
  });

  it('classifies on the instruction, not on pasted material', () => {
    // Real case: an "implement this" ask followed by 11k characters of syllabus
    // whose prose contains 違う and ではなく. The ask leads, so it wins.
    const pasted = `以下のシラバスに沿って実装してください。\n\n${'あ'.repeat(400)}簿記は違う。${'い'.repeat(400)}壊れたのではなく、書き忘れた。`;
    expect(classifyPrompt(pasted, 1)).toBe('advance');
  });

  it('prefers steer over detour when a prompt reads as both', () => {
    // "違う" (steer) wins over "修正" (detour) — a redirect, not detail work.
    expect(classifyPrompt('違う、その修正はいらない', 1)).toBe('steer');
  });
});

describe('parseTranscript', () => {
  const transcript = [
    line({ type: 'queue-operation', operation: 'enqueue', content: 'ignored' }),
    humanPrompt('CSVインポート機能を実装して', '2026-08-10T01:00:00.000Z'),
    assistantTools(
      [
        { type: 'text', text: 'ok' },
        {
          type: 'tool_use',
          name: 'TodoWrite',
          input: {
            todos: [
              { content: 'パーサを書く', status: 'completed', activeForm: 'パーサを書いている' },
              { content: '検証を書く', status: 'in_progress', activeForm: '検証を書いている' },
              { content: 'CLIを繋ぐ', status: 'pending', activeForm: 'CLIを繋いでいる' },
            ],
          },
        },
        { type: 'tool_use', name: 'Write', input: { file_path: '/work/demo/src/parse.ts' } },
        { type: 'tool_use', name: 'Bash', input: { command: 'git add -A && git commit -m wip' } },
      ],
      '2026-08-10T01:05:00.000Z',
    ),
    toolResult('2026-08-10T01:05:30.000Z'),
    humanPrompt('READMEのtypoを直して', '2026-08-10T02:00:00.000Z'),
    line({
      type: 'user',
      timestamp: '2026-08-10T02:01:00.000Z',
      message: { role: 'user', content: '<system-reminder>noise</system-reminder>' },
    }),
    line({
      type: 'user',
      timestamp: '2026-08-10T02:02:00.000Z',
      message: { role: 'user', content: '[Request interrupted by user]' },
    }),
    line({
      type: 'assistant',
      timestamp: '2026-08-10T02:03:00.000Z',
      isSidechain: true,
      message: { role: 'assistant', content: [{ type: 'text', text: 'subagent' }] },
    }),
    // A Skill body injected as a user turn — nobody typed this.
    line({
      type: 'user',
      timestamp: '2026-08-10T02:04:00.000Z',
      isMeta: true,
      sourceToolUseID: 'toolu_1',
      message: { role: 'user', content: 'Base directory for this skill: /skills/foo を修正' },
    }),
  ];

  const s = parseTranscript(transcript, { sessionId: 'sess-1', file: '/tmp/sess-1.jsonl' });

  it('keeps only human prompts', () => {
    expect(s.prompts.map((p) => p.text)).toEqual([
      'CSVインポート機能を実装して',
      'READMEのtypoを直して',
    ]);
  });

  it('drops tool-injected user turns even when they look like requests', () => {
    const injected = parseTranscript([
      humanPrompt('本題をやって', '2026-08-10T01:00:00.000Z'),
      line({
        type: 'user',
        timestamp: '2026-08-10T01:10:00.000Z',
        isMeta: true,
        message: { role: 'user', content: 'skill body: バグを修正して' },
      }),
      line({
        type: 'user',
        timestamp: '2026-08-10T01:20:00.000Z',
        sourceToolUseID: 'toolu_2',
        message: { role: 'user', content: 'hook output: lintを直して' },
      }),
    ]);
    expect(injected.prompts).toHaveLength(1);
  });

  it('keeps the starting directory when the shell cd\'s elsewhere', () => {
    const moved = parseTranscript([
      humanPrompt('本題', '2026-08-10T01:00:00.000Z'),
      line({ type: 'assistant', timestamp: '2026-08-10T01:05:00.000Z', cwd: '/somewhere/else', message: { role: 'assistant', content: [] } }),
    ]);
    expect(moved.cwd).toBe('/work/demo');
  });

  it('reads session metadata off the events', () => {
    expect(s.cwd).toBe('/work/demo');
    expect(s.gitBranch).toBe('main');
    expect(s.firstSeen).toBe('2026-08-10T01:00:00.000Z');
    // lastSeen tracks any activity, including turns no human typed.
    expect(s.lastSeen).toBe('2026-08-10T02:04:00.000Z');
  });

  it('captures the latest todo state', () => {
    expect(s.todos).toHaveLength(3);
    expect(s.todoSource).toBe('transcript');
  });

  it('counts edits, commits, interruptions and subagent turns', () => {
    expect(s.editedFiles).toEqual([{ path: '/work/demo/src/parse.ts', count: 1 }]);
    expect(s.commits).toBe(1);
    expect(s.interruptions).toBe(1);
    expect(s.subagentTurns).toBe(1);
  });

  it('titles the session from its first prompt', () => {
    expect(s.title).toBe('CSVインポート機能を実装して');
  });

  it('survives malformed and truncated lines', () => {
    const messy = parseTranscript(['not json', '{"broken":', '', humanPrompt('やって', 'x')]);
    expect(messy.prompts).toHaveLength(1);
  });

  it('prefers a compaction summary as the title', () => {
    const withSummary = parseTranscript([
      line({ type: 'summary', summary: 'CSV import pipeline' }),
      humanPrompt('CSVインポート機能を実装して', '2026-08-10T01:00:00.000Z'),
    ]);
    expect(withSummary.title).toBe('CSV import pipeline');
  });

  it('drops housekeeping slash commands instead of reading them as intent', () => {
    const withCmd = parseTranscript([
      humanPrompt('本題', '2026-08-10T01:00:00.000Z'),
      line({
        type: 'user',
        timestamp: '2026-08-10T01:10:00.000Z',
        message: { role: 'user', content: '<command-message>save</command-message> <command-name>/save</command-name>' },
      }),
    ]);
    expect(withCmd.prompts.map((p) => p.text)).toEqual(['本題']);
  });

  it('restarts the main line after /clear', () => {
    const cleared = parseTranscript([
      humanPrompt('古い目的を実装して', '2026-08-10T01:00:00.000Z'),
      humanPrompt('typoを直して', '2026-08-10T01:10:00.000Z'),
      line({
        type: 'user',
        timestamp: '2026-08-10T02:00:00.000Z',
        message: { role: 'user', content: '<command-name>/clear</command-name> <command-message>clear</command-message>' },
      }),
      humanPrompt('新しい目的を実装して', '2026-08-10T03:00:00.000Z'),
      humanPrompt('lintを直して', '2026-08-10T03:30:00.000Z'),
    ]);
    expect(cleared.resets).toBe(1);
    expect(cleared.prompts.map((p) => p.text)).toEqual(['新しい目的を実装して', 'lintを直して']);
    // The post-reset prompt is the main line, so it must be re-indexed to 0.
    expect(deriveFocus(cleared).goal).toBe('新しい目的を実装して');
    expect(deriveFocus(cleared).subTasks.map((p) => p.text)).toEqual(['lintを直して']);
  });

  it('drops replayed machinery that carries no flags at all', () => {
    // A resumed or synced session replays earlier events with isMeta/origin
    // stripped, so only the text distinguishes them.
    const synced = parseTranscript([
      humanPrompt('本題をやって', '2026-08-10T01:00:00.000Z'),
      line({
        type: 'user',
        timestamp: '2026-08-10T01:05:00.000Z',
        message: { role: 'user', content: 'Base directory for this skill: /skills/dataviz\n\n# Data Visualization' },
      }),
      line({
        type: 'user',
        timestamp: '2026-08-10T01:06:00.000Z',
        message: { role: 'user', content: '[Image: original 1000x2131, displayed at 939x2000.]' },
      }),
      line({
        type: 'user',
        timestamp: '2026-08-10T01:07:00.000Z',
        message: { role: 'user', content: 'This session is being continued from a previous conversation that ran out of context.' },
      }),
      line({
        type: 'user',
        timestamp: '2026-08-10T01:08:00.000Z',
        isCompactSummary: true,
        message: { role: 'user', content: 'Analysis: the user asked for a parser and I built one.' },
      }),
    ]);
    expect(synced.prompts.map((p) => p.text)).toEqual(['本題をやって']);
  });
});

describe('deriveFocus', () => {
  const base = parseTranscript([
    humanPrompt('CSVインポート機能を実装して', '2026-08-10T01:00:00.000Z'),
    assistantTools(
      [
        {
          type: 'tool_use',
          name: 'TodoWrite',
          input: {
            todos: [
              { content: 'パーサ', status: 'completed', activeForm: 'パーサ中' },
              { content: '検証', status: 'in_progress', activeForm: '検証中' },
              { content: 'CLI', status: 'pending', activeForm: 'CLI中' },
              { content: 'docs', status: 'pending', activeForm: 'docs中' },
            ],
          },
        },
      ],
      '2026-08-10T01:05:00.000Z',
    ),
    humanPrompt('READMEのtypoを直して', '2026-08-10T02:00:00.000Z'),
  ]);

  const f = deriveFocus(base);

  it('names the main line from the first prompt', () => {
    expect(f.goal).toBe('CSVインポート機能を実装して');
  });

  it('computes todo progress', () => {
    expect(f.progress).toEqual({ done: 1, total: 4, ratio: 0.25 });
  });

  it('separates sub tasks from the main line', () => {
    expect(f.subTasks.map((p) => p.text)).toEqual(['READMEのtypoを直して']);
  });

  it('flags a session whose latest prompt is detail work', () => {
    expect(f.offTrack).toBe(true);
  });

  it('points back at the in-flight todo', () => {
    expect(f.resume).toEqual({ source: 'todo', text: '検証中' });
  });

  it('falls back to the next pending todo when nothing is in flight', () => {
    const s = parseTranscript([
      humanPrompt('機能を作って', '2026-08-10T01:00:00.000Z'),
      assistantTools(
        [
          {
            type: 'tool_use',
            name: 'TodoWrite',
            input: {
              todos: [
                { content: 'A', status: 'completed' },
                { content: 'B', status: 'pending' },
              ],
            },
          },
        ],
        '2026-08-10T01:01:00.000Z',
      ),
      humanPrompt('lintのエラーを直して', '2026-08-10T01:30:00.000Z'),
    ]);
    expect(deriveFocus(s).resume).toEqual({ source: 'todo', text: 'B' });
  });

  it('falls back to the last main-line prompt with no todos at all', () => {
    const s = parseTranscript([
      humanPrompt('機能を作って', '2026-08-10T01:00:00.000Z'),
      humanPrompt('次にCLIを実装して', '2026-08-10T01:20:00.000Z'),
      humanPrompt('タイポを直して', '2026-08-10T01:40:00.000Z'),
    ]);
    const focus = deriveFocus(s);
    expect(focus.progress).toBeNull();
    expect(focus.resume).toEqual({ source: 'prompt', text: '次にCLIを実装して' });
  });

  it('is not off track when the latest prompt advances the main line', () => {
    const s = parseTranscript([
      humanPrompt('機能を作って', '2026-08-10T01:00:00.000Z'),
      humanPrompt('typoを直して', '2026-08-10T01:20:00.000Z'),
      humanPrompt('次にCLIを実装して', '2026-08-10T01:40:00.000Z'),
    ]);
    expect(deriveFocus(s).offTrack).toBe(false);
  });

  it('drops the resume callout when it would just repeat the goal', () => {
    const s = parseTranscript([
      humanPrompt('機能を作って', '2026-08-10T01:00:00.000Z'),
      humanPrompt('タイポを直して', '2026-08-10T01:40:00.000Z'),
    ]);
    const focus = deriveFocus(s);
    expect(focus.offTrack).toBe(true);
    expect(focus.resume).toBeNull();
  });

  it('handles a session with no prompts', () => {
    const focus = deriveFocus(parseTranscript([]));
    expect(focus.goal).toBeNull();
    expect(focus.offTrack).toBe(false);
    expect(focus.subTasks).toEqual([]);
  });
});

describe('helpers', () => {
  it('flattens and truncates prompts to one line', () => {
    expect(oneLine('  a\n\nb   c  ')).toBe('a b c');
    expect(oneLine('abcdef', 4)).toBe('abc…');
  });

  it('renders relative time in Japanese', () => {
    const now = Date.parse('2026-08-10T12:00:00.000Z');
    expect(relativeTime('2026-08-10T11:59:30.000Z', now)).toBe('たった今');
    expect(relativeTime('2026-08-10T11:30:00.000Z', now)).toBe('30分前');
    expect(relativeTime('2026-08-10T09:00:00.000Z', now)).toBe('3時間前');
    expect(relativeTime('2026-08-07T12:00:00.000Z', now)).toBe('3日前');
    expect(relativeTime(null, now)).toBe('不明');
  });

  it('groups sessions by working directory, running first', () => {
    const mk = (cwd, running, lastSeen) => ({
      cwd,
      project: cwd.split('/').pop(),
      running,
      lastSeen,
    });
    const groups = groupByProject([
      mk('/work/a', false, '2026-08-10T01:00:00.000Z'),
      mk('/work/b', true, '2026-08-09T01:00:00.000Z'),
      mk('/work/a', false, '2026-08-08T01:00:00.000Z'),
    ]);
    expect(groups.map((g) => g.cwd)).toEqual(['/work/b', '/work/a']);
    expect(groups[1].sessions).toHaveLength(2);
  });
});

describe('renderers', () => {
  const session = parseTranscript([
    humanPrompt('CSVインポート機能を実装して', '2026-08-10T01:00:00.000Z'),
    assistantTools(
      [
        {
          type: 'tool_use',
          name: 'TodoWrite',
          input: {
            todos: [
              { content: 'パーサ', status: 'completed' },
              { content: '検証', status: 'in_progress', activeForm: '検証中' },
            ],
          },
        },
      ],
      '2026-08-10T01:05:00.000Z',
    ),
    humanPrompt('<script>alert(1)</script>を直して', '2026-08-10T02:00:00.000Z'),
  ]);
  session.project = 'demo';
  session.running = true;
  session.focus = deriveFocus(session);

  const data = {
    claudeDir: '/home/u/.claude',
    generatedAt: '2026-08-10T03:00:00.000Z',
    sessions: [session],
    projects: groupByProject([session]),
  };

  it('renders the terminal view with goal, progress and sub tasks', () => {
    const out = renderTerminal(data);
    expect(out).toContain('CSVインポート機能を実装して');
    expect(out).toContain('50%');
    expect(out).toContain('サブ / 手直し');
    expect(out).toContain('本筋に戻る');
  });

  it('renders HTML with a table view and escapes user text', () => {
    const html = renderHtml(data);
    expect(html).toContain('<title>');
    expect(html).toContain('全セッションを表で見る');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  it('renders both views for an empty dataset', () => {
    const empty = { generatedAt: '2026-08-10T03:00:00.000Z', sessions: [], projects: [] };
    expect(renderTerminal(empty)).toContain('対象セッションなし');
    expect(renderHtml(empty)).toContain('対象セッションがありません');
  });
});
