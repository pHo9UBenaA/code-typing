import { useLayoutEffect, useRef } from 'preact/hooks';
import { newLesson, editLesson } from '../../practice/lesson.js';
import { bindPracticeField, showSegment } from './field.js';

export function PracticeSurface({ segment, finished, t, onComplete, onStop }) {
  const code = useRef(null),
    entry = useRef(null),
    insert = useRef(null);
  useLayoutEffect(() => {
    if (!segment) return;
    const field = entry.current;
    let lesson = newLesson(segment.target);
    const highlight = showSegment(code.current, segment);
    function commit(edit) {
      if (lesson.complete) return;
      const now = performance.now();
      const previous = lesson;
      lesson = editLesson(previous, edit, now);
      const accepted = lesson.typed.join('');
      if (field.value !== accepted) field.value = accepted;
      field.setSelectionRange(accepted.length, accepted.length);
      if (lesson === previous) return;
      highlight(lesson.typed, previous.typed.length);
      if (lesson.complete) onComplete(lesson, now);
    }
    const unbind = bindPracticeField(field, commit, (text) => {
      const cursor = code.current.querySelector('.cursor');
      if (cursor && text) cursor.dataset.preedit = text;
      else if (cursor) delete cursor.dataset.preedit;
    });
    insert.current = commit;
    return unbind;
  }, [segment, onComplete]);
  return (
    <article id="practice" hidden={!segment}>
      <div class="code-surface">
        <pre id="code" ref={code} aria-label={t('Source to type')} dir="ltr" />
        <textarea
          id="entry"
          ref={entry}
          hidden={finished}
          aria-label={t('Type the highlighted code')}
          spellcheck="false"
          autocorrect="off"
          autocapitalize="off"
          autocomplete="off"
          aria-describedby="code hint"
        />
      </div>
      <div id="practice-actions" hidden={finished}>
        <p id="hint">
          {t('Press Enter after a code line. Blank lines and indentation are skipped.')}
        </p>
        <button
          id="tab"
          hidden={!segment?.target.includes('\t')}
          onClick={() => {
            insert.current('\t');
            entry.current.focus();
          }}
        >
          {t('Insert literal tab')}
        </button>
        <button id="stop" onClick={onStop}>
          {t('Stop')}
        </button>
      </div>
    </article>
  );
}
