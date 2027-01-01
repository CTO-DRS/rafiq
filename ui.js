/* رفيق — سلوك الواجهة: محادثة كاملة وطي بطاقة الكتابة.
   منطق نقي قابل للاختبار + ربط DOM رقيق، ليصلح قاعدة لتطبيق هاتفي. */
(function (root) {
  'use strict';
  // قرار الطي: لا طي أثناء الكتابة أو مرفق أو انشغال أو تركيز
  function shouldFold(state) {
    return !(state.typing || state.attachments || state.busy || state.focused || state.welcome);
  }
  var api = { shouldFold: shouldFold };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.RafiqUI = api;

  var $ = function (s) { return document.querySelector(s); };
  var idle = null;
  function state() {
    var input = $('#input');
    return {
      typing: !!(input && input.value.trim()),
      attachments: !!document.querySelector('#attachPreview > *'),
      busy: document.body.classList.contains('busy'),
      focused: document.activeElement === input,
      welcome: !document.querySelector('#messages > *')
    };
  }
  function fold(on) { document.body.classList.toggle('dock-folded', !!on && shouldFold(state())); }
  function armIdle() {
    clearTimeout(idle);
    idle = setTimeout(function () { fold(true); }, 7000);
  }
  function wake() { fold(false); armIdle(); }

  document.addEventListener('DOMContentLoaded', function () {
    var scroll = $('#scroll'), last = 0;
    if (scroll) scroll.addEventListener('scroll', function () {
      if (Math.abs(scroll.scrollTop - last) > 24) { fold(true); last = scroll.scrollTop; }
      armIdle();
    }, { passive: true });
    ['input', 'focusin', 'pointerdown'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        if (e.target && e.target.id === 'input') wake(); else armIdle();
      }, { passive: true });
    });
    armIdle();
  });
})(typeof window !== 'undefined' ? window : globalThis);
