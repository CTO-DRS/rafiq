import assert from 'node:assert';
import { readFileSync } from 'node:fs';
let n=0; const t=(name,fn)=>{fn();n++;console.log('ok',name);};
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
t('أصول مرقّمة v16 تكسر كاش HTTP والقديم',()=>{
  for(const f of ['style.css','ui.css','safety.js','app.js','ui.js','manifest.json'])
    assert.ok(html.includes(f+'?v=16'),f);
  assert.ok(!/href="(style|ui)\.css"/.test(html));
});
t('مقاسات حرجة مضمّنة بعد ملفي CSS',()=>{
  const crit=html.indexOf('id="critical-scale"');
  assert.ok(crit>html.indexOf('ui.css?v=16'));
  for(const r of ['width:36px!important','#orb{width:min(56vw,220px,30vh)!important','max-width:560px'])
    assert.ok(html.slice(crit).includes(r),r);
});
t('تسجيل بلا كاش HTTP وفحص تحديث عند الظهور',()=>{
  assert.ok(html.includes("register('sw.js',{updateViaCache:'none'})"));
  assert.ok(html.includes('reg.update()')&&html.includes('visibilitychange'));
});
t('إعادة تحميل واحدة عند تبدل المتحكم فقط',()=>{
  assert.ok(html.includes('hadController')&&html.includes('rafiq-sw-reloaded')&&html.includes('location.reload()'));
});
t('لا تسجيل مكرر في app.js',()=>assert.ok(!app.includes("register('sw.js')")));
t('SW v16 يجلب بلا كاش ويحذف القديم ويدّعي العملاء',()=>{
  assert.ok(sw.includes("rafiq-v16")&&sw.includes("cache:'reload'")&&sw.includes("cache:'no-cache'"));
  assert.ok(sw.includes('caches.delete')&&sw.includes('clients.claim()')&&sw.includes('skipWaiting()'));
});
t('viewport بعرض الجهاز ومقياس واحد',()=>
  assert.ok(html.includes('width=device-width,initial-scale=1,viewport-fit=cover')));
console.log(n+'/'+n);
