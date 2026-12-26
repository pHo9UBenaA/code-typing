import { expect, it } from 'vitest';
import { mountHome } from '../../../src/ui/home/page.tsx';
import { mountPractice } from '../../../src/ui/practice/page.tsx';
import { loadPage } from './load-page.ts';
import { el, find, required } from './elements.ts';

it.each(['home', 'practice'])('keeps names and instructions for the %s controls', async (page) => {
  if (page === 'home') {
    loadPage('index.html');
    await mountHome(document, '');
  } else {
    loadPage('lesson.html');
    await mountPractice(document, '', '#example-filter');
  }

  // Include closed popovers and inactive sections: their controls must also be named when opened.
  for (const control of document.querySelectorAll('button, label, legend, h1, h2')) {
    expect(
      control.getAttribute('aria-label') || control.textContent.trim(),
      control.outerHTML
    ).toBeTruthy();
  }
  for (const control of document.querySelectorAll('[aria-describedby]')) {
    for (const id of required(control.getAttribute('aria-describedby')).split(' ')) {
      expect(document.getElementById(id)?.textContent.trim(), `${control.id}: ${id}`).toBeTruthy();
    }
  }
  const settings = el('practice-settings');
  expect(find('legend', settings).textContent).toBe('Practice settings');
  const hint = find('.settings-hint', settings).textContent;
  expect(hint).toContain('next time you start practice');
  expect(hint).toContain('Skip comments: JavaScript, TypeScript, Python, Quint.');
  expect(hint).toContain('Skip statement semicolons: JavaScript, TypeScript.');
  if (page === 'home') {
    expect(el('source-title').textContent).toBe('Add a lesson');
    expect(find('#github-controls p').textContent).toContain('contacts GitHub directly');
  } else {
    expect(el('workspace').getAttribute('aria-label')).toBe('Practice workspace');
    expect(el('entry').getAttribute('aria-label')).toBe('Type the highlighted code');
  }
});
