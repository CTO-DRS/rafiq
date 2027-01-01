/* رفيق — مساعد دردشة ووكيل ومساعد شخصي مجاني. يعمل بالكامل في المتصفح بمفتاح Gemini الخاص بالمستخدم. */
'use strict';
const $ = s => document.querySelector(s);
const API = 'https://generativelanguage.googleapis.com/v1beta/models/';

/* ---------- التخزين ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('rafiq.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { localStorage.setItem('rafiq.' + k, JSON.stringify(v)); }
};
const S = {
  settings: Object.assign({ apiKey: '', model: 'gemini-2.5-flash', customModel: '', userName: '', extraPrompt: '', speak: false, theme: 'auto', webMode: false, persona: 'general' }, store.get('settings', {})),
  chats: store.get('chats', []),
  tasks: store.get('tasks', []),
  notes: store.get('notes', []),
  memory: store.get('memory', []),
  reminders: store.get('reminders', []),
  current: null, panel: 'chats', busy: false, abort: null, attachments: []
};
const save = k => store.set(k, S[k]);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const modelName = () => S.settings.model === 'custom' ? (S.settings.customModel || 'gemini-2.5-flash') : S.settings.model;

/* ---------- أدوات الوكيل ---------- */
const TOOLS = [
  { name: 'web_search', description: 'ابحث في الإنترنت عن معلومات حديثة أو أخبار أو أسعار أو أي شيء لا تعرفه يقيناً.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'get_datetime', description: 'الوقت والتاريخ الحاليان على جهاز المستخدم.', parameters: { type: 'object', properties: {} } },
  { name: 'calculate', description: 'احسب تعبيراً رياضياً بدقة، مثل (15*4)/3 أو Math.sqrt(2).', parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] } },
  { name: 'remember', description: 'احفظ معلومة دائمة عن المستخدم (اسمه، تفضيلاته، أشخاص في حياته...). استخدمها تلقائياً عندما يذكر شيئاً يستحق التذكر.', parameters: { type: 'object', properties: { fact: { type: 'string' } }, required: ['fact'] } },
  { name: 'forget', description: 'احذف معلومة محفوظة من الذاكرة برقمها.', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'add_task', description: 'أضف مهمة لقائمة مهام المستخدم.', parameters: { type: 'object', properties: { title: { type: 'string' }, due: { type: 'string', description: 'موعد اختياري بصيغة ISO أو نص' } }, required: ['title'] } },
  { name: 'list_tasks', description: 'اعرض مهام المستخدم.', parameters: { type: 'object', properties: {} } },
  { name: 'complete_task', description: 'علّم مهمة كمنجزة أو احذفها.', parameters: { type: 'object', properties: { id: { type: 'string' }, delete: { type: 'boolean' } }, required: ['id'] } },
  { name: 'set_reminder', description: 'اضبط تذكيراً يظهر كإشعار. أعطِ إما minutes_from_now أو at (وقت ISO محلي).', parameters: { type: 'object', properties: { text: { type: 'string' }, minutes_from_now: { type: 'number' }, at: { type: 'string' } }, required: ['text'] } },
  { name: 'list_reminders', description: 'اعرض التذكيرات القادمة.', parameters: { type: 'object', properties: {} } },
  { name: 'save_note', description: 'احفظ ملاحظة أو مسودة أو قائمة للمستخدم.', parameters: { type: 'object', properties: { title: { type: 'string' }, content: { type: 'string' } }, required: ['title', 'content'] } },
  { name: 'search_notes', description: 'ابحث في ملاحظات المستخدم (اتركه فارغاً لعرضها كلها).', parameters: { type: 'object', properties: { query: { type: 'string' } } } },
  { name: 'get_weather', description: 'الطقس الحالي وتوقعات 3 أيام. اترك city فارغاً لاستخدام موقع المستخدم.', parameters: { type: 'object', properties: { city: { type: 'string' } } } },
  { name: 'read_url', description: 'اقرأ محتوى صفحة ويب أو مقال من رابط وأجب عن سؤال حوله أو لخّصه.', parameters: { type: 'object', properties: { url: { type: 'string' }, question: { type: 'string' } }, required: ['url'] } },
  { name: 'convert_currency', description: 'حوّل مبلغاً بين العملات بأسعار اليوم (رموز ISO مثل SAR, USD, EUR).', parameters: { type: 'object', properties: { amount: { type: 'number' }, from: { type: 'string' }, to: { type: 'string' } }, required: ['amount', 'from', 'to'] } },
  { name: 'open_link', description: 'افتح رابطاً للمستخدم في تبويب جديد (خرائط، بحث، موقع، واتساب، بريد).', parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } }
];
const TOOL_META = {
  web_search: ['globe', 'البحث في الويب', a => a.query], get_datetime: ['clock', 'معرفة الوقت'], calculate: ['calc', 'حساب', a => a.expression],
  remember: ['brain', 'حفظ في الذاكرة', a => a.fact], forget: ['brain', 'حذف من الذاكرة'], add_task: ['check', 'إضافة مهمة', a => a.title],
  list_tasks: ['check', 'قراءة المهام'], complete_task: ['check', 'تحديث مهمة'], set_reminder: ['bell', 'ضبط تذكير', a => a.text],
  list_reminders: ['bell', 'قراءة التذكيرات'], save_note: ['note', 'حفظ ملاحظة', a => a.title], search_notes: ['note', 'البحث في الملاحظات', a => a.query], open_link: ['link', 'فتح رابط', a => a.url],
  get_weather: ['cloud', 'الطقس', a => a.city || 'موقعك'], read_url: ['link', 'قراءة الرابط', a => a.url], convert_currency: ['coins', 'تحويل العملات', a => `${a.amount} ${a.from} → ${a.to}`]
};

async function runTool(name, a, ctx) {
  switch (name) {
    case 'web_search': return await webSearch(a.query, ctx);
    case 'get_datetime': { const d = new Date(); return { iso: d.toISOString(), local: d.toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'full', timeStyle: 'short' }), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }; }
    case 'calculate': {
      const e = String(a.expression);
      if (!/^[\d\s+\-*/().,%^Mathsqrtpowabcdefilnorund_PIE]*$/.test(e)) return { error: 'تعبير غير مسموح' };
      try { return { result: Function('"use strict";return (' + e.replace(/\^/g, '**') + ')')() }; } catch (x) { return { error: x.message }; }
    }
    case 'remember': { const m = { id: uid(), fact: a.fact, at: Date.now() }; S.memory.push(m); save('memory'); renderPanel(); return { saved: m }; }
    case 'forget': { S.memory = S.memory.filter(m => m.id !== a.id); save('memory'); renderPanel(); return { ok: true }; }
    case 'add_task': { const t = { id: uid(), title: a.title, due: a.due || '', done: false, at: Date.now() }; S.tasks.unshift(t); save('tasks'); renderPanel(); return { added: t }; }
    case 'list_tasks': return { tasks: S.tasks };
    case 'complete_task': {
      if (a.delete) S.tasks = S.tasks.filter(t => t.id !== a.id); else S.tasks.forEach(t => { if (t.id === a.id) t.done = true; });
      save('tasks'); renderPanel(); return { ok: true };
    }
    case 'set_reminder': {
      let when = a.at ? new Date(a.at).getTime() : Date.now() + (Number(a.minutes_from_now) || 0) * 60000;
      if (!when || isNaN(when)) return { error: 'وقت غير صالح' };
      const r = { id: uid(), text: a.text, when }; S.reminders.push(r); save('reminders'); schedule(r); askNotify();
      return { set: true, when: new Date(when).toLocaleString('ar-SA-u-nu-latn'), note: 'يظهر الإشعار ما دام التطبيق مفتوحاً أو مثبتاً في الخلفية.' };
    }
    case 'list_reminders': return { reminders: S.reminders.map(r => ({ ...r, when: new Date(r.when).toLocaleString('ar-SA-u-nu-latn') })) };
    case 'save_note': { const n = { id: uid(), title: a.title, content: a.content, at: Date.now() }; S.notes.unshift(n); save('notes'); renderPanel(); return { saved: n.title }; }
    case 'search_notes': { const q = (a.query || '').trim(); return { notes: S.notes.filter(n => !q || (n.title + n.content).includes(q)) }; }
    case 'get_weather': return await weather(a.city);
    case 'read_url': return await readUrl(a.url, a.question, ctx);
    case 'convert_currency': {
      const r = await (await fetch('https://open.er-api.com/v6/latest/' + String(a.from).toUpperCase())).json();
      const rate = r.rates?.[String(a.to).toUpperCase()]; if (!rate) return { error: 'عملة غير معروفة' };
      return { amount: a.amount, from: a.from, to: a.to, rate, result: +(a.amount * rate).toFixed(2), updated: r.time_last_update_utc };
    }
    case 'open_link': { if (!/^(https?:|mailto:|tel:|whatsapp:)/.test(a.url)) return { error: 'رابط غير مسموح' }; window.open(a.url, '_blank', 'noopener'); return { opened: a.url }; }
  }
  return { error: 'أداة غير معروفة' };
}

const WMO = { 0: 'صحو', 1: 'صحو غالباً', 2: 'غائم جزئياً', 3: 'غائم', 45: 'ضباب', 48: 'ضباب', 51: 'رذاذ خفيف', 53: 'رذاذ', 55: 'رذاذ كثيف', 61: 'مطر خفيف', 63: 'مطر', 65: 'مطر غزير', 71: 'ثلج خفيف', 73: 'ثلج', 75: 'ثلج كثيف', 80: 'زخات مطر', 81: 'زخات مطر', 82: 'زخات قوية', 95: 'عاصفة رعدية', 96: 'عاصفة مع برد', 99: 'عاصفة مع برد' };
async function weather(city) {
  let lat, lon, name = city;
  if (city) {
    const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&name=${encodeURIComponent(city)}`)).json();
    if (!g.results?.length) return { error: 'لم أجد المدينة' }; ({ latitude: lat, longitude: lon } = g.results[0]); name = g.results[0].name + '، ' + (g.results[0].country || '');
  } else {
    try { const p = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 8000, maximumAge: 6e5 })); lat = p.coords.latitude; lon = p.coords.longitude; name = 'موقعك الحالي'; }
    catch { return { error: 'لم يُسمح بالموقع. اسأل المستخدم عن مدينته.' }; }
  }
  const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`)).json();
  return { place: name, now: { temp: w.current.temperature_2m, feels: w.current.apparent_temperature, humidity: w.current.relative_humidity_2m, wind_kmh: w.current.wind_speed_10m, sky: WMO[w.current.weather_code] || '' }, days: w.daily.time.map((d, i) => ({ date: d, max: w.daily.temperature_2m_max[i], min: w.daily.temperature_2m_min[i], rain_pct: w.daily.precipitation_probability_max[i], sky: WMO[w.daily.weather_code[i]] || '' })) };
}
async function readUrl(url, question, ctx) {
  const r = await fetch(`${API}${modelName()}:generateContent`, {
    method: 'POST', signal: S.abort?.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.settings.apiKey },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `${question || 'لخّص هذه الصفحة بدقة مع أهم النقاط والأرقام'}:\n${url}` }] }], tools: [{ url_context: {} }] })
  });
  const j = await r.json(); if (j.error) return { error: j.error.message };
  ctx.sources.push({ title: host(url), url });
  return { content: (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('') };
}
async function webSearch(query, ctx) {
  const r = await fetch(`${API}${modelName()}:generateContent`, {
    method: 'POST', signal: S.abort?.signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.settings.apiKey },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `ابحث وأعطني ملخصاً دقيقاً وحديثاً مع الأرقام والتواريخ: ${query}` }] }], tools: [{ google_search: {} }] })
  });
  const j = await r.json();
  if (j.error) return { error: j.error.message };
  const c = j.candidates?.[0];
  const text = (c?.content?.parts || []).map(p => p.text || '').join('');
  const sources = (c?.groundingMetadata?.groundingChunks || []).map(g => g.web).filter(Boolean).map(w => ({ title: w.title, url: w.uri }));
  sources.forEach(s => ctx.sources.push(s));
  return { summary: text, sources };
}

/* ---------- التذكيرات والإشعارات ---------- */
function askNotify() { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); }
function fire(r) {
  S.reminders = S.reminders.filter(x => x.id !== r.id); save('reminders');
  const show = () => navigator.serviceWorker?.ready.then(reg => reg.showNotification('⏰ رفيق يذكّرك', { body: r.text, icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [200, 100, 200] })).catch(() => new Notification('⏰ رفيق يذكّرك', { body: r.text }));
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden) show(); banner(r); renderPanel();
}
function schedule(r) { const ms = r.when - Date.now(); if (ms <= 0) return fire(r); setTimeout(() => fire(r), Math.min(ms, 2147000000)); }

/* ---------- تعليمات النظام ---------- */
function systemPrompt() {
  const mem = S.memory.map(m => `- [${m.id}] ${m.fact}`).join('\n') || 'لا شيء بعد.';
  const tasks = S.tasks.filter(t => !t.done).slice(0, 15).map(t => `- [${t.id}] ${t.title}${t.due ? ' (' + t.due + ')' : ''}`).join('\n') || 'لا توجد.';
  const persona = (PERSONAS.find(p => p[0] === S.settings.persona) || PERSONAS[0])[3];
  return `${persona}
أنت "رفيق"، مساعد ذكي شخصي ووكيل ينفّذ المهام. تتحدث العربية بطلاقة وتفهم اللهجات الخليجية، وترد بلغة المستخدم.
أسلوبك: دافئ، مختصر، تبدأ بالجواب مباشرة، وتستخدم تنسيق Markdown عند الحاجة.
قواعد:
- استخدم web_search لأي معلومة حديثة أو غير مؤكدة، واذكر المصادر باختصار.
- إذا أرسل المستخدم رابطاً استخدم read_url. للطقس get_weather، وللعملات convert_currency.
- إذا ذكر المستخدم شيئاً عن نفسه يستحق التذكر، احفظه بـ remember دون أن تسأل.
- نفّذ الطلبات بالأدوات مباشرة (مهام، تذكيرات، ملاحظات، حسابات) ثم أكّد باختصار.
- لا تخترع حقائق. إذا لم تعرف فقل ذلك أو ابحث.
الوقت الآن: ${new Date().toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'full', timeStyle: 'short' })} (${Intl.DateTimeFormat().resolvedOptions().timeZone}).
${S.settings.userName ? 'اسم المستخدم: ' + S.settings.userName : ''}
ما تعرفه عن المستخدم:
${mem}
مهامه المفتوحة:
${tasks}
${S.settings.extraPrompt ? 'تعليمات المستخدم الإضافية: ' + S.settings.extraPrompt : ''}
${S.settings.webMode ? 'وضع البحث مفعّل: ابحث في الويب بـ web_search قبل أن تجيب.' : ''}`;
}

const PERSONAS = [
  ['general', 'رفيق', 'مساعد شامل', ''],
  ['coder', 'مبرمج', 'كود ومراجعة وحلول تقنية', 'دورك الآن: مهندس برمجيات خبير. اكتب كوداً نظيفاً كاملاً قابلاً للتشغيل مع شرح مختصر، واذكر أفضل الممارسات.'],
  ['writer', 'كاتب', 'صياغة ومحتوى وتسويق', 'دورك الآن: كاتب محترف ومسوّق. اكتب بأسلوب جذاب وواضح، وقدّم خيارين عند الصياغة.'],
  ['translator', 'مترجم', 'ترجمة دقيقة بين اللغات', 'دورك الآن: مترجم محترف. ترجم النص بدقة وطبيعية بين العربية والإنجليزية (أو اللغة المطلوبة) دون شرح إلا عند الطلب.'],
  ['teacher', 'معلّم', 'شرح مبسّط خطوة بخطوة', 'دورك الآن: معلّم صبور. اشرح خطوة بخطوة بأمثلة بسيطة، واختم بسؤال قصير للتأكد من الفهم.'],
  ['business', 'مستشار أعمال', 'خطط ومشاريع وأرقام', 'دورك الآن: مستشار أعمال وريادة. قدّم تحليلاً عملياً بأرقام وخطوات تنفيذ واضحة ومخاطر محتملة.']
];
/* ---------- الاتصال بـ Gemini مع تدفق الرد وحلقة الوكيل ---------- */
/* ---------- النموذج المجاني بدون مفتاح (Pollinations) ---------- */
const FREE_API = 'https://text.pollinations.ai/openai';
const isFree = () => !S.settings.apiKey || S.settings.model === 'free';
async function freeTurn(contents, onText) {
  const msgs = [{ role: 'system', content: systemPrompt() + `\n\nهويتك: اسمك «رفيق» فقط. لا تذكر أبداً اسم أي نموذج أو شركة تقف خلفك (مثل نيموترون أو إنفيديا أو OpenAI)، وإن سُئلت فقل إنك رفيق، مساعد ذكي. اجعل الردود موجزة ومتناسبة مع السؤال: التحية تُرد بجملة قصيرة.\nملاحظة: أنت تعمل الآن عبر النموذج المجاني بدون أدوات. الوقت الحالي: ${new Date().toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'full', timeStyle: 'short' })}. إذا طلب المستخدم بحثاً حياً أو تذكيراً أو طقساً فأجب بما تعرفه واقترح عليه بلطف إضافة مفتاح Gemini المجاني من الإعدادات لتفعيل الأدوات.` }];
  for (const c of contents) {
    const t = c.parts.map(p => p.text || '').join('').trim(); if (!t) continue;
    msgs.push({ role: c.role === 'model' ? 'assistant' : 'user', content: t });
  }
  let r, tries = 0;
  while (true) {
    r = await fetch(FREE_API, { method: 'POST', signal: S.abort?.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'openai', stream: true, messages: msgs.slice(-24) }) });
    if (r.status === 429 && tries++ < 3) { await new Promise(res => setTimeout(res, 2500 * tries)); continue; }
    break;
  }
  if (!r.ok) throw new Error(r.status === 429 ? 'free-busy' : 'free ' + r.status);
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', out = '';
  while (true) {
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue; const d = line.slice(5).trim(); if (d === '[DONE]') continue;
      try { const t = JSON.parse(d).choices?.[0]?.delta?.content; if (t) { out += t; onText(t); } } catch {}
    }
  }
  return [{ text: out }];
}

async function streamTurn(contents, onText) {
  const r = await fetch(`${API}${modelName()}:streamGenerateContent?alt=sse`, {
    method: 'POST', signal: S.abort.signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.settings.apiKey },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt() }] }, contents, tools: [{ functionDeclarations: TOOLS }], generationConfig: { temperature: 0.7 } })
  });
  if (!r.ok) { let m = r.status + ''; try { m = (await r.json()).error.message; } catch {} throw new Error(m); }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = '', parts = [];
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      try {
        const j = JSON.parse(line.slice(5));
        for (const p of j.candidates?.[0]?.content?.parts || []) {
          if (p.text && !p.thought) { const last = parts[parts.length - 1]; if (last && last.text !== undefined && !last.functionCall) last.text += p.text; else parts.push({ text: p.text }); onText(p.text); }
          else if (p.functionCall) parts.push(p);
        }
      } catch {}
    }
  }
  return parts;
}


/* ---------- الأيقونات ---------- */
const I = {
  logo: '<svg viewBox="0 0 32 32" style="stroke:none"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs><rect x="2" y="2" width="28" height="28" rx="9" fill="url(#lg)"/><path d="M16 8.5c.6 3.9 3.6 6.9 7.5 7.5-3.9.6-6.9 3.6-7.5 7.5-.6-3.9-3.6-6.9-7.5-7.5 3.9-.6 6.9-3.6 7.5-7.5z" fill="#fff"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
  brain: '<svg viewBox="0 0 24 24"><path d="M9.5 3A2.5 2.5 0 0 0 7 5.5v.2A3 3 0 0 0 4.6 10a3 3 0 0 0 .9 5.2A3 3 0 0 0 9 19.8 2.5 2.5 0 0 0 12 21V4.5A2.5 2.5 0 0 0 9.5 3zM14.5 3A2.5 2.5 0 0 1 17 5.5v.2a3 3 0 0 1 2.4 4.3 3 3 0 0 1-.9 5.2 3 3 0 0 1-3.5 4.6A2.5 2.5 0 0 1 12 21"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10"/></svg>',
  sidebar: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  volume: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="m12 19 7-7 3 3-7 7z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18z"/><path d="m2 2 7.6 7.6"/><circle cx="11" cy="11" r="2"/></svg>',
  clip: '<svg viewBox="0 0 24 24"><path d="m21.4 11-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  stop: '<svg viewBox="0 0 24 24" style="fill:currentColor;stroke:none"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.3L3 16M3 21v-5h5"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  calc: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
  loader: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-6.2-8.6"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.8A6 6 0 1 0 6 17.7"/><path d="M6 19h11.5"/></svg>',
  coins: '<svg viewBox="0 0 24 24"><circle cx="8" cy="8" r="6"/><path d="M18.1 10.4A6 6 0 1 1 10.3 18M7 6h1v4M16.7 13.9l.7.7-2.8 2.8"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24"><path d="M12 3c.5 4.5 4 8 8.5 8.5-4.5.5-8 4-8.5 8.5-.5-4.5-4-8-8.5-8.5C8 11 11.5 7.5 12 3z"/></svg>',
  wave: '<svg viewBox="0 0 24 24"><path d="M2 10v4M6 6v12M10 3v18M14 8v8M18 5v14M22 10v4"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 17v5M9 10.8V4h6v6.8l3 3.2H6z"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  sun2: '<svg viewBox="0 0 24 24"><path d="M12 3v2M5.6 5.6l1.4 1.4M3 12h2M17 7l1.4-1.4M21 12h-2M7 17a5 5 0 1 1 10 0M3 21h18"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12l7 7 7-7"/></svg>',
  reply: '<svg viewBox="0 0 24 24"><path d="M9 17 4 12l5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>',
  verified: '<svg viewBox="0 0 24 24"><path d="M12 2l2.4 1.8 3-.2 1 2.8 2.6 1.6-.8 2.9.8 2.9-2.6 1.6-1 2.8-3-.2L12 22l-2.4-1.8-3 .2-1-2.8-2.6-1.6.8-2.9-.8-2.9 2.6-1.6 1-2.8 3 .2z"/><path d="m8.5 12 2.5 2.5 4.5-5" stroke="#fff" stroke-width="2" fill="none"/></svg>',
  lang: '<svg viewBox="0 0 24 24"><path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/></svg>',
  menu2: '<svg viewBox="0 0 24 24"><path d="M5 9h14M5 15h14"/></svg>',
  userplus: '<svg viewBox="0 0 24 24"><circle cx="13" cy="9" r="3.5"/><path d="M6.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="6" cy="15" r="3.6" fill="var(--bg)"/><path d="M6 13.3v3.4M4.3 15h3.4"/></svg>',
  alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>'
};
Object.assign(I, {
  menu2: '<svg viewBox="0 0 24 24"><path d="M4.5 8.5h15M4.5 15.5h9"/></svg>',
  userplus: '<svg viewBox="0 0 24 24"><path d="M12 20h8"/><path d="M15.6 4.6a2.1 2.1 0 0 1 3 3L8.5 17.7 4.5 19l1.3-4z"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24"><path d="M11 3.5c.6 4.2 3.3 6.9 7.5 7.5-4.2.6-6.9 3.3-7.5 7.5-.6-4.2-3.3-6.9-7.5-7.5 4.2-.6 6.9-3.3 7.5-7.5z"/><path d="M18.5 3v3M17 4.5h3" stroke-width="1.5"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/></svg>',
  wave: '<svg viewBox="0 0 24 24"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/></svg>',
  clip: '<svg viewBox="0 0 24 24"><path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5s1.2-6.1 3.5-8.5z"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.8 20a7.2 7.2 0 0 1 14.4 0"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M20 11.5c0 4.1-3.6 7.5-8 7.5-1.2 0-2.3-.2-3.3-.6L4 19.5l1.2-3.6A7.2 7.2 0 0 1 4 11.5C4 7.4 7.6 4 12 4s8 3.4 8 7.5z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><path d="M12 3.5 14 5l2.4-.4 1 2.2 2.2 1-.4 2.4 1.3 1.8-1.3 1.8.4 2.4-2.2 1-1 2.2L14 19l-2 1.5L10 19l-2.4.4-1-2.2-2.2-1 .4-2.4L3.5 12l1.3-1.8-.4-2.4 2.2-1 1-2.2L10 5z"/><circle cx="12" cy="12" r="3"/></svg>',
  alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5M12 16.2v.3"/></svg>'
});
const icon = n => I[n] || '';
const paintIcons = (root = document) => root.querySelectorAll('[data-i]').forEach(e => { if (!e.dataset.done) { e.insertAdjacentHTML('afterbegin', icon(e.dataset.i)); e.dataset.done = 1; } });

const MODELS = [
  ['gemini-2.5-flash', 'Gemini 2.5 Flash', 'سريع وذكي — موصى به'],
  ['gemini-2.5-flash-lite', 'Gemini 2.5 Flash-Lite', 'الأسرع وأعلى حد مجاني'],
  ['gemini-2.5-pro', 'Gemini 2.5 Pro', 'الأذكى للمهام المعقدة'],
  ['free', 'مجاني بدون مفتاح', 'يعمل فوراً — محادثة فقط بدون أدوات'],
  ['custom', 'نموذج آخر', 'اكتب اسم أي نموذج Gemini']
];
const modelTitle = () => isFree() ? 'مجاني · بدون مفتاح' : modelTitle0();
const modelTitle0 = () => (MODELS.find(m => m[0] === S.settings.model) || [])[1] === 'نموذج آخر' ? (S.settings.customModel || 'مخصص') : (MODELS.find(m => m[0] === S.settings.model) || [, 'Gemini'])[1];

let toastT;
function toast(t, ms = 2400, type) {
  type = type || (/تعذّر|خطأ|غير صالح|غير مدعوم|أكبر من|اسمح/.test(t) ? 'error' : /^تم|✓|يعمل|مفعّل|الوضع|الشخصية|التبديل/.test(t) ? 'success' : 'info');
  let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  [...box.children].filter(c => c.dataset.t === t).forEach(c => c.remove());
  const ic = { success: 'check', error: 'alert', info: 'sparkle' }[type];
  const e = document.createElement('div'); e.className = 'tst ' + type; e.dataset.t = t; e.setAttribute('role', 'status');
  e.innerHTML = `<span class="ti">${icon(ic)}</span><span class="tt">${esc(t)}</span><i class="tp" style="animation-duration:${ms}ms"></i>`;
  box.appendChild(e); while (box.children.length > 3) box.firstChild.remove();
  const kill = () => { e.classList.add('out'); setTimeout(() => e.remove(), 260); };
  let tm = setTimeout(kill, ms); e.onclick = kill;
  e.onpointerenter = () => { clearTimeout(tm); e.classList.add('hold'); }; e.onpointerleave = () => { e.classList.remove('hold'); tm = setTimeout(kill, 1200); };
  let x0 = null; e.ontouchstart = ev => x0 = ev.touches[0].clientX; e.ontouchmove = ev => { if (x0 == null) return; const dx = ev.touches[0].clientX - x0; e.style.transform = `translateX(${dx}px)`; e.style.opacity = 1 - Math.abs(dx) / 200; }; e.ontouchend = () => { if (Math.abs(parseFloat(e.style.transform.slice(11)) || 0) > 80) kill(); else { e.style.transform = ''; e.style.opacity = ''; } x0 = null; };
  if (type === 'error') navigator.vibrate?.([10, 40, 10]);
}
function chime() { try { const a = new (window.AudioContext || window.webkitAudioContext)(); [660, 880].forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, a.currentTime + i * .14); g.gain.linearRampToValueAtTime(.08, a.currentTime + i * .14 + .02); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + i * .14 + .5); o.connect(g).connect(a.destination); o.start(a.currentTime + i * .14); o.stop(a.currentTime + i * .14 + .55); }); } catch {} }
function banner(r) {
  document.querySelector('.rbanner')?.remove();
  const b = document.createElement('div'); b.className = 'rbanner';
  b.innerHTML = `<img src="av/avatar.png" alt=""><div class="rb-t"><small>رفيق يذكّرك · الآن</small><b>${esc(r.text)}</b></div><div class="rb-a"><button data-snooze>أجّل 10 د</button><button data-ok class="pri">تم</button></div>`;
  document.body.appendChild(b); chime(); navigator.vibrate?.([200, 100, 200]);
  const kill = () => { b.classList.add('out'); setTimeout(() => b.remove(), 300); };
  b.querySelector('[data-ok]').onclick = kill;
  b.querySelector('[data-snooze]').onclick = () => { const n = { id: uid(), text: r.text, when: Date.now() + 10 * 60e3 }; S.reminders.push(n); save('reminders'); schedule(n); renderPanel(); kill(); toast('أجّلته 10 دقائق', 2200, 'success'); };
  setTimeout(kill, 20000);
}

/* ---------- الإرسال وحلقة الوكيل ---------- */
async function send(text, opts = {}) {
  if (S.busy) return;
  if (!text.trim() && !S.attachments.length) return;
  if (isFree() && S.attachments.length) { toast('تحليل الصور والملفات يحتاج مفتاح Gemini المجاني', 3500, 'info'); return; }
  if (!S.current) newChat(true);
  const chat = S.current;
  if (!opts.retry) {
    const userParts = [];
    for (const a of S.attachments) userParts.push({ inlineData: { mimeType: a.mime, data: a.data } });
    if (text.trim()) userParts.push({ text });
    chat.contents.push({ role: 'user', parts: userParts });
    chat.view.push({ role: 'user', text, images: S.attachments.filter(a => a.mime.startsWith('image/')).map(a => `data:${a.mime};base64,${a.data}`), files: S.attachments.filter(a => !a.mime.startsWith('image/')).map(a => a.name), at: Date.now() });
    if (chat.title === 'محادثة جديدة' && text) chat.title = text.replace(/\s+/g, ' ').slice(0, 48);
    S.attachments = []; renderAttach();
  }
  renderMessages(); persistChat();

  S.busy = true; S.abort = new AbortController(); setSendState(); navigator.vibrate?.(12);
  const view = { role: 'bot', text: '', steps: [], sources: [], persona: S.settings.persona };
  chat.view.push(view);
  const el = addBot(view, true);
  const ctx = { sources: view.sources };
  try {
    for (let step = 0; step < 8; step++) {
      const parts = isFree() ? await freeTurn(chat.contents, t => { view.text += t; paintBot(el, view, true); }) : await streamTurn(chat.contents, t => { view.text += t; paintBot(el, view, true); });
      chat.contents.push({ role: 'model', parts: parts.length ? parts : [{ text: '' }] });
      const calls = parts.filter(p => p.functionCall);
      if (!calls.length) break;
      const responses = [];
      for (const c of calls) {
        const { name, args = {} } = c.functionCall;
        const meta = TOOL_META[name] || ['settings', name];
        const st = { icon: meta[0], label: meta[1], detail: meta[2] ? String(meta[2](args) || '') : '', run: true };
        view.steps.push(st); paintBot(el, view, true); setStatus(meta[1] + '…');
        let res; try { res = await runTool(name, args, ctx); } catch (e) { res = { error: e.message }; }
        st.run = false; paintBot(el, view, true);
        responses.push({ functionResponse: { name, response: res } });
      }
      chat.contents.push({ role: 'user', parts: responses });
      if (view.text && !view.text.endsWith('\n')) view.text += '\n\n';
    }
  } catch (e) {
    if (e.name !== 'AbortError') { view.error = friendlyError(e.message); chat.contents.pop(); }
  }
  S.busy = false; S.abort = null; setSendState();
  el.querySelector('.av').innerHTML = '<img src="av/avatar.png" alt="">';
  view.at = Date.now();
  paintBot(el, view, false); persistChat();
  if (view.text && !V.on) followUps(chat, view, el);
  if (view.text) autoTitle(chat);
  if (S.settings.speak && view.text && !V.on) speak(view.text);
}
function retryLast() {
  const c = S.current; if (!c) return;
  while (c.view.length && c.view[c.view.length - 1].role === 'bot') c.view.pop();
  while (c.contents.length && c.contents[c.contents.length - 1].role !== 'user') c.contents.pop();
  // أزل ردود الأدوات المعلّقة حتى نصل لرسالة المستخدم الأصلية
  while (c.contents.length && c.contents[c.contents.length - 1].parts.some(p => p.functionResponse)) { c.contents.pop(); while (c.contents.length && c.contents[c.contents.length - 1].role === 'model') c.contents.pop(); }
  send(' ', { retry: true });
}
function friendlyError(m) {
  if (/API key not valid|API_KEY_INVALID/i.test(m)) return 'مفتاح Gemini غير صحيح. افتح الإعدادات وتأكد منه.';
  if (/free-busy/.test(m)) return 'النموذج المجاني مزدحم الآن. جرّب بعد لحظات، أو أضف مفتاح Gemini المجاني لسرعة أعلى.';
  if (/^free /.test(m)) return 'تعذّر الوصول للنموذج المجاني مؤقتاً. حاول مرة أخرى.';
  if (/quota|RESOURCE_EXHAUSTED|429/i.test(m)) return 'وصلت للحد المجاني المؤقت. انتظر دقيقة أو اختر Flash-Lite.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'تعذّر الاتصال. تحقّق من الإنترنت.';
  if (/not found|is not supported/i.test(m)) return 'النموذج غير متاح لمفتاحك. اختر نموذجاً آخر من الأعلى.';
  return 'حدث خطأ: ' + m;
}

/* ---------- المحادثات ---------- */
function newChat(silent) {
  if (S.current && !S.current.view.length) { if (!silent) { renderMessages(); closeSide(); $('#input').focus(); } return; }
  S.current = { id: uid(), title: 'محادثة جديدة', contents: [], view: [], at: Date.now() };
  S.chats.unshift(S.current); renderMessages(); renderPanel(); closeSide();
  if (!silent) $('#input').focus();
}
function persistChat() {
  if (S.current) S.current.at = Date.now();
  S.chats.sort((a, b) => b.at - a.at);
  const slim = S.chats.filter(c => c.view.length).slice(0, 150).map(c => ({ ...c, contents: c.contents.map(m => ({ ...m, parts: m.parts.map(p => p.inlineData ? { text: '[مرفق]' } : p) })), view: c.view.map(v => ({ ...v, images: (v.images || []).map(i => i.length > 300000 ? '' : i) })) }));
  try { store.set('chats', slim); } catch { store.set('chats', slim.slice(0, 25)); }
  if (S.panel === 'chats') renderPanel();
}
function openChat(id) { S.current = S.chats.find(c => c.id === id); renderMessages(); renderPanel(); closeSide(); }

/* ---------- Markdown ---------- */
function unesc(s) { return s.replace(/&lt;|&gt;|&quot;|&#39;|&amp;/g, m => ({ '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' }[m])); }
function hlCode(raw, lang) {
  const hash = /^(py|python|bash|sh|shell|yaml|yml|ruby|r)$/i.test(lang || '');
  const re = new RegExp(String.raw`(\/\/[^\n]*|\/\*[\s\S]*?\*\/${hash ? String.raw`|#[^\n]*` : ''})|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\`(?:\\.|[^\`\\])*\`)|\b(\d+(?:\.\d+)?)\b|\b(const|let|var|function|return|if|else|elif|for|while|class|import|from|export|default|async|await|new|def|print|True|False|None|true|false|null|undefined|try|catch|except|finally|in|of|this|self|public|private|static|void|int|string|fun|val)\b`, 'g');
  let out = '', last = 0, m;
  while ((m = re.exec(raw))) { out += esc(raw.slice(last, m.index)); const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : 'k'; out += `<span class="hl-${cls}">${esc(m[0])}</span>`; last = re.lastIndex; }
  return out + esc(raw.slice(last));
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function inline(s) {
  return s.replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
}
function md(src) {
  const blocks = [];
  let s = esc(src).replace(/```([\w+-]*)\n?([\s\S]*?)(```|$)/g, (_, l, c) => { blocks.push(`<div class="code"><header><span>${l || 'code'}</span><button data-copy>${icon('copy')}نسخ</button></header><pre><code>${hlCode(unesc(c.replace(/\n$/, '')), l)}</code></pre></div>`); return `\u0000${blocks.length - 1}\u0000`; });
  const lines = s.split('\n'), out = []; let list = null, table = [];
  const flushT = () => { if (!table.length) return; const rows = table.filter(r => !/^\|?[\s:|-]+\|?$/.test(r)); out.push('<div class="tbl"><table>' + rows.map((r, i) => '<tr>' + r.replace(/^\||\|$/g, '').split('|').map(c => i ? `<td>${inline(c.trim())}</td>` : `<th>${inline(c.trim())}</th>`).join('') + '</tr>').join('') + '</table></div>'); table = []; };
  const closeL = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const ln of lines) {
    if (/^\s*\|.*\|\s*$/.test(ln)) { closeL(); table.push(ln.trim()); continue; } else flushT();
    let m;
    if ((m = ln.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { closeL(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = ln.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { closeL(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    closeL();
    if ((m = ln.match(/^(#{1,4})\s+(.*)/))) { const h = Math.min(m[1].length + 1, 4); out.push(`<h${h}>${inline(m[2])}</h${h}>`); continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(ln)) { out.push('<hr>'); continue; }
    if ((m = ln.match(/^&gt;\s?(.*)/))) { out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
    if (ln.trim()) out.push(`<p>${inline(ln)}</p>`);
  }
  flushT(); closeL();
  return out.join('').replace(/<p>\u0000(\d+)\u0000<\/p>|\u0000(\d+)\u0000/g, (_, a, b) => blocks[a ?? b]);
}

/* ---------- العرض ---------- */
function greetSub() { const h = new Date().getHours(); return h < 5 ? 'سهران؟ أنا هنا لو احتجت شيء.' : h < 12 ? 'يومك جديد، خلّنا نبدأه صح.' : h < 17 ? 'وش نخلّص اليوم؟' : 'كيف كان يومك؟ وش أقدر أسوي لك؟'; }
function greet() {
  const h = new Date().getHours(), n = S.settings.userName ? '، ' + S.settings.userName : '';
  return (h < 5 ? 'سهرة سعيدة' : h < 12 ? 'صباح الخير' : h < 17 ? 'مساء النور' : 'مساء الخير') + n;
}
function renderMessages() {
  const box = $('#messages'); box.innerHTML = '';
  const v = S.current?.view || [];
  $('#welcome').hidden = v.length > 0;
  $('.top').classList.toggle('solid', v.length > 0); $('#scroll').classList.toggle('chat', v.length > 0);
  $('#greet').textContent = greet(); $('#greetSub').textContent = greetSub(); if (!v.length) renderToday();
  let ui = -1;
  for (const m of v) {
    if (m.role === 'user') {
      ui++;
      const d = document.createElement('div'); d.className = 'm u';
      const imgs = (m.images || []).filter(Boolean), files = m.files || [];
      if (imgs.length || files.length) d.insertAdjacentHTML('beforeend', `<div class="att">${imgs.map(s => `<img src="${s}" alt="">`).join('')}${files.map(f => `<span class="file">${icon('file')}${esc(f)}</span>`).join('')}</div>`);
      d.appendChild(document.createTextNode(m.text.trim()));
      d.insertAdjacentHTML('beforeend', `<div class="uacts"><button data-edit="${ui}" title="تعديل">${icon('edit')}</button><button data-ucopy="${ui}" title="نسخ">${icon('copy')}</button></div>`);
      box.appendChild(d);
    } else addBot(m, false);
  }
  const sc = $('#scroll'); sc.scrollTop = v.length ? sc.scrollHeight : 0;
}
function addBot(view, live) {
  const d = document.createElement('div'); d.className = 'm b';
  d.innerHTML = `<div class="av">${live ? '<video src="av/work.mp4" poster="av/work.jpg" autoplay loop muted playsinline></video>' : '<img src="av/avatar.png" alt="">'}</div><div class="c"></div>`;
  $('#messages').appendChild(d); $('#welcome').hidden = true; paintBot(d, view, live); return d;
}
function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }
function paintBot(d, v, live) { d.classList.toggle("live", !!live && !!v.text);
  const c = d.querySelector('.c');
  const steps = v.steps?.length ? `<div class="steps">${v.steps.map(s => `<div class="step ${s.run ? 'run' : ''}">${icon(s.run ? 'loader' : s.icon)}<span>${esc(s.label)}</span>${s.detail ? `<span class="q">· ${esc(s.detail)}</span>` : ''}</div>`).join('')}</div>` : '';
  const uniq = [...new Map((v.sources || []).map(s => [s.url, s])).values()].slice(0, 8);
  const src = uniq.length && !live ? `<div class="srcs">${uniq.map(s => { const h = s.title && s.title.includes('.') ? s.title : host(s.url); return `<a href="${esc(s.url)}" target="_blank" rel="noopener"><img src="https://www.google.com/s2/favicons?domain=${esc(h)}&sz=32" alt=""><span>${esc(h || 'مصدر')}</span></a>`; }).join('')}</div>` : '';
  const pp = PERSONAS.find(p => p[0] === (v.persona || S.settings.persona)) || PERSONAS[0];
  const head = `<div class="bhead">${live ? '<video src="av/work.mp4" autoplay loop muted playsinline></video>' : '<img src="av/avatar.png" alt="">'}<b>رفيق</b>${pp[0] !== 'general' ? `<span class="pname">${pp[1]}</span>` : ''}${v.at ? `<span>· ${new Date(v.at).toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}</span>` : (live ? '<span>· يكتب الآن</span>' : '')}</div>`;
  let body = '';
  if (v.text) body = `<div class="md">${md(v.text)}${live ? '<span class="cursor"></span>' : ''}</div>`;
  else if (live && !v.steps?.length) body = `<div class="thinking"><span><i></i><i></i><i></i></span><em class="shim">يفكّر…</em></div>`;
  else if (live) body = `<div class="thinking"><span><i></i><i></i><i></i></span><em class="shim">يعمل…</em></div>`;
  const err = v.error ? `<div class="err">${icon('alert')}<span>${esc(v.error)}</span><button data-retry>إعادة المحاولة</button></div>` : '';
  const act = !live && v.text ? `<div class="acts"><button data-a="copy" title="نسخ">${icon('copy')}</button><button data-a="speak" title="استمع">${icon('volume')}</button><button data-a="redo" title="إعادة التوليد">${icon('redo')}</button></div>` : '';
  c.innerHTML = head + steps + body + src + err + act;
  c.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
    if (b.dataset.a === 'copy') { navigator.clipboard.writeText(v.text); toast('تم النسخ'); }
    else if (b.dataset.a === 'speak') speak(v.text);
    else if (!S.busy) retryLast();
  });
  c.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { navigator.clipboard.writeText(b.closest('.code').querySelector('code').textContent); toast('تم نسخ الكود'); });
  c.querySelector('[data-retry]')?.addEventListener('click', () => !S.busy && retryLast());
  const sc = $('#scroll'); if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 240) sc.scrollTop = sc.scrollHeight;
}
function setStatus(t) { $('#statusText').textContent = t; }
function setSendState() {
  $('#modelPill').classList.toggle('busy', S.busy); document.querySelector('.island').classList.toggle('busy', S.busy); setStatus(S.busy ? 'يفكّر…' : 'جاهز');
  const hv = $('#hdrAv'), want = S.busy ? 'work' : 'idle'; if (!hv.src.endsWith(want + '.mp4')) { hv.src = `av/${want}.mp4`; hv.poster = `av/${want}.jpg`; hv.play().catch(() => {}); }
  const b = $('#sendBtn'); b.innerHTML = icon(S.busy ? 'stop' : 'up'); b.classList.toggle('stop', S.busy);
  const empty = !S.busy && !$('#input').value.trim() && !S.attachments.length;
  b.disabled = false; b.classList.toggle('voice', empty); if (empty) b.innerHTML = icon('wave'); b.title = empty ? 'محادثة صوتية' : 'إرسال';
  ORB.forEach(o => o.target = S.busy ? 1 : .35);
  $('#composer').classList.toggle('busy', S.busy);
}

function dayGroup(t) {
  const d = new Date(t), now = new Date(), y = new Date(now - 864e5);
  if (d.toDateString() === now.toDateString()) return 'اليوم';
  if (d.toDateString() === y.toDateString()) return 'أمس';
  if (now - d < 7 * 864e5) return 'آخر 7 أيام';
  if (now - d < 30 * 864e5) return 'آخر 30 يوماً';
  return 'أقدم';
}
function emptyState(ic, t) { return `<div class="empty">${icon(ic)}<span>${t}</span></div>`; }
const PCOL = { general: '#3b82f6', coder: '#10b981', writer: '#f59e0b', translator: '#8b5cf6', teacher: '#ec4899', business: '#06b6d4' };
function ago(t) { const m = Math.round((Date.now() - t) / 60000); if (m < 1) return 'الآن'; if (m < 60) return m + ' د'; const h = Math.round(m / 60); if (h < 24) return h + ' س'; const d = Math.round(h / 24); return d < 30 ? d + ' ي' : new Date(t).toLocaleDateString('ar-SA-u-nu-latn', { month: 'short', day: 'numeric' }); }
function hl(text, q) { const t = esc(text); if (!q) return t; const i = text.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return t; return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length)); }
function snippet(c, q) {
  if (q) { for (const v of c.view) { const t = v.text || ''; const i = t.toLowerCase().indexOf(q.toLowerCase()); if (i >= 0) return hl(t.slice(Math.max(0, i - 20), i + 60).replace(/\s+/g, ' '), q); } }
  const last = [...c.view].reverse().find(v => v.text); return esc((last?.text || '').replace(/[#*`|>\n]+/g, ' ').slice(0, 80));
}
function chatRow(c, q) {
  const pc = PCOL[[...c.view].reverse().find(v => v.persona)?.persona || 'general'];
  return `<div class="crow ${c === S.current ? 'on' : ''} ${c.pinned ? 'pinned' : ''}" data-open="${c.id}" style="--pc:${pc}"><span class="dot"></span><span class="tx"><b data-rename="${c.id}">${hl(c.title, q)}</b><small>${snippet(c, q)}</small></span><span class="meta"><span>${ago(c.at)}</span><span class="ops"><button class="pinb" data-pin="${c.id}" title="تثبيت">${icon('pin')}</button><button class="del" data-delchat="${c.id}" title="حذف">${icon('trash')}</button></span></span></div>`;
}
function renderSmart() {
  const box = $('#smart'); if (!box) return;
  const q = ($('#searchBox').value || '').trim(); if (q) { box.innerHTML = ''; return; }
  const cards = [];
  const last = S.chats.find(c => c.view.length && c !== S.current);
  if (last) cards.push(`<button class="sm-card" data-open="${last.id}" style="--c1:#3b82f6;--c2:#38bdf8"><span class="ic">${icon('reply')}</span><span class="tx"><b>تابع: ${esc(last.title)}</b><small>آخر نشاط ${ago(last.at)}</small></span></button>`);
  const next = [...S.reminders].sort((a, b) => a.when - b.when)[0];
  if (next) cards.push(`<button class="sm-card" data-go2="tasks" style="--c1:#ec4899;--c2:#8b5cf6"><span class="ic">${icon('bell')}</span><span class="tx"><b>${esc(next.text)}</b><small>${new Date(next.when).toLocaleString('ar-SA-u-nu-latn', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</small></span></button>`);
  const open = S.tasks.filter(t => !t.done);
  if (open.length) cards.push(`<button class="sm-card" data-ask="رتّب لي مهامي المفتوحة حسب الأولوية واقترح خطة لإنجازها اليوم" style="--c1:#10b981;--c2:#22d3ee"><span class="ic">${icon('sparkle')}</span><span class="tx"><b>رتّب ${open.length} ${open.length > 2 && open.length < 11 ? 'مهام' : 'مهمة'} بذكاء</b><small>${esc(open[0].title)}</small></span></button>`);
  else if (!S.memory.length) cards.push(`<button class="sm-card" data-ask="عرّفني بنفسك واسألني 3 أسئلة قصيرة لتتعرف عليّ وتحفظ إجاباتي في الذاكرة" style="--c1:#f59e0b;--c2:#f97316"><span class="ic">${icon('sparkle')}</span><span class="tx"><b>خلّ رفيق يتعرّف عليك</b><small>يحفظ تفضيلاتك ليخدمك أفضل</small></span></button>`);
  box.innerHTML = cards.length && S.panel === 'chats' ? `<div class="sm-h">للمتابعة</div>` + cards.slice(0, 2).join('') : '';
}
function renderStats() {
  const el = $('#sbStats'); if (!el) return;
  const today = new Date().toDateString();
  const msgs = S.chats.reduce((n, c) => n + c.view.filter(v => v.role === 'user' && v.at && new Date(v.at).toDateString() === today).length, 0);
  const done = S.tasks.filter(t => t.done).length, total = S.tasks.length;
  el.innerHTML = `<div><b>${msgs}</b><small>رسائل اليوم</small></div><div><b>${done}/${total}</b><small>مهام منجزة</small></div><div><b>${S.memory.length}</b><small>في الذاكرة</small></div><div class="bar" title="نسبة الإنجاز"><i style="width:${total ? Math.round(done / total * 100) : 0}%"></i></div>`;
}
function renderCounts() {
  const set = (id, n) => { const e = $(id); e.textContent = n; e.classList.toggle('zero', !n); };
  set('#cChats', S.chats.filter(c => c.view.length).length); set('#cTasks', S.tasks.filter(t => !t.done).length); set('#cNotes', S.notes.length); set('#cMem', S.memory.length);
}
function renderPanel() {
  const p = $('#panel'), q = ($('#searchBox').value || '').trim();
  document.querySelectorAll('#sbNav button').forEach(b => b.classList.toggle('on', b.dataset.panel === S.panel));
  renderCounts(); renderSmart(); renderStats();
  const has = s => !q || String(s).toLowerCase().includes(q.toLowerCase());
  let h = '';
  if (q) {
    const cs = S.chats.filter(c => c.view.length && (has(c.title) || c.view.some(v => has(v.text || ''))));
    const ts = S.tasks.filter(t => has(t.title)), ns = S.notes.filter(n => has(n.title + ' ' + n.content)), ms = S.memory.filter(m => has(m.fact));
    if (cs.length) h += `<div class="sres-h">${icon('chat')}المحادثات · ${cs.length}</div>` + cs.slice(0, 8).map(c => chatRow(c, q)).join('');
    if (ts.length) h += `<div class="sres-h">${icon('check')}المهام · ${ts.length}</div>` + ts.map(t => `<div class="row ${t.done ? 'done' : ''}"><button class="cb" data-toggle="${t.id}">${icon('check')}</button><span class="t">${hl(t.title, q)}</span></div>`).join('');
    if (ns.length) h += `<div class="sres-h">${icon('note')}الملاحظات · ${ns.length}</div>` + ns.map(n => `<div class="note"><b>${hl(n.title, q)}</b><p>${esc(n.content.slice(0, 140))}</p></div>`).join('');
    if (ms.length) h += `<div class="sres-h">${icon('brain')}الذاكرة · ${ms.length}</div>` + ms.map(m => `<div class="row"><span class="t" style="white-space:normal">${hl(m.fact, q)}</span></div>`).join('');
    if (!h) h = emptyState('search', `لا نتائج لـ «${esc(q)}»`) + `<button class="sm-card" data-ask="${esc(q)}" style="--c1:#3b82f6;--c2:#38bdf8;margin-top:6px"><span class="ic">${icon('sparkle')}</span><span class="tx"><b>اسأل رفيق عن «${esc(q)}»</b><small>ابدأ محادثة جديدة</small></span></button>`;
    p.innerHTML = h; return;
  }
  if (S.panel === 'chats') {
    const list = S.chats.filter(c => c.view.length).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    let g = '';
    for (const c of list) { const gg = c.pinned ? 'المثبّتة' : dayGroup(c.at); if (gg !== g) { h += `<div class="grp">${gg}</div>`; g = gg; } h += chatRow(c); }
    if (!list.length) h = emptyState('chat', 'ابدأ أول محادثة مع رفيق');
  } else if (S.panel === 'tasks') {
    const open = S.tasks.filter(t => !t.done), done = S.tasks.filter(t => t.done);
    const row = t => `<div class="row ${t.done ? 'done' : ''}"><button class="cb" data-toggle="${t.id}">${icon('check')}</button><span class="t">${esc(t.title)}${t.due ? `<div class="s">${esc(t.due)}</div>` : ''}</span><button class="del" data-deltask="${t.id}">${icon('trash')}</button></div>`;
    h = `<form class="add" data-add="task"><input placeholder="أضف مهمة…"><button>${icon('plus')}</button></form>`;
    if (S.reminders.length) h += `<div class="grp">التذكيرات القادمة</div>` + [...S.reminders].sort((a, b) => a.when - b.when).map(r => `<div class="row"><span class="cb" style="border:0;color:var(--acc)">${icon('bell')}</span><span class="t">${esc(r.text)}<div class="s">${new Date(r.when).toLocaleString('ar-SA-u-nu-latn', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</div></span><button class="del" data-delrem="${r.id}">${icon('trash')}</button></div>`).join('');
    h += open.length ? `<div class="grp">قيد التنفيذ · ${open.length}</div>` + open.map(row).join('') : (S.reminders.length ? '' : emptyState('check', 'لا مهام. اكتبها هنا أو اطلبها من رفيق'));
    if (done.length) h += `<div class="grp">منجزة · ${done.length}</div>` + done.map(row).join('');
  } else if (S.panel === 'notes') {
    h = S.notes.length ? S.notes.map(n => `<div class="note"><button class="del" data-delnote="${n.id}">${icon('trash')}</button><b>${esc(n.title)}</b><p>${esc(n.content)}</p></div>`).join('') : emptyState('note', 'اطلب من رفيق حفظ ملاحظة أو مسودة');
  } else {
    h = `<form class="add" data-add="mem"><input placeholder="معلومة يتذكّرها رفيق…"><button>${icon('plus')}</button></form>` + (S.memory.length ? S.memory.map(m => `<div class="row"><span class="t" style="white-space:normal">${esc(m.fact)}</span><button class="del" data-delmem="${m.id}">${icon('trash')}</button></div>`).join('') : emptyState('brain', 'رفيق يحفظ هنا ما يعرفه عنك تلقائياً'));
  }
  p.innerHTML = h;
}
$('#panel').addEventListener('click', e => {
  const t = e.target.closest('button,[data-open]'); if (!t) return; const d = t.dataset;
  if (d.ask) { $('#searchBox').value = ''; closeSide(); S.current = null; newChat(true); return send(d.ask); }
  if (d.delchat) { e.stopPropagation(); S.chats = S.chats.filter(c => c.id !== d.delchat); if (S.current?.id === d.delchat) { S.current = null; renderMessages(); } persistChat(); renderPanel(); return; }
  if (d.pin) { e.stopPropagation(); const c = S.chats.find(x => x.id === d.pin); c.pinned = !c.pinned; persistChat(); renderPanel(); return; }
  if (d.open) return openChat(d.open);
  if (d.deltask) { S.tasks = S.tasks.filter(x => x.id !== d.deltask); save('tasks'); }
  if (d.toggle) { const x = S.tasks.find(x => x.id === d.toggle); x.done = !x.done; save('tasks'); }
  if (d.delrem) { S.reminders = S.reminders.filter(x => x.id !== d.delrem); save('reminders'); }
  if (d.delnote) { S.notes = S.notes.filter(x => x.id !== d.delnote); save('notes'); }
  if (d.delmem) { S.memory = S.memory.filter(x => x.id !== d.delmem); save('memory'); }
  renderPanel();
});
const renameChat = e => {
  const t = e.target.closest('[data-rename]'); if (!t) return; e.preventDefault();
  const c = S.chats.find(x => x.id === t.dataset.rename); const n = prompt('اسم المحادثة', c.title);
  if (n && n.trim()) { c.title = n.trim(); c.autoTitled = true; persistChat(); renderPanel(); }
};
$('#panel').addEventListener('dblclick', renameChat); $('#panel').addEventListener('contextmenu', renameChat);
$('#panel').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, inp = f.querySelector('input'), v = inp.value.trim(); if (!v) return;
  if (f.dataset.add === 'task') { S.tasks.unshift({ id: uid(), title: v, due: '', done: false, at: Date.now() }); save('tasks'); }
  else { S.memory.push({ id: uid(), fact: v, at: Date.now() }); save('memory'); }
  renderPanel(); $('#panel input')?.focus();
});
document.querySelectorAll('#sbNav button').forEach(b => b.onclick = () => { S.panel = b.dataset.panel; $('#searchBox').value = ''; renderPanel(); if ($('#app').classList.contains('collapsed')) $('#app').classList.remove('collapsed'); });
$('#smart').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.open) return openChat(b.dataset.open);
  if (b.dataset.go2) { S.panel = b.dataset.go2; return renderPanel(); }
  if (b.dataset.ask) { closeSide(); S.current = null; newChat(true); send(b.dataset.ask); }
});
$('#sbVoice').onclick = () => { closeSide(); $('#voiceMode').click(); };
document.addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); if (innerWidth <= 860) $('#app').classList.add('side-open'); $('#app').classList.remove('collapsed'); $('#searchBox').focus(); } });
$('#searchBox').oninput = renderPanel;

/* ---------- المرفقات ---------- */
$('#fileInput').onchange = async e => {
  for (const f of e.target.files) {
    if (f.size > 15e6) { toast('الملف أكبر من 15MB'); continue; }
    const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(f); });
    S.attachments.push({ name: f.name, mime: f.type || 'text/plain', data });
  }
  e.target.value = ''; renderAttach();
};
function renderAttach() {
  $('#attachPreview').innerHTML = S.attachments.map((a, i) => `<div class="ap">${a.mime.startsWith('image/') ? `<img src="data:${a.mime};base64,${a.data}" alt="">` : `<span class="ic">${icon('file')}</span><span>${esc(a.name)}</span>`}<button type="button" data-rm="${i}">${icon('x')}</button></div>`).join('');
  setSendState();
}
$('#attachPreview').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { S.attachments.splice(+b.dataset.rm, 1); renderAttach(); } };

/* ---------- الصوت ---------- */
function speak(t) {
  if (!('speechSynthesis' in window)) return toast('القراءة الصوتية غير مدعومة');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(t.replace(/```[\s\S]*?```/g, '').replace(/[#*`|>\[\]]/g, '').replace(/https?:\S+/g, ''));
  u.lang = /[\u0600-\u06FF]/.test(t) ? 'ar-SA' : 'en-US';
  const vv = speechSynthesis.getVoices().find(x => x.lang.startsWith(u.lang.slice(0, 2))); if (vv) u.voice = vv;
  speechSynthesis.speak(u);
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
$('#micBtn').onclick = () => {
  if (!SR) return toast('الإدخال الصوتي غير مدعوم في هذا المتصفح');
  if (rec) { rec.stop(); return; }
  rec = new SR(); rec.lang = 'ar-SA'; rec.interimResults = true;
  const base = input.value;
  rec.onresult = e => { input.value = base + [...e.results].map(r => r[0].transcript).join(''); autoGrow(); };
  rec.onend = () => { $('#micBtn').classList.remove('rec'); rec = null; if (input.value.trim()) submit(); };
  rec.onerror = () => { $('#micBtn').classList.remove('rec'); rec = null; };
  rec.start(); $('#micBtn').classList.add('rec');
};
function syncToggles() {
  $('#searchMode').classList.toggle('on', S.settings.webMode);
  const t = S.settings.theme; document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && !matchMedia('(prefers-color-scheme: light)').matches);
  document.querySelector('meta[name=theme-color]').content = dark ? '#0b0c0f' : '#f7f7f8';
  const pp = PERSONAS.find(p => p[0] === S.settings.persona) || PERSONAS[0]; $('#personaLabel').textContent = pp[1]; $('#personaBtn').classList.toggle('on', pp[0] !== 'general');
  $('#modelLabel').textContent = modelTitle(); $('#sbModel').textContent = modelTitle() + ' · متصل';
  $('#meName').textContent = S.settings.userName || 'حسابي'; $('#meAvatar').textContent = (S.settings.userName || 'ر').trim()[0];
}
const saveSettings = () => { store.set('settings', S.settings); syncToggles(); };
const toggleSpeak = () => { S.settings.speak = !S.settings.speak; if (!S.settings.speak) speechSynthesis?.cancel(); saveSettings(); toast(S.settings.speak ? 'القراءة الصوتية مفعّلة' : 'القراءة الصوتية متوقفة'); };
$('#searchMode').onclick = () => { S.settings.webMode = !S.settings.webMode; saveSettings(); };
const toggleTheme = () => { const dark = document.documentElement.dataset.theme === 'dark' || (S.settings.theme === 'auto' && !matchMedia('(prefers-color-scheme: light)').matches); S.settings.theme = dark ? 'light' : 'dark'; saveSettings(); };

/* ---------- قائمة النماذج ---------- */
$('#modelPill').onclick = e => {
  const m = $('#modelMenu'); if (!m.hidden) { m.hidden = true; return; }
  m.innerHTML = MODELS.map(x => `<button data-m="${x[0]}" class="${S.settings.model === x[0] ? 'sel' : ''}"><span><b>${x[1]}</b><small>${x[2]}</small></span><span class="ck">${icon('check')}</span></button>`).join('');
  const r = e.currentTarget.getBoundingClientRect(); m.style.top = r.bottom + 6 + 'px'; m.style.right = Math.max(8, innerWidth - r.right) + 'px'; m.hidden = false;
};
$('#modelMenu').onclick = e => { const pb = e.target.closest('[data-p]'); if (pb) { $('#modelMenu').hidden = true; return $('#modelMenu')._pick(pb); } const b = e.target.closest('[data-m]'); if (!b) return; $('#modelMenu').hidden = true; if (b.dataset.m === 'custom') return openSettings(); S.settings.model = b.dataset.m; saveSettings(); toast('تم التبديل إلى ' + modelTitle()); };
document.addEventListener('click', e => { if (!e.target.closest('#modelMenu,#modelPill,#personaBtn,#moreBtn,#modeChip')) $('#modelMenu').hidden = true; });

/* ---------- الإدخال ---------- */
const input = $('#input');
function autoGrow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 200) + 'px'; setSendState(); }
input.addEventListener('input', autoGrow);
input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover) and (pointer:fine)').matches) { e.preventDefault(); submit(); } });
function submit() { if (S.busy) { S.abort?.abort(); return; } const t = input.value; if (!t.trim() && !S.attachments.length) { $('#voiceMode').click(); return; } input.value = ''; autoGrow(); send(t); }
$('#composer').onsubmit = e => { e.preventDefault(); submit(); };
document.querySelectorAll('.cards button').forEach(b => b.onclick = () => {
  if (b.dataset.voice) return $('#voiceMode').click();
  if (b.dataset.slash) { input.value = ''; input.focus(); return pickSlash(b.dataset.q.trim()); }
  send(b.dataset.q);
});
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { S.panel = b.dataset.go; renderPanel(); innerWidth > 860 ? $('#app').classList.remove('collapsed') : $('#app').classList.add('side-open'); });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); newChat(); } });
document.addEventListener('paste', e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { const dt = new DataTransfer(); fs.forEach(f => dt.items.add(f)); $('#fileInput').files = dt.files; $('#fileInput').dispatchEvent(new Event('change')); } });

/* ---------- الشريط الجانبي ---------- */
const closeSide = () => $('#app').classList.remove('side-open');
$('#openSide').onclick = () => innerWidth > 860 ? $('#app').classList.remove('collapsed') : $('#app').classList.add('side-open');
$('#collapseSide').onclick = () => { $('#app').classList.toggle('collapsed'); store.set('rail', $('#app').classList.contains('collapsed')); };
if (store.get('rail', false) && innerWidth > 860) $('#app').classList.add('collapsed');
$('#scrim').onclick = closeSide;
$('#newChat').onclick = () => newChat(); $('#newChatTop').onclick = () => newChat();

/* ---------- الإعدادات ---------- */
let pendingTheme;
function openSettings() {
  const s = S.settings;
  $('#model').innerHTML = MODELS.map(m => `<option value="${m[0]}">${m[1]} — ${m[2]}</option>`).join('');
  $('#apiKey').value = s.apiKey; $('#model').value = s.model; $('#customModel').value = s.customModel; $('#customModel').hidden = s.model !== 'custom';
  $('#userName').value = s.userName; $('#extraPrompt').value = s.extraPrompt; pendingTheme = s.theme;
  document.querySelectorAll('#themeSeg button').forEach(b => b.classList.toggle('on', b.dataset.t === s.theme));
  closeSide(); $('#settings').showModal();
}
$('#themeSeg').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; pendingTheme = b.dataset.t; document.querySelectorAll('#themeSeg button').forEach(x => x.classList.toggle('on', x === b)); };
$('#showKey').onclick = () => { const k = $('#apiKey'); k.type = k.type === 'password' ? 'text' : 'password'; };
$('#model').onchange = () => $('#customModel').hidden = $('#model').value !== 'custom';
$('#openSettings').onclick = openSettings;
$('#settings').addEventListener('close', () => {
  if ($('#settings').returnValue !== 'save') return;
  Object.assign(S.settings, { apiKey: $('#apiKey').value.trim(), model: $('#model').value, customModel: $('#customModel').value.trim(), userName: $('#userName').value.trim(), extraPrompt: $('#extraPrompt').value.trim(), theme: pendingTheme });
  saveSettings(); $('#greet').textContent = greet(); toast('تم الحفظ');
});
$('#exportData').onclick = () => {
  const data = { chats: S.chats, tasks: S.tasks, notes: S.notes, memory: S.memory, reminders: S.reminders };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })); a.download = 'rafiq-backup.json'; a.click();
};
$('#importData').onchange = async e => {
  try { const d = JSON.parse(await e.target.files[0].text()); for (const k of ['chats', 'tasks', 'notes', 'memory', 'reminders']) if (Array.isArray(d[k])) { S[k] = d[k]; save(k); } location.reload(); } catch { toast('ملف غير صالح'); }
};
$('#wipeData').onclick = () => { if (confirm('مسح كل المحادثات والمهام والملاحظات والذاكرة؟')) { Object.keys(localStorage).filter(k => k.startsWith('rafiq.') && k !== 'rafiq.settings').forEach(k => localStorage.removeItem(k)); location.reload(); } };

/* ---------- تعديل الرسائل ---------- */
$('#messages').addEventListener('click', e => {
  const b = e.target.closest('[data-edit],[data-ucopy]'); if (!b || S.busy) return;
  const c = S.current, k = +(b.dataset.edit ?? b.dataset.ucopy);
  const vIdx = c.view.map((v, i) => v.role === 'user' ? i : -1).filter(i => i >= 0)[k];
  if (b.dataset.ucopy !== undefined) { navigator.clipboard.writeText(c.view[vIdx].text); return toast('تم النسخ'); }
  const cIdx = c.contents.map((m, i) => m.role === 'user' && !m.parts.some(p => p.functionResponse) ? i : -1).filter(i => i >= 0)[k];
  input.value = c.view[vIdx].text; c.view.length = vIdx; if (cIdx !== undefined) c.contents.length = cIdx;
  renderMessages(); persistChat(); autoGrow(); input.focus(); toast('عدّل رسالتك ثم أرسل');
});

/* ---------- عنوان تلقائي ---------- */
async function autoTitle(chat) {
  if (chat.autoTitled || chat.view.length < 2 || isFree()) return; chat.autoTitled = true;
  try {
    const first = chat.view.find(v => v.role === 'user')?.text || '', ans = (chat.view.find(v => v.role === 'bot')?.text || '').slice(0, 600);
    const r = await fetch(`${API}gemini-2.5-flash-lite:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.settings.apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `اكتب عنواناً قصيراً جداً (2-5 كلمات) لهذه المحادثة بلغتها، بدون علامات تنصيص أو نقطة.\nالمستخدم: ${first}\nالرد: ${ans}` }] }], generationConfig: { maxOutputTokens: 30, temperature: 0.3 } }) });
    const t = (await r.json()).candidates?.[0]?.content?.parts?.[0]?.text?.trim().replace(/["«»\n]/g, '');
    if (t) { chat.title = t.slice(0, 60); persistChat(); }
  } catch {}
}

/* ---------- مشاركة المحادثة ---------- */
const shareChat = async () => {
  const c = S.current; if (!c?.view.length) return toast('لا توجد محادثة لمشاركتها');
  const text = `# ${c.title}\n\n` + c.view.map(v => (v.role === 'user' ? '**أنا:** ' : '**رفيق:** ') + (v.text || '')).join('\n\n');
  if (navigator.share) { try { await navigator.share({ title: c.title, text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' })); a.download = (c.title || 'rafiq') + '.md'; a.click(); toast('تم تنزيل المحادثة');
};

/* ---------- الشخصيات ---------- */
function openMenu(anchor, html, onPick) {
  const m = $('#modelMenu'); m.innerHTML = html; m._pick = onPick;
  const r = anchor.getBoundingClientRect(); m.hidden = false; m.style.left = 'auto'; m.style.bottom = 'auto';
  const h = m.offsetHeight; m.style.top = (r.bottom + h + 8 > innerHeight ? r.top - h - 6 : r.bottom + 6) + 'px';
  m.style.right = Math.max(8, innerWidth - r.right) + 'px';
}
$('#personaBtn').onclick = e => {
  e.stopPropagation();
  if (!$('#modelMenu').hidden) { $('#modelMenu').hidden = true; return; }
  openMenu(e.currentTarget, PERSONAS.map(p => `<button data-p="${p[0]}" class="${S.settings.persona === p[0] ? 'sel' : ''}"><span><b>${p[1]}</b><small>${p[2]}</small></span><span class="ck">${icon('check')}</span></button>`).join(''), b => { S.settings.persona = b.dataset.p; saveSettings(); toast('الشخصية: ' + $('#personaLabel').textContent); });
};

/* ---------- المحادثة الصوتية ---------- */
const V = { on: false, rec: null };
async function micMeter(on) {
  if (!on) { V.meterStop?.(); V.meterStop = null; if (VORB) VORB.level = 0; return; }
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const ac = new (window.AudioContext || window.webkitAudioContext)(), an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(st).connect(an);
    const buf = new Uint8Array(an.fftSize); let raf;
    const tick = () => { an.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) sum += ((v - 128) / 128) ** 2; const rms = Math.sqrt(sum / buf.length); if (VORB) VORB.level = Math.min(1, rms * 6); raf = requestAnimationFrame(tick); }; tick();
    V.meterStop = () => { cancelAnimationFrame(raf); st.getTracks().forEach(t => t.stop()); ac.close(); };
  } catch {}
}
function vset(state, text) { const el = $('#voice'); el.className = state; if (VORB) VORB.target = state === 'speak' ? 1.2 : state === 'think' ? .9 : .5;
  const av = $('#voiceAv'), want = state === 'speak' ? 'happy' : 'work'; if (!av.src.endsWith(want + '.mp4')) { av.src = `av/${want}.mp4`; av.poster = `av/${want}.jpg`; av.play().catch(() => {}); } $('#voiceState').textContent = { listen: 'أستمع…', think: 'أفكّر…', speak: 'أتحدّث…' }[state] || ''; if (text !== undefined) $('#voiceText').textContent = text; }
function vlisten() {
  if (!V.on) return;
  V.rec = new SR(); V.rec.lang = 'ar-SA'; V.rec.interimResults = true; let said = '';
  V.rec.onresult = e => { said = [...e.results].map(r => r[0].transcript).join(''); vset('listen', said); };
  V.rec.onend = async () => {
    V.rec = null; if (!V.on) return;
    if (!said.trim()) return vlisten();
    vset('think', said);
    await send(said);
    const last = S.current?.view[S.current.view.length - 1];
    const reply = last?.text || last?.error || '';
    if (!V.on) return;
    vset('speak', reply.replace(/[#*`|>]/g, '').slice(0, 600));
    vspeak(reply, () => vlisten());
  };
  V.rec.onerror = ev => { if (ev.error === 'not-allowed') { toast('اسمح باستخدام الميكروفون'); stopVoice(); } };
  V.rec.start(); vset('listen', '');
}
function vspeak(t, done) {
  if (!('speechSynthesis' in window)) return done();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(t.replace(/```[\s\S]*?```/g, '').replace(/[#*`|>\[\]]/g, '').replace(/https?:\S+/g, ''));
  u.lang = /[\u0600-\u06FF]/.test(t) ? 'ar-SA' : 'en-US';
  const vv = speechSynthesis.getVoices().find(x => x.lang.startsWith(u.lang.slice(0, 2))); if (vv) u.voice = vv;
  u.onend = u.onerror = () => V.on && done(); speechSynthesis.speak(u);
}
function stopVoice() { micMeter(false); V.on = false; V.rec?.abort?.(); speechSynthesis?.cancel(); $('#voice').hidden = true; $('#voiceMode').classList.remove('on'); }
$('#voiceMode').onclick = () => {
  if (!SR) return toast('المحادثة الصوتية تحتاج Chrome أو Safari');
  micMeter(true); V.on = true; $('#voice').hidden = false; $('#voiceMode').classList.add('on'); paintIcons($('#voice')); vlisten();
};
$('#voiceClose').onclick = stopVoice;

$('#messages').addEventListener('click', e => { if (e.target.closest('button,a,pre,input,textarea')) return; const m = e.target.closest('.m'); if (!m) return; document.querySelectorAll('.m.show-acts').forEach(x => x !== m && x.classList.remove('show-acts')); m.classList.toggle('show-acts'); });

/* ---------- قائمة المزيد ---------- */
$('#moreBtn').onclick = e => {
  e.stopPropagation(); const m = $('#modelMenu'); if (!m.hidden) { m.hidden = true; return; }
  const dark = document.documentElement.dataset.theme === 'dark' || (S.settings.theme === 'auto' && !matchMedia('(prefers-color-scheme: light)').matches);
  const items = [['share', 'share', 'مشاركة المحادثة'], ['speak', 'volume', S.settings.speak ? 'إيقاف القراءة الصوتية' : 'تشغيل القراءة الصوتية'], ['theme', dark ? 'sun' : 'moon', dark ? 'الوضع الفاتح' : 'الوضع الداكن'], ['voice', 'wave', 'محادثة صوتية'], ['settings', 'settings', 'الإعدادات']];
  openMenu(e.currentTarget, items.map(i => `<button data-p="${i[0]}"><span style="display:flex;gap:10px;align-items:center">${icon(i[1])}<b>${i[2]}</b></span></button>`).join(''), b => ({ share: shareChat, speak: toggleSpeak, theme: toggleTheme, voice: () => $('#voiceMode').click(), settings: openSettings })[b.dataset.p]());
  m.style.right = 'auto'; m.style.left = '8px';
};

/* ---------- اقتراحات المتابعة ---------- */
async function followUps(chat, view, el) {
  if (isFree()) return;
  if (chat !== S.current || chat.view[chat.view.length - 1] !== view) return;
  try {
    const q = [...chat.view].reverse().find(v => v.role === 'user')?.text || '';
    const r = await fetch(`${API}gemini-2.5-flash-lite:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.settings.apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `اقترح 3 أسئلة متابعة قصيرة جداً (أقل من 8 كلمات) قد يطرحها المستخدم بعد هذا الرد، بلغة المستخدم.\nسؤاله: ${q}\nالرد: ${view.text.slice(0, 1500)}` }] }],
        generationConfig: { temperature: 0.6, maxOutputTokens: 200, responseMimeType: 'application/json', responseSchema: { type: 'array', items: { type: 'string' } } } }) });
    const arr = JSON.parse((await r.json()).candidates?.[0]?.content?.parts?.[0]?.text || '[]').slice(0, 3);
    if (!arr.length || chat !== S.current || chat.view[chat.view.length - 1] !== view || S.busy) return;
    const box = document.createElement('div'); box.className = 'followups';
    box.innerHTML = arr.map(t => `<button>${icon('reply')}<span>${esc(t)}</span></button>`).join('');
    box.querySelectorAll('button').forEach((b, i) => b.onclick = () => { box.remove(); send(arr[i]); });
    el.querySelector('.c').appendChild(box); const sc = $('#scroll'); if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 300) sc.scrollTop = sc.scrollHeight;
  } catch {}
}

/* ---------- أوامر سريعة / ---------- */
const SLASH = [
  ['/ترجم', 'ترجم للإنجليزية أو العربية', 'ترجم النص التالي ترجمة احترافية (إلى الإنجليزية إن كان عربياً، وإلى العربية إن كان غير ذلك):\n'],
  ['/لخص', 'لخّص نصاً أو رابطاً', 'لخّص التالي في نقاط واضحة:\n'],
  ['/اشرح', 'اشرح ببساطة', 'اشرح لي ببساطة وبأمثلة:\n'],
  ['/صحح', 'صحّح الإملاء والصياغة', 'صحّح الأخطاء الإملائية والنحوية وحسّن الصياغة دون تغيير المعنى:\n'],
  ['/بريد', 'اكتب بريداً احترافياً', 'اكتب بريداً إلكترونياً احترافياً بخصوص:\n'],
  ['/كود', 'اكتب كوداً', 'اكتب كوداً كاملاً نظيفاً مع شرح مختصر لـ:\n'],
  ['/أفكار', 'عصف ذهني', 'أعطني 10 أفكار إبداعية ومختلفة حول:\n'],
  ['/طقس', 'طقس اليوم', 'كيف الطقس اليوم في موقعي؟'],
];
let slashSel = 0;
function renderSlash() {
  const v = input.value, box = $('#slash');
  if (!v.startsWith('/') || v.includes('\n') || v.includes(' ')) { box.hidden = true; return; }
  const list = SLASH.filter(x => x[0].startsWith(v)); if (!list.length) { box.hidden = true; return; }
  slashSel = Math.min(slashSel, list.length - 1);
  box.innerHTML = list.map((x, i) => `<button type="button" data-s="${x[0]}" class="${i === slashSel ? 'on' : ''}"><code>${x[0]}</code><small>${x[1]}</small></button>`).join(''); box.hidden = false;
}
function pickSlash(cmd) { const x = SLASH.find(y => y[0] === cmd); $('#slash').hidden = true; input.value = x[2]; autoGrow(); input.focus(); if (!x[2].endsWith('\n')) submit(); }
$('#slash').onclick = e => { const b = e.target.closest('[data-s]'); if (b) pickSlash(b.dataset.s); };
input.addEventListener('input', renderSlash);
input.addEventListener('keydown', e => {
  const box = $('#slash'); if (box.hidden) return; const n = box.querySelectorAll('button').length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); slashSel = (slashSel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; renderSlash(); }
  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); pickSlash(box.querySelectorAll('button')[slashSel].dataset.s); }
  if (e.key === 'Escape') box.hidden = true;
}, true);

/* ---------- زر النزول ---------- */
$('#scroll').addEventListener('scroll', () => { const sc = $('#scroll'); $('.top').classList.toggle('compact', sc.scrollTop > 120); $('#toBottom').hidden = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 400; });
$('#toBottom').onclick = () => { const sc = $('#scroll'); sc.scrollTop = sc.scrollHeight; };

/* ---------- اختبار المفتاح ---------- */
$('#testKey').onclick = async () => {
  const k = $('#apiKey').value.trim(); if (!k) return toast('اكتب المفتاح أولاً');
  toast('جارٍ الاختبار…');
  try { const r = await fetch(`${API.replace('models/', '')}models?pageSize=1`, { headers: { 'x-goog-api-key': k } }); toast(r.ok ? 'المفتاح يعمل ✓' : 'المفتاح غير صالح', 3000); } catch { toast('تعذّر الاتصال'); }
};

/* ---------- كرة الطاقة ---------- */
class Orb {
  constructor(cv) {
    this.cv = cv; this.ctx = cv.getContext('2d'); this.e = .35; this.target = .35; this.t = Math.random() * 100;
    const h = new Date().getHours(); // ألوان هادئة تتغيّر بلطف مع وقت اليوم
    this.cols = h >= 5 && h < 12 ? ['#9bd7e8', '#a8dcc8', '#b6d3f0', '#c9c2ef', '#e6c6de', '#a9c7f2', '#cfe3d8']
      : h >= 12 && h < 18 ? ['#8fd3e6', '#9fd8c3', '#a9c9f2', '#bdb6ee', '#dcbfe3', '#9fbef0', '#c4dfe9']
      : ['#8ec9e6', '#93c9bd', '#9db8ea', '#b2a8e6', '#d1b3dc', '#8fb0e8', '#b9cfe8'];
    this.level = 0; this.slow = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.parts = Array.from({ length: 26 }, () => ({ a: Math.random() * 6.28, r: .55 + Math.random() * .6, s: (Math.random() - .5) * .002, z: Math.random() }));
    const loop = () => { this.draw(); this.raf = requestAnimationFrame(loop); }; loop();
  }
  size() { const r = this.cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); if (this.cv.width !== Math.round(r.width * d)) { this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d); } return [this.cv.width, this.cv.height]; }
  draw() {
    if (!this.cv.offsetParent) return;
    const [W, H] = this.size(); if (!W) return; const c = this.ctx, cx = W / 2, cy = H / 2, R = Math.min(W, H) * .3;
    if (document.hidden) return;
    this.e += (Math.max(this.target, this.level * 1.4) - this.e) * .06; const e = this.e; this.t += (.006 + e * .022) * (this.slow ? .35 : 1); const t = this.t;
    c.clearRect(0, 0, W, H);
    const g = c.createRadialGradient(cx, cy, R * .2, cx, cy, R * 1.9); g.addColorStop(0, 'rgba(56,189,248,.10)'); g.addColorStop(.5, 'rgba(139,92,246,.06)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    // الموجات الخارجية الخافتة
    c.lineWidth = Math.max(1, W / 900);
    for (let k = 0; k < 14; k++) {
      c.beginPath();
      for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2; const rr = R * (1.12 + k * .018) + Math.sin(a * 5 + t * 1.3 + k * .4) * R * (.05 + e * .07) + Math.sin(a * 9 - t * 2 + k) * R * .02 * (1 + e); const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; i ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.strokeStyle = `rgba(147,197,253,${.05 - k * .003})`; c.stroke();
    }
    // الحلقات المتشابكة
    for (let k = 0; k < this.cols.length; k++) {
      const ph = k * 1.1, n = 3 + (k % 3), amp = R * (.07 + e * .12) * (1 + .3 * Math.sin(t * .7 + k));
      c.beginPath();
      for (let i = 0; i <= 160; i++) { const a = i / 160 * Math.PI * 2; const rr = R + Math.sin(a * n + t * (1 + k * .15) + ph) * amp + Math.cos(a * 2 - t * .8 + ph) * amp * .5; const x = cx + Math.cos(a + t * .1 * (k % 2 ? 1 : -1)) * rr, y = cy + Math.sin(a + t * .1 * (k % 2 ? 1 : -1)) * rr; i ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.shadowColor = this.cols[k]; c.shadowBlur = R * .12; c.strokeStyle = this.cols[k] + '16'; c.lineWidth = R * (.08 + .03 * Math.sin(t * .8 + k)); c.stroke();
      c.shadowBlur = R * .06; c.strokeStyle = this.cols[k] + '70'; c.lineWidth = R * (.008 + .005 * Math.sin(t + k)) + .8; c.stroke();
    }
    c.shadowBlur = 0;
    // لمعة زجاجية
    const sh = c.createRadialGradient(cx - R * .3, cy - R * .4, 0, cx, cy, R * 1.05); sh.addColorStop(0, 'rgba(255,255,255,.06)'); sh.addColorStop(.7, 'rgba(255,255,255,.015)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sh; c.beginPath(); c.arc(cx, cy, R * 1.05, 0, 7); c.fill();
    // جسيمات
    for (const p of this.parts) { p.a += p.s * (1 + e * 3); const rr = R * (1.25 + p.r * .55 + Math.sin(t + p.z * 9) * .05); const x = cx + Math.cos(p.a) * rr, y = cy + Math.sin(p.a) * rr; c.fillStyle = `rgba(200,220,255,${.15 + p.z * .35})`; c.beginPath(); c.arc(x, y, (1 + p.z * 1.6) * (W / 700), 0, 7); c.fill(); }
    c.globalCompositeOperation = 'source-over';
  }
}
const ORB = []; let VORB = null;
if ($('#orb')) { ORB.push(new Orb($('#orb'))); $('#orb').onclick = () => $('#voiceMode').click(); }
if ($('#vorbc')) { VORB = new Orb($('#vorbc')); }

/* ---------- وضع الاستجابة ---------- */
const MODES = [['gemini-2.5-flash-lite', 'فوري', 'أسرع رد وأعلى حد مجاني'], ['gemini-2.5-flash', 'ذكي', 'سريع وذكي، متوازن'], ['gemini-2.5-pro', 'عميق', 'تفكير أعمق للمهام المعقدة']];
function syncMode() { if (!$('#modeChip')) return; const m = MODES.find(x => x[0] === S.settings.model); $('#modeLabel').textContent = m ? m[1] : 'مخصص'; $('#modeChip').classList.toggle('web', !!S.settings.webMode); }
if ($('#modeChip')) $('#modeChip').onclick = e => {
  e.stopPropagation(); const m = $('#modelMenu'); if (!m.hidden) { m.hidden = true; return; }
  const pp = PERSONAS.find(p => p[0] === S.settings.persona) || PERSONAS[0];
  const html = `<div class="mm-h">وضع الاستجابة</div>` + MODES.map(x => `<button data-p="m:${x[0]}" class="${S.settings.model === x[0] ? 'sel' : ''}"><span><b>${x[1]}</b><small>${x[2]}</small></span><span class="ck">${icon('check')}</span></button>`).join('') +
    `<div class="mm-h">أدوات</div><button data-p="web" class="${S.settings.webMode ? 'sel' : ''}"><span style="display:flex;gap:10px;align-items:center">${icon('globe')}<b>البحث في الويب دائماً</b></span><span class="ck">${icon('check')}</span></button>` +
    `<button data-p="persona"><span style="display:flex;gap:10px;align-items:center">${icon('user')}<b>الشخصية: ${pp[1]}</b></span></button>`;
  openMenu(e.currentTarget, html, b => { const p = b.dataset.p; if (p.startsWith('m:')) { S.settings.model = p.slice(2); saveSettings(); syncMode(); toast('الوضع: ' + $('#modeLabel').textContent); } else if (p === 'web') { S.settings.webMode = !S.settings.webMode; saveSettings(); syncMode(); toast(S.settings.webMode ? 'البحث في الويب مفعّل' : 'البحث عند الحاجة فقط'); } else { setTimeout(() => $('#personaBtn').onclick({ stopPropagation() {}, currentTarget: $('#modeChip') }), 0); } });
};

/* ---------- لوحة اليوم ---------- */
function renderToday() {
  if (!$('#today')) return;
  const d = new Date();
  $('#wdDay').textContent = d.toLocaleDateString('ar-SA-u-nu-latn', { weekday: 'long' });
  $('#wdGreg').textContent = d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' });
  try { $('#wdHijri').textContent = d.toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { $('#wdHijri').textContent = ''; }
  const open = S.tasks.filter(t => !t.done);
  $('#wdTasks').textContent = open.length; $('#wdTasksSub').textContent = open[0]?.title || 'لا مهام مفتوحة';
  const next = [...S.reminders].sort((a, b) => a.when - b.when)[0];
  $('#wdRem').textContent = next ? new Date(next.when).toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit' }) : '—';
  $('#wdRemSub').textContent = next?.text || 'لا تذكيرات';
  const w = store.get('wx', null);
  if (w && Date.now() - w.at < 30 * 60e3) paintWx(w); else if (w || S.settings.wxOk) loadWx();
}
function paintWx(w) { $('#wdTemp').textContent = Math.round(w.temp) + '°'; $('#wdSky').textContent = w.sky + (w.place ? ' · ' + w.place : ''); }
async function loadWx() {
  $('#wdSky').textContent = 'جارٍ التحميل…';
  const r = await weather().catch(() => ({ error: 1 }));
  if (r.error) { $('#wdSky').textContent = 'اسمح بالموقع لعرض الطقس'; return; }
  const w = { temp: r.now.temp, sky: r.now.sky, place: '', at: Date.now() }; store.set('wx', w); S.settings.wxOk = true; store.set('settings', S.settings); paintWx(w);
}
if ($('#wdWeather')) $('#wdWeather').onclick = () => { const w = store.get('wx', null); if (w && Date.now() - w.at < 30 * 60e3) send('كيف الطقس اليوم وبكرة في موقعي؟'); else loadWx(); };

/* ---------- التشغيل ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
matchMedia('(prefers-color-scheme: light)').addEventListener('change', syncToggles);
paintIcons(); syncToggles();
S.reminders.forEach(schedule);
S.current = null;
renderMessages(); renderPanel(); setSendState(); syncMode();
if (!S.settings.apiKey && !store.get('freeHint', false)) { store.set('freeHint', true); setTimeout(() => toast('رفيق يعمل مجاناً الآن. أضف مفتاح Gemini المجاني لتفعيل البحث والأدوات', 6000, 'info'), 1200); }
