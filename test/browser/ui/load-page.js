import home from '../../../index.html?raw';
import lesson from '../../../lesson.html?raw';

const pages = { 'index.html': home, 'lesson.html': lesson };

export function loadPage(file, document = globalThis.document) {
  const page = new DOMParser().parseFromString(pages[file], 'text/html');
  document.body.replaceWith(document.importNode(page.body, true));
}

export function createPageWindow() {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  return frame.contentWindow;
}
