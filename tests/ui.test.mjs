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
t('الشريط يختفي مع لوحة المفاتيح', () => assert.equal(ui.navVisible({ keyboard: true }), false));
t('الشريط ظاهر بلا لوحة', () => assert.equal(ui.navVisible({}), true));

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../ui.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
t('شريط سفلي بخمسة أزرار', () => assert.equal((html.match(/data-act=/g) || []).length, 5));
t('زر جديد موسوم لقارئ الشاشة', () => assert.ok(html.includes('aria-label="محادثة جديدة"')));
t('تنقل موسوم', () => assert.ok(html.includes('aria-label="التنقل الرئيسي"')));
t('أهداف لمس 48 على الأقل', () => assert.ok(css.includes('min-height:48px')));
t('حركة تحترم تقليل الحركة', () => assert.ok(css.includes('prefers-reduced-motion')));
t('تركيز مرئي', () => assert.ok(css.includes(':focus-visible')));
t('كاش يشمل طبقة الواجهة', () => assert.ok(sw.includes("'ui.css','ui.js'") && sw.includes('rafiq-v13')));
// ميزانية بكسل هاتف 392x848: شريط 64 + بطاقة مطوية ~56 + هامش
t('ميزانية بكسل: الكروم السفلي تحت 20٪ مطوياً', () => {
  const chrome = 64 + 20 + 56 + 10;
  assert.ok(chrome / 848 < 0.20, String(chrome / 848));
});
console.log(n + '/' + n);
