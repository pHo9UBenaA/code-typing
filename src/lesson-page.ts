import { mountPractice } from './ui/practice/page.tsx';

window.addEventListener('hashchange', window.location.reload.bind(window.location));
const changes = new BroadcastChannel('code-typing:history-cleared');
const practice = await mountPractice(document, window.location.search, window.location.hash);
if (practice) {
  changes.onmessage = () => {
    void practice.refresh();
  };
  window.addEventListener('pageshow', practice.restore);
  window.addEventListener('pagehide', practice.leave);
}
