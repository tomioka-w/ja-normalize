#!/usr/bin/env node
/**
 * Claude Code セッション ダッシュボード
 *
 * 各セッションの「本筋」(最初の指示) と、そこから外れた手直し・方針変更を
 * 一覧化します。依存パッケージなし。
 *
 *   node tools/session-dashboard/index.mjs
 *   node tools/session-dashboard/index.mjs --html
 *   node tools/session-dashboard/index.mjs --json | jq .
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect } from './collect.mjs';
import { renderTerminal } from './render-term.mjs';
import { renderHtml } from './render-html.mjs';

const HELP = `Claude Code セッション ダッシュボード

使い方:
  node tools/session-dashboard/index.mjs [options]

Options:
  --days <n>        直近 n 日に更新されたセッションのみ (既定: 7)
  --all             期間で絞らず全セッション
  --project <str>   作業ディレクトリ / プロジェクト名の部分一致で絞り込み
  --limit <n>       表示するセッション数の上限
  --verbose, -v     todo とサブタスクを省略せず表示
  --json            集計結果を JSON で出力
  --html [path]     自己完結 HTML を書き出す (既定: <tmp>/claude-session-dashboard.html)
  --open            --html と併用でブラウザを開く
  --claude-dir <p>  Claude Code のホーム (既定: ~/.claude)
  --help, -h        このヘルプ
`;

function parseArgs(argv) {
  const opts = {
    days: 7,
    verbose: false,
    json: false,
    html: null,
    open: false,
    project: null,
    limit: null,
    claudeDir: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) return null;
      i += 1;
      return v;
    };

    switch (arg) {
      case '--help':
      case '-h':
        opts.help = true;
        break;
      case '--all':
        opts.days = null;
        break;
      case '--days': {
        const v = next();
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) {
          throw new Error(`--days に正の数を指定してください (受け取った値: ${v ?? '無し'})`);
        }
        opts.days = n;
        break;
      }
      case '--project':
        opts.project = next();
        break;
      case '--limit': {
        const v = next();
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0) {
          throw new Error(`--limit に正の数を指定してください (受け取った値: ${v ?? '無し'})`);
        }
        opts.limit = n;
        break;
      }
      case '--verbose':
      case '-v':
        opts.verbose = true;
        break;
      case '--json':
        opts.json = true;
        break;
      case '--html':
        opts.html = next() ?? join(tmpdir(), 'claude-session-dashboard.html');
        break;
      case '--open':
        opts.open = true;
        break;
      case '--claude-dir':
        opts.claudeDir = next();
        break;
      default:
        throw new Error(`不明なオプション: ${arg}\n\n${HELP}`);
    }
  }

  return opts;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exit(2);
  }

  if (opts.help) {
    process.stdout.write(HELP);
    return;
  }

  const data = collect({
    claudeDir: opts.claudeDir ?? undefined,
    days: opts.days,
    project: opts.project,
    limit: opts.limit,
  });

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  if (opts.html) {
    const out = resolve(opts.html);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, renderHtml(data), 'utf8');
    process.stdout.write(`HTML を書き出しました: ${out}\n`);
    if (opts.open) {
      const cmd =
        process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
      import('node:child_process')
        .then(({ spawn }) => spawn(cmd, [out], { detached: true, stdio: 'ignore' }).unref())
        .catch(() => process.stderr.write('ブラウザの起動に失敗しました。手動で開いてください。\n'));
    }
    return;
  }

  process.stdout.write(`${renderTerminal(data, { verbose: opts.verbose })}\n`);
}

main();
