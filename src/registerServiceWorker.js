// Registers the service worker placed in /public/sw.js
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(reg => {
      console.log('Service worker registered.', reg);
    }).catch(err => {
      console.warn('Service worker registration failed:', err);
    });
  });
}
