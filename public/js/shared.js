(() => {
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }
  function formatPoints(value) {
    return new Intl.NumberFormat('de-DE').format(value);
  }
  window.QuizUI = { escapeHtml, formatPoints };
})();
