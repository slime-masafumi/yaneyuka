// 画面の写真を撮る(確認・報告用)。
//   node scripts/lib/shoot.mjs 保存先.png URL 幅 高さ [--print] [--full] [--wait=セレクタ] [--click=セレクタ] [--y=スクロール位置]
import { launch } from './cdp.mjs';

const [file, url, w, h, ...opts] = process.argv.slice(2);
const opt = (k) => (opts.find((o) => o.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const b = await launch();
try {
  const page = await b.page();
  await page.goto(url, { width: Number(w), height: Number(h), settle: 2500 });
  if (opt('wait')) for (let i = 0; i < 60 && !(await page.eval(`!!document.querySelector(${JSON.stringify(opt('wait'))})`)); i++) await page.sleep(250);
  if (opt('click')) {
    await page.eval(`(() => { const a = document.querySelector(${JSON.stringify(opt('click'))}); a.scrollIntoView({ block: 'center' }); a.click(); })()`);
    await page.sleep(4000);
  }
  if (opts.includes('--print')) await page.send('Emulation.setEmulatedMedia', { media: 'print' });
  if (opt('y')) await page.eval(`(() => { const sc = [document.getElementById('yy-main-scroll'), document.scrollingElement].find((e) => e && e.scrollHeight > e.clientHeight + 10); sc.scrollTop = ${Number(opt('y'))}; })()`);
  await page.sleep(800);
  await page.screenshot(file, { fullPage: opts.includes('--full') });
  console.log(file, await page.eval('location.pathname + location.search + location.hash'));
} finally {
  await b.close();
}
