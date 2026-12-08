// Apply the saved theme before CSS loads to avoid a flash of the wrong theme.
(function () {
  try {
    var mode = localStorage.getItem('mana-theme-mode') || 'auto';
    var dark =
      mode === 'dark' ||
      (mode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);

    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0a0f14' : '#f4f6f8');
  } catch (e) {
    /* localStorage may be blocked */
  }
})();
