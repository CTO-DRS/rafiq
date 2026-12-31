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
  settings: store.get('settings', { apiKey: '', model: 'gemini-2.5-flash', customModel: '', userName: '', extraPrompt: '', speak: false }),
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
  { name: 'open_link', description: 'افتح رابطاً للمستخدم في تبويب جديد (خرائط، بحث، موقع، واتساب، بريد).', parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } }
];
const TOOL_LABEL = { web_search: '🔎 يبحث', get_datetime: '🕒 الوقت', calculate: '🧮 يحسب', remember: '🧠 حفظ في الذاكرة', forget: '🧠 حذف من الذاكرة', add_task: '✅ مهمة جديدة', list_tasks: '✅ المهام', complete_task: '✅ تحديث مهمة', set_reminder: '⏰ تذكير', list_reminders: '⏰ التذكيرات', save_note: '📝 ملاحظة', search_notes: '📝 الملاحظات', open_link: '🔗 فتح رابط' };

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
    case 'open_link': { if (!/^(https?:|mailto:|tel:|whatsapp:)/.test(a.url)) return { error: 'رابط غير مسموح' }; window.open(a.url, '_blank', 'noopener'); return { opened: a.url }; }
  }
  return { error: 'أداة غير معروفة' };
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
  if ('Notification' in window && Notification.permission === 'granted') show(); else alert('⏰ ' + r.text);
}
function schedule(r) { const ms = r.when - Date.now(); if (ms <= 0) return fire(r); setTimeout(() => fire(r), Math.min(ms, 2147000000)); }

/* ---------- تعليمات النظام ---------- */
function systemPrompt() {
  const mem = S.memory.map(m => `- [${m.id}] ${m.fact}`).join('\n') || 'لا شيء بعد.';
  const tasks = S.tasks.filter(t => !t.done).slice(0, 15).map(t => `- [${t.id}] ${t.title}${t.due ? ' (' + t.due + ')' : ''}`).join('\n') || 'لا توجد.';
  return `أنت "رفيق"، مساعد ذكي شخصي ووكيل ينفّذ المهام. تتحدث العربية بطلاقة وتفهم اللهجات الخليجية، وترد بلغة المستخدم.
أسلوبك: دافئ، مختصر، تبدأ بالجواب مباشرة، وتستخدم تنسيق Markdown عند الحاجة.
قواعد:
- استخدم web_search لأي معلومة حديثة أو غير مؤكدة، واذكر المصادر باختصار.
- إذا ذكر المستخدم شيئاً عن نفسه يستحق التذكر، احفظه بـ remember دون أن تسأل.
- نفّذ الطلبات بالأدوات مباشرة (مهام، تذكيرات، ملاحظات، حسابات) ثم أكّد باختصار.
- لا تخترع حقائق. إذا لم تعرف فقل ذلك أو ابحث.
الوقت الآن: ${new Date().toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'full', timeStyle: 'short' })} (${Intl.DateTimeFormat().resolvedOptions().timeZone}).
${S.settings.userName ? 'اسم المستخدم: ' + S.settings.userName : ''}
ما تعرفه عن المستخدم:
${mem}
مهامه المفتوحة:
${tasks}
${S.settings.extraPrompt ? 'تعليمات المستخدم الإضافية: ' + S.settings.extraPrompt : ''}`;
}

/* ---------- الاتصال بـ Gemini مع تدفق الرد وحلقة الوكيل ---------- */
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

async function send(text) {
  if (S.busy) return;
  if (!S.settings.apiKey) { openSettings(); return; }
  if (!text.trim() && !S.attachments.length) return;
  if (!S.current) newChat();
  const chat = S.current;
  const userParts = [];
  for (const a of S.attachments) userParts.push({ inlineData: { mimeType: a.mime, data: a.data } });
  if (text.trim()) userParts.push({ text });
  chat.contents.push({ role: 'user', parts: userParts });
  chat.view.push({ role: 'user', text, images: S.attachments.filter(a => a.mime.startsWith('image/')).map(a => `data:${a.mime};base64,${a.data}`), files: S.attachments.filter(a => !a.mime.startsWith('image/')).map(a => a.name) });
  if (chat.title === 'محادثة جديدة' && text) chat.title = text.slice(0, 40);
  S.attachments = []; renderAttach();
  renderMessages(); persistChat();

  S.busy = true; S.abort = new AbortController(); setSendState();
  const view = { role: 'bot', text: '', tools: [], sources: [] };
  chat.view.push(view);
  const el = addBot(view, true);
  const ctx = { sources: view.sources };
  try {
    for (let step = 0; step < 8; step++) {
      const parts = await streamTurn(chat.contents, t => { view.text += t; paintBot(el, view, true); });
      chat.contents.push({ role: 'model', parts: parts.length ? parts : [{ text: '' }] });
      const calls = parts.filter(p => p.functionCall);
      if (!calls.length) break;
      const responses = [];
      for (const c of calls) {
        const { name, args } = c.functionCall;
        view.tools.push(TOOL_LABEL[name] || name); paintBot(el, view, true);
        let res; try { res = await runTool(name, args || {}, ctx); } catch (e) { res = { error: e.message }; }
        responses.push({ functionResponse: { name, response: res } });
      }
      chat.contents.push({ role: 'user', parts: responses });
      if (view.text) view.text += '\n\n';
    }
  } catch (e) {
    if (e.name !== 'AbortError') view.error = friendlyError(e.message);
  }
  S.busy = false; S.abort = null; setSendState();
  paintBot(el, view, false); persistChat();
  if (S.settings.speak && view.text) speak(view.text);
}

function friendlyError(m) {
  if (/API key not valid|API_KEY_INVALID/i.test(m)) return 'مفتاح Gemini غير صحيح. افتح الإعدادات وتأكد منه.';
  if (/quota|RESOURCE_EXHAUSTED|429/i.test(m)) return 'وصلت للحد المجاني المؤقت. انتظر دقيقة أو جرّب نموذج Flash-Lite.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'لا يوجد اتصال بالإنترنت.';
  return 'حدث خطأ: ' + m;
}

/* ---------- المحادثات ---------- */
function newChat() {
  S.current = { id: uid(), title: 'محادثة جديدة', contents: [], view: [], at: Date.now() };
  S.chats.unshift(S.current); persistChat(); renderMessages(); renderPanel(); closeSide();
}
function persistChat() {
  if (S.current) { S.current.at = Date.now(); }
  // نحذف بيانات الصور الثقيلة من السجل المحفوظ للحفاظ على المساحة
  const slim = S.chats.slice(0, 100).map(c => ({ ...c, contents: c.contents.map(m => ({ ...m, parts: m.parts.map(p => p.inlineData ? { text: '[مرفق]' } : p) })), view: c.view.map(v => ({ ...v, images: (v.images || []).map(i => i.length > 400000 ? '' : i) })) }));
  try { store.set('chats', slim); } catch { store.set('chats', slim.slice(0, 20)); }
  $('#chatTitle').textContent = S.current?.title || 'محادثة جديدة';
  if (S.panel === 'chats') renderPanel();
}
function openChat(id) { S.current = S.chats.find(c => c.id === id); renderMessages(); renderPanel(); closeSide(); }

/* ---------- العرض ---------- */
function esc(s) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function md(src) {
  const blocks = []; let s = esc(src).replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, c) => { blocks.push(`<pre><code>${c}</code></pre>`); return `\u0000${blocks.length - 1}\u0000`; });
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  const lines = s.split('\n'), out = []; let list = null, table = [];
  const flushT = () => { if (table.length) { const rows = table.filter(r => !/^\|?\s*:?-+/.test(r)); out.push('<table>' + rows.map((r, i) => '<tr>' + r.replace(/^\||\|$/g, '').split('|').map(c => i ? `<td>${c.trim()}</td>` : `<th>${c.trim()}</th>`).join('') + '</tr>').join('') + '</table>'); table = []; } };
  for (const ln of lines) {
    if (/^\s*\|.*\|\s*$/.test(ln)) { table.push(ln.trim()); continue; } else flushT();
    let m;
    if ((m = ln.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { if (list) out.push(`</${list}>`); out.push('<ul>'); list = 'ul'; } out.push(`<li>${m[1]}</li>`); continue; }
    if ((m = ln.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { if (list) out.push(`</${list}>`); out.push('<ol>'); list = 'ol'; } out.push(`<li>${m[1]}</li>`); continue; }
    if (list) { out.push(`</${list}>`); list = null; }
    if ((m = ln.match(/^(#{1,3})\s+(.*)/))) { out.push(`<h${m[1].length + 1}>${m[2]}</h${m[1].length + 1}>`); continue; }
    if (ln.trim()) out.push(`<p>${ln}</p>`);
  }
  flushT(); if (list) out.push(`</${list}>`);
  return out.join('').replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
}
function renderMessages() {
  const box = $('#messages'); box.innerHTML = '';
  const v = S.current?.view || [];
  $('#welcome').classList.toggle('hidden', v.length > 0);
  $('#chatTitle').textContent = S.current?.title || 'محادثة جديدة';
  for (const m of v) {
    if (m.role === 'user') {
      const d = document.createElement('div'); d.className = 'msg user'; d.textContent = m.text;
      (m.images || []).filter(Boolean).forEach(src => { const i = new Image(); i.src = src; i.className = 'att'; d.appendChild(i); });
      (m.files || []).forEach(f => { const s = document.createElement('div'); s.className = 'tool'; s.textContent = '📄 ' + f; d.appendChild(s); });
      box.appendChild(d);
    } else addBot(m, false);
  }
  box.scrollTop = box.scrollHeight;
}
function addBot(view, live) { const d = document.createElement('div'); d.className = 'msg bot'; $('#messages').appendChild(d); $('#welcome').classList.add('hidden'); paintBot(d, view, live); return d; }
function paintBot(d, v, live) {
  const tools = v.tools?.length ? v.tools.map(t => `<span class="tool">${t}</span>`).join(' ') : '';
  const src = v.sources?.length ? `<div class="sources">${[...new Map(v.sources.map(s => [s.url, s])).values()].slice(0, 6).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || 'مصدر')}</a>`).join('')}</div>` : '';
  const body = v.text ? md(v.text) : (live ? '<div class="typing"><i></i><i></i><i></i></div>' : '');
  const err = v.error ? `<div class="err">${esc(v.error)}</div>` : '';
  const act = !live && v.text ? `<div class="actions"><button data-a="copy" title="نسخ">📋</button><button data-a="speak" title="استمع">🔊</button></div>` : '';
  d.innerHTML = `${tools}<div class="body">${body}</div>${src}${err}${act}`;
  d.querySelectorAll('.actions button').forEach(b => b.onclick = () => b.dataset.a === 'copy' ? navigator.clipboard.writeText(v.text) : speak(v.text));
  const box = $('#messages'); if (box.scrollHeight - box.scrollTop - box.clientHeight < 200) box.scrollTop = box.scrollHeight;
}
function setSendState() { const b = $('#sendBtn'); b.textContent = S.busy ? '■' : '➤'; b.classList.toggle('stop', S.busy); }

function renderPanel() {
  const p = $('#panel'); document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.panel === S.panel));
  const fmt = t => new Date(t).toLocaleDateString('ar-SA-u-nu-latn', { month: 'short', day: 'numeric' });
  let h = '';
  if (S.panel === 'chats') {
    h = S.chats.length ? S.chats.map(c => `<div class="item ${c === S.current ? 'active' : ''}" data-open="${c.id}"><span class="grow">${esc(c.title)}</span><span class="sub">${fmt(c.at)}</span><button class="x" data-delchat="${c.id}">✕</button></div>`).join('') : '<div class="empty">لا توجد محادثات بعد</div>';
  } else if (S.panel === 'tasks') {
    h = `<form class="addrow" data-add="task"><input placeholder="مهمة جديدة…"><button class="ghost">＋</button></form>` + (S.tasks.length ? S.tasks.map(t => `<div class="item ${t.done ? 'done' : ''}"><input type="checkbox" data-toggle="${t.id}" ${t.done ? 'checked' : ''}><span class="grow">${esc(t.title)}${t.due ? `<div class="sub">${esc(t.due)}</div>` : ''}</span><button class="x" data-deltask="${t.id}">✕</button></div>`).join('') : '<div class="empty">لا مهام. قل لرفيق: أضف مهمة…</div>')
      + (S.reminders.length ? '<div class="sub" style="margin-top:10px">⏰ التذكيرات القادمة</div>' + S.reminders.map(r => `<div class="item"><span class="grow">${esc(r.text)}<div class="sub">${new Date(r.when).toLocaleString('ar-SA-u-nu-latn')}</div></span><button class="x" data-delrem="${r.id}">✕</button></div>`).join('') : '');
  } else if (S.panel === 'notes') {
    h = S.notes.length ? S.notes.map(n => `<details class="item" style="display:block"><summary class="grow">📝 ${esc(n.title)}</summary><div class="body" style="white-space:pre-wrap;font-size:14px;margin-top:6px">${esc(n.content)}</div><button class="x" data-delnote="${n.id}">حذف</button></details>`).join('') : '<div class="empty">لا ملاحظات. قل لرفيق: احفظ ملاحظة…</div>';
  } else {
    h = `<form class="addrow" data-add="mem"><input placeholder="معلومة يتذكّرها رفيق…"><button class="ghost">＋</button></form>` + (S.memory.length ? S.memory.map(m => `<div class="item"><span class="grow" style="white-space:normal">🧠 ${esc(m.fact)}</span><button class="x" data-delmem="${m.id}">✕</button></div>`).join('') : '<div class="empty">رفيق يحفظ هنا ما يعرفه عنك تلقائياً.</div>');
  }
  p.innerHTML = h;
}
$('#panel').addEventListener('click', e => {
  const t = e.target, d = t.dataset;
  if (d.delchat) { e.stopPropagation(); S.chats = S.chats.filter(c => c.id !== d.delchat); if (S.current?.id === d.delchat) { S.current = null; renderMessages(); } persistChat(); renderPanel(); return; }
  if (d.deltask) { S.tasks = S.tasks.filter(x => x.id !== d.deltask); save('tasks'); }
  if (d.toggle) { const x = S.tasks.find(x => x.id === d.toggle); x.done = t.checked; save('tasks'); }
  if (d.delrem) { S.reminders = S.reminders.filter(x => x.id !== d.delrem); save('reminders'); }
  if (d.delnote) { S.notes = S.notes.filter(x => x.id !== d.delnote); save('notes'); }
  if (d.delmem) { S.memory = S.memory.filter(x => x.id !== d.delmem); save('memory'); }
  const open = t.closest('[data-open]'); if (open) return openChat(open.dataset.open);
  if (d.deltask || d.toggle || d.delrem || d.delnote || d.delmem) renderPanel();
});
$('#panel').addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, v = f.querySelector('input').value.trim(); if (!v) return;
  if (f.dataset.add === 'task') { S.tasks.unshift({ id: uid(), title: v, due: '', done: false, at: Date.now() }); save('tasks'); }
  else { S.memory.push({ id: uid(), fact: v, at: Date.now() }); save('memory'); }
  renderPanel();
});
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { S.panel = b.dataset.panel; renderPanel(); });

/* ---------- المرفقات ---------- */
$('#fileInput').onchange = async e => {
  for (const f of e.target.files) {
    if (f.size > 15e6) { alert('الملف كبير جداً (الحد 15MB)'); continue; }
    const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(f); });
    S.attachments.push({ name: f.name, mime: f.type || 'text/plain', data });
  }
  e.target.value = ''; renderAttach();
};
function renderAttach() {
  $('#attachPreview').innerHTML = S.attachments.map((a, i) => `<div class="a">${a.mime.startsWith('image/') ? `<img src="data:${a.mime};base64,${a.data}">` : '📄 ' + esc(a.name)}<button type="button" class="x" data-rm="${i}" style="background:none;border:0">✕</button></div>`).join('');
}
$('#attachPreview').onclick = e => { if (e.target.dataset.rm) { S.attachments.splice(+e.target.dataset.rm, 1); renderAttach(); } };

/* ---------- الصوت ---------- */
function speak(t) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(t.replace(/[#*`|>\[\]()]/g, '').replace(/https?:\S+/g, ''));
  u.lang = /[\u0600-\u06FF]/.test(t) ? 'ar-SA' : 'en-US';
  const v = speechSynthesis.getVoices().find(v => v.lang.startsWith(u.lang.slice(0, 2))); if (v) u.voice = v;
  speechSynthesis.speak(u);
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
$('#micBtn').onclick = () => {
  if (!SR) return alert('التعرّف على الصوت غير مدعوم في هذا المتصفح. جرّب Chrome أو Safari.');
  if (rec) { rec.stop(); return; }
  rec = new SR(); rec.lang = 'ar-SA'; rec.interimResults = true; rec.continuous = false;
  const base = $('#input').value;
  rec.onresult = e => { $('#input').value = base + [...e.results].map(r => r[0].transcript).join(''); autoGrow(); };
  rec.onend = () => { $('#micBtn').classList.remove('rec'); rec = null; if ($('#input').value.trim()) submit(); };
  rec.onerror = () => { $('#micBtn').classList.remove('rec'); rec = null; };
  rec.start(); $('#micBtn').classList.add('rec');
};
$('#speakToggle').onclick = () => { S.settings.speak = !S.settings.speak; store.set('settings', S.settings); $('#speakToggle').classList.toggle('on', S.settings.speak); if (!S.settings.speak) speechSynthesis?.cancel(); };

/* ---------- الإدخال ---------- */
const input = $('#input');
function autoGrow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 180) + 'px'; }
input.addEventListener('input', autoGrow);
input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover)').matches) { e.preventDefault(); submit(); } });
function submit() { if (S.busy) { S.abort?.abort(); return; } const t = input.value; input.value = ''; autoGrow(); send(t); }
$('#composer').onsubmit = e => { e.preventDefault(); submit(); };
document.querySelectorAll('.chips button').forEach(b => b.onclick = () => send(b.textContent));

/* ---------- الشريط الجانبي ---------- */
const closeSide = () => $('#app').classList.remove('side-open');
$('#openSide').onclick = () => $('#app').classList.add('side-open');
$('#closeSide').onclick = closeSide; $('#scrim').onclick = closeSide;
$('#newChat').onclick = () => { S.current = null; newChat(); };

/* ---------- الإعدادات والبيانات ---------- */
function openSettings() {
  const s = S.settings;
  $('#apiKey').value = s.apiKey; $('#model').value = s.model; $('#customModel').value = s.customModel; $('#customModel').hidden = s.model !== 'custom';
  $('#userName').value = s.userName; $('#extraPrompt').value = s.extraPrompt; $('#settings').showModal(); closeSide();
}
$('#model').onchange = () => $('#customModel').hidden = $('#model').value !== 'custom';
$('#openSettings').onclick = openSettings;
$('#settings').addEventListener('close', () => {
  if ($('#settings').returnValue !== 'save') return;
  Object.assign(S.settings, { apiKey: $('#apiKey').value.trim(), model: $('#model').value, customModel: $('#customModel').value.trim(), userName: $('#userName').value.trim(), extraPrompt: $('#extraPrompt').value.trim() });
  store.set('settings', S.settings);
});
$('#exportData').onclick = () => {
  const data = { chats: S.chats, tasks: S.tasks, notes: S.notes, memory: S.memory, reminders: S.reminders };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })); a.download = 'rafiq-backup.json'; a.click();
};
$('#importData').onchange = async e => {
  try { const d = JSON.parse(await e.target.files[0].text()); for (const k of ['chats', 'tasks', 'notes', 'memory', 'reminders']) if (Array.isArray(d[k])) { S[k] = d[k]; save(k); } location.reload(); } catch { alert('ملف غير صالح'); }
};
$('#wipeData').onclick = () => { if (confirm('مسح كل المحادثات والمهام والملاحظات والذاكرة؟')) { Object.keys(localStorage).filter(k => k.startsWith('rafiq.') && k !== 'rafiq.settings').forEach(k => localStorage.removeItem(k)); location.reload(); } };

/* ---------- التشغيل ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
S.reminders.forEach(schedule);
$('#speakToggle').classList.toggle('on', S.settings.speak);
S.current = S.chats[0] && S.chats[0].view.length ? S.chats[0] : null;
renderMessages(); renderPanel();
if (!S.settings.apiKey) setTimeout(openSettings, 400);
