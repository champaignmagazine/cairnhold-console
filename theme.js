// Applies the reader's theme choice before the page is drawn, so a dark page never flashes light.
// The only thing stored is "light" or "dark"; with nothing stored the page follows the system setting.
(function () {
  try {
    var theme = localStorage.getItem('cairnhold.console.theme');
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  } catch (e) {
    // No storage: follow the system setting.
  }
})();
