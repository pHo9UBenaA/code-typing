import { SourceError } from '../../practice/source.js';
import { createGitHubImporter, RateLimitError } from '../../data/github.js';
import { SectionHeading } from '../shared/section-heading.jsx';
import { readSource } from '../../data/local-file.js';

export function createPicker({ document, page, register, redraw }) {
  const { language, t } = page;
  const openGitHub = createGitHubImporter();
  const picker = { busy: null, loading: false, entries: [], notice: '', location: '', parent: '' };
  async function select(kind, load) {
    if (picker.busy) return;
    const focus = document.activeElement;
    const controls = document.getElementById('github-controls');
    picker.busy = kind;
    picker.notice = '';
    redraw();
    const timer = setTimeout(() => {
      picker.loading = true;
      redraw();
    }, 700);
    try {
      await load();
    } catch (error) {
      picker.notice = t(
        error instanceof SourceError ? error.message : 'Could not open this file.',
        error instanceof RateLimitError
          ? { time: new Date(error.retryAt).toLocaleString(language) }
          : {}
      );
    } finally {
      clearTimeout(timer);
      picker.busy = null;
      picker.loading = false;
      redraw();
      if (
        (controls.contains(focus) || focus?.id === 'source') &&
        document.activeElement === document.body
      ) {
        const target = focus.closest('[hidden]') ? document.getElementById('github-open') : focus;
        target.focus({ preventScroll: true });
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
          register({ name: file.name, text: await readSource(file) })
        );
    },
    browse(kind, url) {
      return select(kind, async () => {
        const source = await openGitHub(url);
        if (source.type === 'file') return register(source);
        const [, owner, repo, , revision, ...path] = new URL(source.permalink).pathname.split('/');
        picker.location = `${[owner, repo, ...path.map(decodeURIComponent)].join('/')} · ${revision.slice(0, 7)}`;
        picker.parent = path.length
          ? source.permalink.slice(0, source.permalink.lastIndexOf('/'))
          : '';
        picker.entries = source.entries;
        if (!picker.entries.length) picker.notice = t('No selectable entries in this directory.');
      });
    },
    resetDirectory() {
      if (!picker.location) return;
      picker.location = '';
      picker.parent = '';
      picker.entries = [];
      redraw();
    },
  });
}

export function SourcePicker({ picker, t }) {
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
        <p>{t('Your browser contacts GitHub directly. Only the selected file is downloaded.')}</p>
        <form
          id="github-form"
          onSubmit={(e) => {
            e.preventDefault();
            picker.browse('open', e.currentTarget.querySelector('input').value);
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
          <button id="github-open" aria-label={busyLabel('open')}>
            {t('Open GitHub URL')}
          </button>
        </form>
        <p id="github-location" hidden={!picker.location}>
          {picker.location}
        </p>
        <button
          id="github-parent"
          hidden={!picker.parent}
          aria-label={busyLabel('parent')}
          onClick={() => picker.browse('parent', picker.parent)}
        >
          {t('Parent directory')}
        </button>
        <div id="github-directory" hidden={!picker.entries.length}>
          <label for="github-entries">{t('Files and directories')}</label>
          <select id="github-entries">
            {picker.entries.map((entry) => (
              <option key={entry.url} value={entry.url}>
                {entry.name}
              </option>
            ))}
          </select>
          <button
            id="github-select"
            aria-label={busyLabel('select')}
            onClick={(e) =>
              picker.browse(
                'select',
                e.currentTarget.ownerDocument.getElementById('github-entries').value
              )
            }
          >
            {t('Open selection')}
          </button>
        </div>
      </fieldset>
      <p id="notice" role="status">
        {picker.notice}
      </p>
    </section>
  );
}
