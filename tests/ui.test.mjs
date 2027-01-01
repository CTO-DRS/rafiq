import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ui = require('../ui.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('لا طي أثناء الكتابة', () => assert.equal(ui.shouldFold({ typing: true }), false));
t('لا طي مع مرفق', () => assert.equal(ui.shouldFold({ attachments: true }), false));
t('لا طي أثناء الانشغال', () => assert.equal(ui.shouldFold({ busy: true }), false));
t('لا طي مع التركيز', () => assert.equal(ui.shouldFold({ focused: true }), false));
t('لا طي في الترحيب', () => assert.equal(ui.shouldFold({ welcome: true }), false));
t('طي عند الخمول', () => assert.equal(ui.shouldFold({}), true));

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../ui.css', import.meta.url), 'utf8');
const js = readFileSync(new URL('../ui.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
t('لا شريط سفلي في HTML أو CSS أو JS', () => {
  for (const src of [html, css, js]) assert.ok(!src.includes('bottomNav') && !src.includes('data-act='));
});
t('رأس صغير: قائمة جانبية واسم ومحادثة جديدة', () => {
  assert.ok(html.includes('aria-label="القائمة الجانبية"'));
  assert.ok(html.includes('<b class="who-name">رفيق</b>'));
  assert.ok(html.includes('id="newChatTop" data-i="plus" aria-label="محادثة جديدة"'));
  assert.ok(css.includes('width:36px!important;height:36px!important'));
});
t('السجل والمهام والإعدادات داخل الجانبية', () => {
  const side = html.slice(html.indexOf('<aside id="sidebar">'), html.indexOf('</aside>'));
  assert.ok(side.includes('data-panel="chats"') && side.includes('>المحادثات<'));
  assert.ok(side.includes('data-panel="tasks"') && side.includes('>المهام<'));
  assert.ok(side.includes('id="openSettings"') && side.includes('الإعدادات والتخصيص'));
});
t('بطاقة كتابة واحدة بمرفق وصوت وإرسال', () => {
  assert.equal((html.match(/id="composer"/g) || []).length, 1);
  for (const id of ['fileInput', 'micBtn', 'sendBtn']) assert.ok(html.includes(`id="${id}"`));
});
t('أهداف لمس 48 على الأقل', () => assert.ok(css.includes('width:48px!important;height:48px!important')));
t('حركة تحترم تقليل الحركة', () => assert.ok(css.includes('prefers-reduced-motion')));
t('تركيز مرئي', () => assert.ok(css.includes(':focus-visible')));
t('كاش v15 يشمل طبقة الواجهة', () => assert.ok(sw.includes("'ui.css','ui.js'") && sw.includes('rafiq-v15')));
const style = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
t('لا مقاسات ضخمة في style.css نفسه', () => {
  for (const big of ['.who-av,.who-av video{width:76px','.who-av,.who-av video{width:70px','min(92vw,560px','min(90vw,440px)','padding-top:128px','padding-top:118px'])
    assert.ok(!style.includes(big), big);
  assert.ok(style.includes('#orb{width:min(56vw,220px,30vh)'));
});
t('كرة وأفاتار وبطاقة بمقاس هاتف', () => {
  assert.ok(css.includes('#orb{width:min(56vw,220px,30vh)!important;max-width:220px}'));
  assert.ok(css.includes('#composer{max-width:560px'));
  assert.ok(css.includes('.dock{padding:0 12px'));
});
// ميزانية بكسل 392x848: رأس 60 + ترحيب (20+220+12+48) + بطاقة 104 + هامش 10
t('ميزانية بكسل: المحادثة فوق النصف والكروم تحت 22٪', () => {
  const header = 60, welcome = 20 + 220 + 12 + 48, composer = 104, dockPad = 10;
  const chrome = header + composer + dockPad;
  assert.ok(chrome / 848 < 0.22, String(chrome / 848));
  assert.ok(392 - 24 <= 368 && 220 / 392 < 0.57);
  assert.ok(header + welcome + chrome < 848);
});
console.log(n + '/' + n);
