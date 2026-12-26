import { SourceError } from '../../practice/source.js';
import { createGitHubImporter, parseGitHubLink, RateLimitError } from '../../data/github.js';
import { SectionHeading } from '../shared/section-heading.jsx';
import { GitHubTree, TreeWarning } from './github-tree.jsx';
import { readSource } from '../../data/local-file.js';
import { usePickerView } from './use-picker-view.js';
import { useLayoutEffect, useMemo } from 'preact/hooks';

export function createPicker({ document, page, register, refresh }) {
  const { language, t } = page;
  const openGitHub = createGitHubImporter();
  const picker = {
    busy: null,
    loading: false,
    entries: [],
    notice: '',
    location: '',
    parent: '',
    selected: new Set(),
  };
  function message(error, fallback) {
    return t(
      error instanceof SourceError ? error.message : fallback,
      error instanceof RateLimitError
        ? { time: new Date(error.retryAt).toLocaleString(language) }
        : {}
    );
  }
  async function select(kind, load) {
    if (picker.busy) return;
    const focus = document.activeElement;
    const controls = document.getElementById('github-controls');
    picker.busy = kind;
    picker.notice = '';
    picker.redraw();
    const timer = setTimeout(() => {
      picker.loading = true;
      picker.redraw();
    }, 700);
    try {
      await load();
    } catch (error) {
      picker.notice = message(error, 'Could not open this file.');
    } finally {
      clearTimeout(timer);
      picker.busy = null;
      picker.loading = false;
      if (controls.contains(focus) || focus?.id === 'source') picker.restoreFocus = focus;
      picker.redraw();
    }
  }
  async function saveOne(source) {
    const created = await register(source);
    picker.notice = t(created ? 'Lesson saved: {name}' : 'Already in your lessons: {name}', {
      name: source.name,
    });
    await refresh();
  }
  async function saveSelected() {
    const files = [...picker.selected];
    if (files.length === 1) {
      await saveOne(await files[0].load());
      picker.selected = new Set();
      return;
    }
    let created = 0;
    let processed = 0;
    try {
      for (const file of files) {
        // oxlint-disable-next-line react-doctor/async-await-in-loop -- Stop at the first failed import without fetching later files.
        if (await register(await file.load())) created++;
        processed++;
      }
      picker.notice = t('Lessons added: {created}. Already saved: {existing}.', {
        created,
        existing: processed - created,
      });
    } catch (error) {
      const reason = message(error, 'Could not open this file.');
      picker.notice = t('Stopped at {path}. {reason} Files processed: {count}.', {
        path: parseGitHubLink(files[processed].url).path.join('/'),
        reason,
        count: processed,
      });
    } finally {
      if (processed) {
        picker.selected = new Set(files.slice(processed));
        await refresh();
      }
    }
  }
  return Object.assign(picker, {
    choose(event) {
      const input = event.currentTarget;
      const file = input.files[0];
      input.value = '';
      if (file)
        return select('file', async () =>
          saveOne({ name: file.name, text: await readSource(file) })
        );
    },
    browse(url, action = 'open') {
      return select(action, async () => {
        const source = await openGitHub(url);
        if (source.type === 'file') return saveOne(source);
        const { owner, repo, sha, path } = parseGitHubLink(source.permalink);
        picker.location = `${[owner, repo, ...path].join('/')} · ${sha.slice(0, 7)}`;
        picker.parent = path.length
          ? source.permalink.slice(0, source.permalink.lastIndexOf('/'))
          : '';
        picker.entries = source.entries;
        picker.warning = source.lazy;
        picker.selected.clear();
        if (!picker.entries.length) picker.notice = t('No selectable entries in this directory.');
      });
    },
    add() {
      return select('select', saveSelected);
    },
    check(file, checked) {
      if (checked) picker.selected.add(file);
      else picker.selected.delete(file);
      if (picker.notice) {
        picker.notice = '';
        picker.updateNotice();
      }
      picker.updateSelection();
    },
    async toggle(folder, expanded = !folder.expanded) {
      folder.expanded = expanded;
      if (!folder.expanded || folder.children || folder.loading) return folder.redraw();
      folder.loading = true;
      folder.error = '';
      folder.redraw();
      try {
        folder.children = await folder.load();
      } catch (error) {
        folder.error = message(error, 'Could not load this directory.');
      } finally {
        folder.loading = false;
        folder.redraw?.();
      }
    },
    dismiss() {
      picker.warning = false;
      picker.updateWarning();
      document.getElementById('github-open').focus({ preventScroll: true });
    },
    resetDirectory() {
      if (!picker.location) return;
      picker.location = '';
      picker.parent = '';
      picker.warning = false;
      picker.entries = [];
      picker.selected.clear();
      picker.notice = '';
      picker.redraw();
    },
  });
}

function Selection({ picker, t, busyLabel }) {
  usePickerView(picker, 'updateSelection');
  return (
    <>
      <span aria-live="polite">
        {t('Files selected: {count}', { count: picker.selected.size })}
      </span>
      <button
        type="button"
        id="github-select"
        disabled={!picker.selected.size}
        aria-label={busyLabel}
        onClick={picker.add}
      >
        {t('Add lessons')}
      </button>
    </>
  );
}

function Notice({ picker }) {
  usePickerView(picker, 'updateNotice');
  return (
    <p id="notice" role="status">
      {picker.notice}
    </p>
  );
}

export function SourcePicker({ picker, t }) {
  usePickerView(picker);
  useLayoutEffect(() => {
    const focus = picker.restoreFocus;
    if (!focus) return;
    picker.restoreFocus = null;
    const document = focus.ownerDocument;
    if (document.activeElement !== document.body) return;
    const target =
      focus.disabled || focus.hidden
        ? document.querySelector(
            '#github-directory input:enabled, #github-directory button[aria-expanded]'
          )
        : focus;
    (target ?? document.getElementById('github-open')).focus({ preventScroll: true });
  });
  // Native checkboxes toggle themselves. Only a new listing or an import that
  // clears selections needs to reconcile the entire visible tree.
  const { entries, selected } = picker;
  const tree = useMemo(
    () => <GitHubTree picker={picker} t={t} entries={entries} selected={selected} />,
    [picker, t, entries, selected]
  );
  const busyLabel = (kind) => (picker.loading && picker.busy === kind ? t('Loading…') : undefined);
  return (
    <section id="create" aria-labelledby="source-title">
      <SectionHeading id="source-title" caption={t('02 / SOURCES')} focusTarget>
        {t('Add a lesson')}
      </SectionHeading>
      <p>{t('The file name and code are saved in this browser so you can practice again.')}</p>
      <fieldset>
        <legend>{t('Local file')}</legend>
        <p id="file-hint">{t('Choose a UTF-8 source file (up to 1 MiB).')}</p>
        <label class="file-picker">
          <span>{busyLabel('file') ?? t('Choose file')}</span>
          <input
            id="source"
            type="file"
            aria-describedby="file-hint"
            disabled={!!picker.busy}
            onChange={picker.choose}
          />
        </label>
      </fieldset>
      <fieldset
        id="github-controls"
        disabled={!!picker.busy}
        aria-busy={picker.busy && picker.busy !== 'file' ? 'true' : undefined}
      >
        <legend>{t('Public GitHub source')}</legend>
        <p>{t('Your browser contacts GitHub directly. Only selected files are downloaded.')}</p>
        <form
          id="github-form"
          onSubmit={(e) => {
            e.preventDefault();
            picker.browse(e.currentTarget.querySelector('input').value);
          }}
        >
          <label for="github-url">{t('Repository URL or commit permalink')}</label>
          <input
            type="url"
            id="github-url"
            required
            placeholder="https://github.com/owner/repo"
            autocomplete="off"
            spellcheck="false"
            onInput={picker.resetDirectory}
          />
          <button type="submit" id="github-open" aria-label={busyLabel('open')}>
            {t('Open GitHub URL')}
          </button>
        </form>
        <p id="github-location" hidden={!picker.location}>
          {picker.location}
          <button
            type="button"
            id="github-parent"
            hidden={!picker.parent}
            aria-label={busyLabel('parent')}
            onClick={() => picker.browse(picker.parent, 'parent')}
          >
            {t('Parent directory')}
          </button>
        </p>
        {picker.warning && <TreeWarning picker={picker} t={t} />}
        <div id="github-directory" hidden={!picker.entries.length}>
          {tree}
          <Selection picker={picker} t={t} busyLabel={busyLabel('select')} />
        </div>
      </fieldset>
      <Notice picker={picker} />
    </section>
  );
}
