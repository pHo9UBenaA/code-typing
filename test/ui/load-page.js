import { readFileSync } from 'node:fs';

export function loadPage(file, document = globalThis.document) {
  const page = document.createElement('html');
  page.innerHTML = readFileSync(file, 'utf8');
  document.body.replaceWith(page.querySelector('body'));
}
