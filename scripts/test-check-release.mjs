// 公開前後の比較(scripts/check-release.mjs)が、異常を見逃さずに終了コードへ出すことを確かめる。
//   npm run test:check-release
// 通信はしない。作った記録(before / planned / after)を一時フォルダに置いて、--report の終了コードを見る。
// 2026-12-19: 比較が NG を出しても終了 0 のままで、本文の変更・項目の欠落・記録の不足を見逃していた。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const PROD = 'https://yaneyuka.com';
const LEGAL = Array.from({ length: 29 }, (_, i) => ['法的文書・サポート', `/legal-${i + 1}/`, `200 本文 hash${i + 1}`]);
const CONFIG = ['a', 'b', 'c'].map((n) => ['アプリ配信設定', `${n}.json`, `200 {"latest_version":"1.0.0","force_update_below":""}`]);
const NEW = Array.from({ length: 8 }, (_, i) => ['営業資料の案内先', `/new-${i + 1}/`, '200']);
const OTHER = Array.from({ length: 23 }, (_, i) => ['主なページ', `/page-${i + 1}/`, '200']);
const LOCAL_ONLY = [['計測', '選ぶ前: 広告案内の閲覧を送ろうとする'], ['計測', '同意のあと: Firebase Analytics の設定・登録']];
const item = ([group, label, value], ok = true, extra = {}) => ({ group, label, value, ok, detail: '', ...extra });
/** 正常な 3 つの記録(65 項目)。公開前は、新しいページがまだ無い */
function normal() {
  const kept = [...LEGAL, ...CONFIG].map((x) => item(x));
  const t = Date.parse('2026-12-20T01:00:00Z');
  return {
    before: { name: 'before', base: PROD, at: '公開前', ts: t + 60_000, head: 'aaa1111', items: [...kept, ...NEW.map(([g, l]) => item([g, l, '404'], false)), ...OTHER.map((x) => item(x)), ...LOCAL_ONLY.map(([g, l]) => item([g, l, '送らない'], false))] },
    planned: { name: 'planned', base: 'http://localhost:3100', at: '公開予定', ts: t, head: 'aaa1111', items: [...kept, ...NEW.map((x) => item(x)), ...OTHER.map((x) => item(x)), ...LOCAL_ONLY.map(([g, l]) => item([g, l, '対象外'], true, { skip: true }))] },
    after: { name: 'after', base: PROD, at: '公開後', ts: t + 3600_000, head: 'aaa1111', items: [...kept, ...NEW.map((x) => item(x)), ...OTHER.map((x) => item(x)), ...LOCAL_ONLY.map(([g, l]) => item([g, l, '送る']))] },
  };
}
const clone = (o) => JSON.parse(JSON.stringify(o));
function run(sets, args = ['--report', '--require-after']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yy-rel-'));
  for (const [n, d] of Object.entries(sets)) if (d) fs.writeFileSync(path.join(dir, `${n}.json`), typeof d === 'string' ? d : JSON.stringify(d));
  const r = spawnSync(process.execPath, ['--import', './scripts/lib/register-ts.mjs', 'scripts/check-release.mjs', ...args, '--dir', dir], { encoding: 'utf8' });
  const md = fs.existsSync(path.join(dir, 'comparison.md')) ? fs.readFileSync(path.join(dir, 'comparison.md'), 'utf8') : '';
  const left = fs.readdirSync(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  return { code: r.status, out: r.stdout + r.stderr, md, left };
}
let bad = 0;
const check = (label, r, code, word) => {
  const ok = r.code === code && (!word || r.out.includes(word));
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} ${label} → 終了 ${r.code}${ok ? '' : `(期待 ${code}${word ? `・「${word}」` : ''})\n${r.out.split('\n').filter((l) => /問題|合格|ありません/.test(l)).join('\n')}`}`);
};
const change = (fn) => { const s = clone(normal()); fn(s); return s; };

check('正常な 65 項目(公開後)', run(normal()), 0, '合格');
check('項目数は 65', { code: normal().after.items.length === 65 ? 0 : 1, out: '' }, 0);
check('法的文書の本文だけ変わった', run(change((s) => { s.after.items[3].value = '200 本文 CHANGED'; })), 1, '公開前と中身が違う');
check('app-config の内容だけ変わった', run(change((s) => { s.after.items[29].value = '200 {"latest_version":"1.0.0","force_update_below":"9.9.9"}'; })), 1, '公開前と中身が違う');
check('公開後の結果が 1 件欠落', run(change((s) => { s.after.items.splice(40, 1); })), 1, '記録に無い項目');
check('公開後の法的文書が 1 件欠落', run(change((s) => { s.after.items.splice(5, 1); })), 1, '記録に無い項目');
check('項目の重複(1 件欠けて 1 件重複・総数は 65 のまま)', run(change((s) => { s.after.items[41] = clone(s.after.items[40]); })), 1, '重複');
check('項目の入れ替わり(総数は 65 のまま)', run(change((s) => { s.after.items[50].label = '/unexpected/'; })), 1, 'だけにある項目');
check('公開前の記録だけ 1 件欠落(法的文書)', run(change((s) => { s.before.items.splice(2, 1); })), 1, '記録に無い項目');
check('before.json なし', run(change((s) => { s.before = null; })), 1, 'before.json)がありません');
check('planned.json なし', run(change((s) => { s.planned = null; })), 1, 'planned.json)がありません');
check('after.json なしで公開後の合否を要求', run(change((s) => { s.after = null; })), 1, 'after.json)がありません');
check('after.json が壊れている', run(change((s) => { s.after = '{"name":"after","items":['; })), 1, '読めません');
check('公開後のページが 404', run(change((s) => { Object.assign(s.after.items[33], { value: '404', ok: false }); })), 1, 'NG');
check('古い after.json が残っている(公開前の記録より古い)', run(change((s) => { s.after.ts = s.before.ts - 86400_000; })), 1, '新しくありません');
check('古い after.json が残っている(別のコミットを調べた記録)', run(change((s) => { s.after.head = 'bbb2222'; })), 1, 'コミット');
check('公開後の検査対象が localhost', run(change((s) => { s.after.base = 'http://localhost:3100'; })), 1, '本番を調べていません');
check('公開前の検査対象が本番でない', run(change((s) => { s.before.base = 'http://localhost:3100'; })), 1, '本番を調べていません');
check('公開後なのに「対象外」のままの項目がある', run(change((s) => { s.after.items[63].skip = true; })), 1, '確かめていない');
// 公開前の確認(after なし)
check('公開前の確認: before と planned が正常(新しいページが本番に無いのは想定どおり)', run(change((s) => { s.after = null; }), ['--report']), 0, '公開前の確認は問題なし');
check('公開前の確認: いまの本番と公開予定で法的文書の本文が違う', run(change((s) => { s.after = null; s.planned.items[7].value = '200 本文 CHANGED'; }), ['--report']), 1, '中身が違う');
check('公開前の確認: いまの本番で法的文書が開けない', run(change((s) => { s.after = null; Object.assign(s.before.items[1], { value: '500', ok: false }); s.planned.items[1].value = '500'; }), ['--report']), 1, 'いまの本番で開けない');
check('公開前の確認: 公開予定の版に不合格がある', run(change((s) => { s.after = null; Object.assign(s.planned.items[45], { value: '500', ok: false }); }), ['--report']), 1, '公開予定の版で不合格');
// 対象外は成功に数えない
{
  const r = run(change((s) => { s.after = null; }), ['--report']);
  const ok = /対象外 2/.test(r.out) && (r.md.match(/対象外\(手元では確かめられない/g) || []).length === 2;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NG '} 手元で確かめられない 2 項目は「対象外」と出て、OK に数えない`);
}
// 取り違えの防止(通信の前に止まる)
check('--name after に localhost を指定', run(normal(), ['--name', 'after', '--base', 'http://localhost:3100']), 1, '本番');
check('--name planned に本番を指定', run(normal(), ['--name', 'planned', '--base', PROD]), 1, '本番を指定しないで');
{
  // 公開前の記録が無いまま --name after を始めない。前回の after.json も、成功の記録として残さない
  const r = run(change((s) => { s.before = null; }), ['--name', 'after', '--base', PROD]);
  check('公開前の記録が無いまま --name after', r, 1, 'before.json がありません');
}

console.log(bad ? `\n${bad} 件 NG` : '\nすべて ok');
process.exit(bad ? 1 : 0);
