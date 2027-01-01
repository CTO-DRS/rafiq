/* رفيق — منطق أمان نقي: هروب HTML، روابط آمنة، حاسبة بمحلل، تصنيف موافقة، Markdown.
   بلا DOM وبلا تنفيذ كود من نص، فيعمل في المتصفح ويُختبر في Node كما هو. */
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RafiqSafety = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const unesc = s => String(s).replace(/&lt;|&gt;|&quot;|&#39;|&amp;/g, m => ({ '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' }[m]));

  /* رابط ويب فقط. أي مخطط آخر (javascript: وdata: وغيرهما) يرجع فارغاً فلا يُعرض رابطاً. */
  function safeHttpUrl(u) {
    try {
      const x = new URL(String(u ?? '').trim());
      return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : '';
    } catch { return ''; }
  }
  /* صورة محفوظة: data URI بأنواع صور معروفة وbase64 نظيف فقط. */
  function safeImageSrc(s) {
    const v = String(s ?? '');
    return /^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '';
  }

  /* ---------- موافقة الوكيل ---------- */
  /* المدمر والخارجي والحفظ التلقائي يمر ببطاقة موافقة. القراءة والحساب والوقت لا تمر. */
  function needsApproval(name, a) {
    if (name === 'remember' || name === 'forget' || name === 'open_link') return true;
    if (name === 'complete_task' && a && a.delete) return true;
    return false;
  }
  function approvalInfo(name, a, lookup) {
    a = a || {}; lookup = lookup || {};
    switch (name) {
      case 'remember': return { title: 'حفظ في الذاكرة؟', detail: String(a.fact ?? ''), danger: false };
      case 'forget': return { title: 'حذف من الذاكرة؟', detail: String(lookup.memoryFact ?? a.id ?? ''), danger: true };
      case 'open_link': return { title: 'فتح رابط خارجي؟', detail: String(a.url ?? ''), danger: false };
      case 'complete_task': return { title: 'حذف مهمة؟', detail: String(lookup.taskTitle ?? a.id ?? ''), danger: true };
      default: return { title: 'تنفيذ إجراء؟', detail: name, danger: false };
    }
  }

  /* ---------- حاسبة بمحلل، بلا Function وبلا eval ---------- */
  const FUNCS = {
    sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
    sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, exp: Math.exp
  };
  const CONSTS = { pi: Math.PI, e: Math.E };
  function calculate(input) {
    let s = String(input ?? '')
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/٫/g, '.').replace(/[٬,]/g, '')
      .replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
      .trim();
    if (!s) throw new Error('تعبير فارغ');
    if (s.length > 200) throw new Error('تعبير طويل جداً');
    s = s.replace(/^Math\./i, '').replace(/\bMath\./gi, '');
    let i = 0, depth = 0;
    const peek = () => { while (s[i] === ' ') i++; return s[i]; };
    const eat = ch => { if (peek() === ch) { i++; return true; } return false; };
    function expr() {
      let v = term();
      for (;;) { if (eat('+')) v += term(); else if (eat('-')) v -= term(); else return v; }
    }
    function term() {
      let v = unary();
      for (;;) {
        if (peek() === '*' && s[i + 1] !== '*') { i++; v *= unary(); }
        else if (eat('/')) { const d = unary(); if (d === 0) throw new Error('قسمة على صفر'); v /= d; }
        else if (eat('%')) { const d = unary(); if (d === 0) throw new Error('قسمة على صفر'); v %= d; }
        else if (peek() === '(' || /[a-zA-Z_]/.test(peek() || '')) v *= unary();
        else return v;
      }
    }
    function unary() {
      if (eat('-')) return -unary();
      if (eat('+')) return unary();
      return power();
    }
    function power() {
      const base = primary();
      if (eat('^') || (peek() === '*' && s[i + 1] === '*')) { if (s[i] === '*') i += 2; return Math.pow(base, unary()); }
      return base;
    }
    function primary() {
      const ch = peek();
      if (ch === '(') {
        if (++depth > 32) throw new Error('أقواس متداخلة جداً');
        i++; const v = expr(); depth--;
        if (!eat(')')) throw new Error('قوس غير مغلق');
        return v;
      }
      const num = /^(\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
      if (num) { i += num[0].length; return parseFloat(num[0]); }
      const word = /^[a-zA-Z_]+/.exec(s.slice(i));
      if (word) {
        const w = word[0].toLowerCase(); i += word[0].length;
        if (w in CONSTS) return CONSTS[w];
        if (w in FUNCS) {
          if (!eat('(')) throw new Error('دالة بلا قوس: ' + w);
          if (++depth > 32) throw new Error('أقواس متداخلة جداً');
          const v = expr(); depth--;
          if (!eat(')')) throw new Error('قوس غير مغلق');
          return FUNCS[w](v);
        }
        throw new Error('اسم غير معروف: ' + word[0]);
      }
      throw new Error('تعبير غير صالح');
    }
    const v = expr();
    if (peek() !== undefined) throw new Error('تعبير غير صالح');
    if (typeof v !== 'number' || !isFinite(v)) throw new Error('نتيجة غير صالحة');
    return Math.round(v * 1e12) / 1e12;
  }

  /* ---------- Markdown آمن ----------
     النص كله يُهرب أولاً، فلا يبقى HTML من النموذج أو الويب. الروابط http/https فقط.
     كتل الكود والكود السطري محمية بعناصر نائبة فلا تُنسق داخلها روابط أو عريض. */
  function hlCode(raw, lang) {
    const hash = /^(py|python|bash|sh|shell|yaml|yml|ruby|r)$/i.test(lang || '');
    const re = new RegExp(String.raw`(\/\/[^\n]*|\/\*[\s\S]*?\*\/${hash ? String.raw`|#[^\n]*` : ''})|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\`(?:\\.|[^\`\\])*\`)|\b(\d+(?:\.\d+)?)\b|\b(const|let|var|function|return|if|else|elif|for|while|class|import|from|export|default|async|await|new|def|print|True|False|None|true|false|null|undefined|try|catch|except|finally|in|of|this|self|public|private|static|void|int|string|fun|val)\b`, 'g');
    let out = '', last = 0, m;
    while ((m = re.exec(raw))) { out += esc(raw.slice(last, m.index)); const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : 'k'; out += `<span class="hl-${cls}">${esc(m[0])}</span>`; last = re.lastIndex; }
    return out + esc(raw.slice(last));
  }
  function inline(s) {
    const codes = [];
    let t = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(`<code>${c}</code>`); return `\u0001${codes.length - 1}\u0001`; });
    t = t.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_, label, url) => {
      const safe = safeHttpUrl(unesc(url));
      return safe ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label;
    });
    t = t.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, pre, url) => {
      const trail = /[.,،;:!?]+$/.exec(url);
      const clean = trail ? url.slice(0, -trail[0].length) : url;
      const safe = safeHttpUrl(unesc(clean));
      if (!safe) return pre + url;
      return `${pre}<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(safe)}</a>${trail ? trail[0] : ''}`;
    });
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>');
    return t.replace(/\u0001(\d+)\u0001/g, (_, n) => codes[+n]);
  }
  function md(src, iconFn) {
    const blocks = [];
    const icon = typeof iconFn === 'function' ? iconFn : () => '';
    let s = esc(String(src ?? '').replace(/[\u0000\u0001]/g, '')).replace(/```([\w+-]*)\n?([\s\S]*?)(```|$)/g, (_, l, c) => {
      blocks.push(`<div class="code"><header><span>${esc(l || 'code')}</span><button data-copy>${icon('copy')}نسخ</button></header><pre><code>${hlCode(unesc(c.replace(/\n$/, '')), l)}</code></pre></div>`);
      return `\u0000${blocks.length - 1}\u0000`;
    });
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

  return { esc, unesc, safeHttpUrl, safeImageSrc, needsApproval, approvalInfo, calculate, md };
});
