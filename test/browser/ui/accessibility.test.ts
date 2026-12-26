import { expect, it } from 'vitest';
import { mountHome } from '../../../src/ui/home/page.jsx';
import { mountPractice } from '../../../src/ui/practice/page.jsx';
import { loadPage } from './load-page.js';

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
    for (const id of control.getAttribute('aria-describedby').split(' ')) {
      expect(document.getElementById(id)?.textContent.trim(), `${control.id}: ${id}`).toBeTruthy();
    }
  }
  const settings = document.getElementById('practice-settings');
  expect(settings.querySelector('legend').textContent).toBe('Practice settings');
  const hint = settings.querySelector('.settings-hint').textContent;
  expect(hint).toContain('next time you start practice');
  expect(hint).toContain('Skip comments: JavaScript, TypeScript, Python, Quint.');
  expect(hint).toContain('Skip statement semicolons: JavaScript, TypeScript.');
  if (page === 'home') {
    expect(document.getElementById('source-title').textContent).toBe('Add a lesson');
    expect(document.querySelector('#github-controls p').textContent).toContain(
      'contacts GitHub directly'
    );
  } else {
    expect(document.getElementById('workspace').getAttribute('aria-label')).toBe(
      'Practice workspace'
    );
    expect(document.getElementById('entry').getAttribute('aria-label')).toBe(
      'Type the highlighted code'
    );
  }
});
