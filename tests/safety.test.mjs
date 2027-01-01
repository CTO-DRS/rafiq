/* فحوص أمان رفيق: XSS عدائي، حاسبة، تصنيف موافقة. تعمل بـ node tests/safety.test.mjs */
import { createRequire } from 'node:module';
import assert from 'node:assert';
const S = createRequire(import.meta.url)('../safety.js');

let n = 0;
const ok = (cond, name) => { assert.ok(cond, name); n++; };
const eq = (a, b, name) => { assert.strictEqual(a, b, name); n++; };
const throws = (fn, name) => { assert.throws(fn, undefined, name); n++; };

/* XSS: لا HTML ولا معالج حدث ولا مخطط خطر يخرج من Markdown */
const attacks = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '"><svg onload=alert(1)>',
  "[اضغط](javascript:alert(1))",
  "[اضغط](JaVaScRiPt:alert(1))",
  "[اضغط](data:text/html,<script>alert(1)</script>)",
  '[اضغط](https://example.com" onclick="alert(1))',
  "https://example.com\"onclick=\"alert(1)",
  '# <iframe src="https://evil.example"></iframe>',
  '- <a href="javascript:alert(1)">x</a>',
  '| <script>alert(1)</script> | ب |\n|---|---|\n| <img onerror=alert(1)> | د |',
  '> <math><mtext><script>alert(1)</script>',
  '```html\n<script>alert(1)</script>\n```',
  '`</code><script>alert(1)</script>`',
  '**<b onclick=alert(1)>عريض</b>**',
  '![صورة](https://evil.example/x.png" onerror="alert(1))'
];
for (const a of attacks) {
  const out = S.md(a, () => '');
  ok(!/<script|<iframe|<svg|<math|<img/i.test(out), 'وسم خطر تسرب: ' + a);
  ok(!/href="javascript:|href="data:/i.test(out), 'مخطط خطر تسرب: ' + a);
  ok(!/\son\w+="[^"]*alert/i.test(out.replace(/&quot;/g, '')), 'معالج حدث تسرب: ' + a);
}
/* روابط سليمة تبقى روابط، بلا opener */
{
  const out = S.md('[موقع](https://example.com/a?b=1&c=2) و https://example.com/x.');
  ok(out.includes('href="https://example.com/a?b=1&amp;c=2"'), 'رابط Markdown سليم');
  ok(out.includes('rel="noopener noreferrer"'), 'rel آمن');
  ok(out.includes('>https://example.com/x</a>.'), 'نقطة أخيرة خارج الرابط العاري');
}
/* كود سطري لا يُنسق داخله */
{
  const out = S.md('`**ليس عريضاً** [x](https://example.com)`');
  ok(out.includes('<code>**ليس عريضاً**'), 'كود سطري حرفي');
  ok(!out.includes('<strong>'), 'لا عريض داخل الكود');
}
/* روابط وصور آمنة */
eq(S.safeHttpUrl('javascript:alert(1)'), '', 'javascript مرفوض');
eq(S.safeHttpUrl('data:text/html,x'), '', 'data مرفوض');
eq(S.safeHttpUrl('//evil.example'), '', 'بلا مخطط مرفوض');
eq(S.safeHttpUrl('https://example.com'), 'https://example.com/', 'https مقبول');
eq(S.safeImageSrc('x" onerror="alert(1)'), '', 'صورة محقونة مرفوضة');
eq(S.safeImageSrc('data:image/svg+xml;base64,PHN2Zz4='), '', 'svg مرفوض');
ok(S.safeImageSrc('data:image/png;base64,iVBORw0KGgo='), 'png مقبول');

/* موافقة: المدمر والخارجي والحفظ فقط */
for (const [name, args, want] of [
  ['remember', { fact: 'x' }, true], ['forget', { id: '1' }, true],
  ['open_link', { url: 'https://example.com' }, true],
  ['complete_task', { id: '1', delete: true }, true],
  ['complete_task', { id: '1' }, false], ['add_task', { title: 'x' }, false],
  ['calculate', { expression: '1+1' }, false], ['web_search', { query: 'x' }, false],
  ['get_datetime', {}, false], ['list_tasks', {}, false]
]) eq(S.needsApproval(name, args), want, 'موافقة ' + name);
eq(S.approvalInfo('forget', { id: '9' }, { memoryFact: 'سر' }).detail, 'سر', 'بطاقة الحذف تعرض النص لا الرقم');
eq(S.approvalInfo('open_link', { url: 'https://example.com' }).detail, 'https://example.com', 'بطاقة الرابط حرفية');
ok(S.approvalInfo('complete_task', { id: '1', delete: true }, {}).danger, 'حذف مهمة خطر');

/* حاسبة: صحيحة، وعاجزة عن تنفيذ كود */
eq(S.calculate('(15*4)/3'), 20, 'أقواس');
eq(S.calculate('2^10'), 1024, 'أس');
eq(S.calculate('2**3**2'), 512, 'أس متسلسل');
eq(S.calculate('sqrt(144)'), 12, 'جذر');
eq(S.calculate('Math.sqrt(2)'), Math.round(Math.SQRT2 * 1e12) / 1e12, 'Math.sqrt قديم يعمل');
eq(S.calculate('١٥ × ٤ ÷ ٣'), 20, 'أرقام عربية');
eq(S.calculate('10%3'), 1, 'باقي');
eq(S.calculate('-2^2'), -4, 'سالب وأس');
eq(S.calculate('2(3+4)'), 14, 'ضرب ضمني');
eq(S.calculate('1,000+1'), 1001, 'فاصلة آلاف');
for (const bad of ['process.exit()', 'constructor', 'this', 'alert(1)', '1;2', '1/0', 'sqrt(', '((1)', '1+', '', 'e()', 'pi()', 'unknown(1)', '1'.repeat(201)])
  throws(() => S.calculate(bad), 'حاسبة ترفض: ' + bad);

console.log(`safety: ${n}/${n}`);
