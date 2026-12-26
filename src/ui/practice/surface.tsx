import { useLayoutEffect, useRef } from 'preact/hooks';
import { newLesson, editLesson, pointIndex } from '../../practice/lesson.js';
import { bindPracticeField, select, selectionOf } from './field.js';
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
    const { highlight, adjacentLine, positionAt } = showSegment(code.current, segment);
    let frame;
    let selection;
    function describeCursor(focus) {
      if (lesson.matched < lesson.length)
        return t('Select the underlined mistake to replace it, or use Backspace.');
      const next = lesson.target[focus];
      if (next === '\t') return t('Insert literal tab');
      if (next === ' ') return t('Type a space.');
      if (next === '\n') return t('Press Enter.');
      return t('Type the highlighted character.');
    }
    function render(force = false) {
      const next = selectionOf(field);
      if (!force && next.anchor === selection?.anchor && next.focus === selection.focus) return;
      const initial = !selection;
      selection = next;
      const focus = pointIndex(lesson, next.focus);
      const cursor = highlight(lesson, { anchor: pointIndex(lesson, next.anchor), focus });
      if (lesson.complete) return;
      const message = describeCursor(focus);
      if (hint.current.textContent !== message) hint.current.textContent = message;
      if (initial) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        cursor.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      );
    }
    render();
    function commit(edit, range = selection, restore = false, forward = false) {
      const now = performance.now();
      const start = Math.min(range.anchor, range.focus);
      let end = Math.max(range.anchor, range.focus);
      if (forward && start === end) {
        if (end === lesson.text.length) edit = '';
        else end += lesson.text.codePointAt(start) > 0xffff ? 2 : 1;
      }
      const previous = lesson;
      lesson = editLesson(previous, edit, now, start, end);
      if (restore) field.value = lesson.text;
      if (lesson === previous) {
        if (restore) select(field, range);
        return;
      }
      const caret = end + lesson.text.length - previous.text.length;
      if (restore) field.setSelectionRange(caret, caret);
      else field.setRangeText(edit ?? '', caret - (edit?.length ?? 0), end, 'end');
      render(true);
      if (lesson.complete) {
        const { inputs, mistakes, corrections, started } = lesson;
        onComplete({ inputs, mistakes, corrections, started }, now);
      }
    }
    function offsetAt(index) {
      return [...lesson.text].slice(0, index).join('').length;
    }
    const unbind = bindPracticeField(field, code.current, {
      commit,
      render,
      pointAt: (x, y) => offsetAt(positionAt(x, y, lesson.length)),
      moveLine(offset, direction, column) {
        const moved = adjacentLine(pointIndex(lesson, offset), direction, column, lesson.length);
        return { column: moved.column, offset: offsetAt(moved.index) };
      },
      preview(text) {
        const cursor = code.current.querySelector('.cursor');
        if (cursor && text) cursor.dataset.preedit = text;
        else if (cursor) delete cursor.dataset.preedit;
      },
    });
    insert.current = () => commit('\t', selectionOf(field));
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
          type="button"
          id="tab"
          hidden={!segment?.target.includes('\t')}
          onClick={() => {
            insert.current();
            if (!entry.current.hidden) entry.current.focus();
          }}
        >
          {t('Insert literal tab')}
        </button>
        <button type="button" id="stop" onClick={onStop}>
          {t('Stop')}
        </button>
      </div>
    </article>
  );
}
