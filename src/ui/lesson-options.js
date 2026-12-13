import { projectSegments } from '../practice/options.js';

async function analyze(text, language) {
  const { loadRanges } = await import('../syntax/load.js');
  return loadRanges(text, language);
}

export function bindLessonOptions(document, { text, language, t, configure }) {
  const el = (id) => document.getElementById(id);
  const full = projectSegments(text, []);
  configure(full);
  if (!language) return;
  el('hint').append(' ', t('Stop to change practice options.'));
  const options = el('practice-options');
  const comments = el('skip-comments');
  const endings = el('skip-terminators');
  const notice = el('options-notice');
  options.hidden = false;
  endings.parentElement.hidden = language === 'python';
  let ranges;
  options.onchange = async () => {
    notice.textContent = '';
    if (!comments.checked && !endings.checked) {
      configure(full);
      return;
    }
    options.disabled = true;
    configure([]);
    notice.textContent = t('Analyzing syntax…');
    try {
      ranges ??= await analyze(text, language);
      const skipped = [
        ...(comments.checked ? ranges.comments : []),
        ...(endings.checked ? ranges.terminators : []),
      ];
      const mode = comments.checked ? (endings.checked ? 'both' : 'comments') : 'terminators';
      const segments = projectSegments(text, skipped);
      configure(segments, mode);
      notice.textContent = segments.some((segment) => segment.target)
        ? ''
        : t('Nothing to type with these options. Change the options to continue.');
    } catch {
      notice.textContent = t(
        'Could not analyze this file. Turn off skipping to practice the full text.'
      );
    } finally {
      options.disabled = false;
    }
  };
}
