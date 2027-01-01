/* رفيق — سلوك الواجهة: شريط سفلي وطي ذكي.
   منطق نقي قابل للاختبار + ربط DOM رقيق، ليصلح قاعدة لتطبيق هاتفي. */
(function (root) {
  'use strict';
  // قرار الطي: لا طي أثناء الكتابة أو مرفق أو انشغال أو تركيز
  function shouldFold(state) {
    return !(state.typing || state.attachments || state.busy || state.focused || state.welcome);
  }
  // الشريط يختفي مع لوحة المفاتيح فقط
  function navVisible(state) { return !state.keyboard; }
  var api = { shouldFold: shouldFold, navVisible: navVisible };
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
      welcome: !document.querySelector('#messages > *'),
      keyboard: window.visualViewport ? (window.innerHeight - window.visualViewport.height > 140) : false
    };
  }
  function fold(on) { document.body.classList.toggle('dock-folded', !!on && shouldFold(state())); }
  function armIdle() {
    clearTimeout(idle);
    idle = setTimeout(function () { fold(true); }, 7000);
  }
  function wake() { fold(false); armIdle(); }

  document.addEventListener('DOMContentLoaded', function () {
    var nav = $('#bottomNav');
    if (!nav) return;
    nav.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      nav.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); x.removeAttribute('aria-current'); });
      b.setAttribute('aria-current', 'page');
      var act = b.dataset.act;
      if (act === 'new') { var n = $('#newChat'); if (n) n.click(); wake(); }
      else if (act === 'settings') { var s = $('#openSettings'); if (s) s.click(); }
      else if (act === 'home') { $('#scroll').scrollTo({ top: 0, behavior: 'smooth' }); wake(); }
      else { // chats / tasks: افتح الجانبي على اللوحة نفسها
        var p = document.querySelector('#sbNav button[data-panel="' + act + '"]');
        if (p) p.click();
        document.querySelector('#app').classList.add('side-open');
      }
    });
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
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () {
      document.body.classList.toggle('nav-hidden', !navVisible(state()));
    });
    armIdle();
  });
})(typeof window !== 'undefined' ? window : globalThis);
