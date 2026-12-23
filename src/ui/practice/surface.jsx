import { useLayoutEffect, useRef } from 'preact/hooks';
import { newLesson, editLesson, typedText } from '../../practice/lesson.js';
import { bindPracticeField } from './field.js';
import { showSegment } from './highlight.js';

export function PracticeSurface({ segment, finished, t, onComplete, onStop }) {
  const code = useRef(null),
    entry = useRef(null),
    insert = useRef(null),
    hint = useRef(null);
  useLayoutEffect(() => {
    if (!segment || finished) return;
    const field = entry.current;
    let lesson = newLesson(segment.target);
    const highlight = showSegment(code.current, segment, lesson);
    let frame;
    function describeCursor() {
      const next = lesson.target[lesson.length];
      if (next === undefined) return t('Use Backspace to correct the text from the end.');
      if (next === '\t') return t('Insert literal tab');
      if (next === ' ') return t('Type a space.');
      if (next === '\n') return t('Press Enter.');
      return t('Type the highlighted character.');
    }
    hint.current.textContent = describeCursor();
    function commit(edit, restore = false) {
      const now = performance.now();
      const previous = lesson;
      lesson = editLesson(previous, edit, now);
      if (restore) field.value = typedText(lesson);
      else if (lesson !== previous) {
        const start = Math.min(lesson.utf16Length, previous.utf16Length);
        field.setRangeText(edit ?? '', start, previous.utf16Length, 'end');
      }
      field.setSelectionRange(lesson.utf16Length, lesson.utf16Length);
      if (lesson === previous) return;
      const cursor = highlight(previous, lesson, edit);
      if (lesson.complete) {
        const { inputs, mistakes, corrections, started } = lesson;
        onComplete({ inputs, mistakes, corrections, started }, now);
        return;
      }
      const message = describeCursor();
      if (hint.current.textContent !== message) hint.current.textContent = message;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        cursor.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      );
    }
    const unbind = bindPracticeField(field, commit, (text) => {
      const cursor = code.current.querySelector('.cursor');
      if (cursor && text) cursor.dataset.preedit = text;
      else if (cursor) delete cursor.dataset.preedit;
    });
    insert.current = commit;
    return () => {
      cancelAnimationFrame(frame);
      unbind();
      insert.current = null;
      field.value = '';
    };
  }, [segment, finished, onComplete, t]);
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
        <p id="hint" ref={hint} role="status" />
        <button
          id="tab"
          hidden={!segment?.target.includes('\t')}
          onClick={() => {
            insert.current('\t');
            if (!entry.current.hidden) entry.current.focus();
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
