# Typing practice

## Home library and lesson practice

Open a lesson from the home library or add a local or public GitHub file in section 02. Selecting a file saves a snapshot in this browser, even before the first practice session. Open its card to practice without selecting or fetching the file again. Keep the built-in example first and append new lessons in registration order. Show up to three equal columns as space allows. Keep cards in incomplete rows left-aligned and the same width as those in full rows. Practicing, resizing and importing a duplicate never move a card. Removing a card and registering it again puts it last. Use the information button on the card or beside the lesson title to inspect the source. Removing a snapshot clears its progress but keeps previous scores. Importing it again starts a new lesson with the current default segment size. Completed segments appear in section 03, Practice history. **Practice again** opens a lesson still in the library. A separate GitHub permalink always opens the original source. Neither local nor GitHub lessons require sign-in.

Appearance follows the system color scheme by default; learners can switch to light or dark. Links between the home and lesson pages preserve the chosen appearance and language. Use `?hl=ja` for Japanese or `?hl=en` for English. Regional variants such as `ja-JP` use their base language; a missing, invalid, or unsupported language defaults to English. The URL changes only the interface language, not the typing target or saved history.

### Splitting a file and continuing practice

The default segment limits are 20 source lines and 1,000 Unicode code points. In **Practice settings** on the home page, **Segment size for new lessons** applies only to new lessons, not ones already in the library. To resize a saved lesson, open it and choose **Practice settings** → **Segment size for this lesson**. Saving a new size restarts progress at the first segment, even if you return to a previous size. If you have saved progress or input in the current attempt, confirm the change or cancel to keep your current size and progress. Choose **Reset lesson progress** to start over without resizing. Both actions keep previous scores.

Split the LF-normalized file into source segments. Take as many whole lines as fit both limits, counting LF with the preceding line. Only split within a line if that line alone exceeds the character limit. Each part of such a line occupies its own segment, even when the next line would fit beside the final part. Keep blank lines and the final LF; concatenating the nonempty source segments must reproduce the normalized file exactly.

Display each source segment with its indentation intact. By default, the cursor skips leading spaces and tabs and requires Enter at the end of each nonblank line that has an LF. In **Practice settings**, turn off **Skip indentation** to type those spaces and tabs, and choose which lines require Enter: code lines only (default), all lines including blank lines, or none. These settings work independently for every file type and take effect from the next segment you start. Spaces and tabs on blank lines are always skipped; whitespace between words is always required. Apply this rule to the original line, not to the start of each segment: if an overlong line is split, skip only whitespace that belongs to its original indentation. Omit segments with no typing target from selection and progress without creating a result. If none remain, explain that the file has nothing to type.

Let the learner choose a practice segment by line range. Above 1,024 available segments, choose a group of segment numbers first, then the segment within it. Show the current segment out of the total and its source lines; distinguish multiple parts of a long line. After a segment, show its result separately from file progress and offer the next segment or stop. Repeating a segment is another lesson result, not another segment of file progress.

Automatically remember completed segments in this browser profile without a save prompt. Open the first unfinished segment, or the first segment if all are complete. Repeating a segment does not erase history. Progress belongs to the lesson ID. A GitHub lesson is identified by repository, file path and pinned revision, not by repository or text alone. Local lesson identity uses the file name and normalized text; reimporting both unchanged reuses the existing card. After three saved segments and an interruption in the fourth, history contains three results and continuation starts at the beginning of the fourth, not at the last keystroke. Changed local text or a new local file name starts a separate lesson. Change the version when segmentation or typing-target rules change. Commit the checkpoint with the result, clear both on local history deletion, and never upload the fingerprint or checkpoint to Drive.

### Optional syntax targets

Use **Practice settings** in the header to set what to skip. Both syntax options are initially on and are saved in this browser. Changes apply to the next practice in supported lessons without changing the active segment or earlier results.

| File extension (case-insensitive)       | Skip comments | Skip statement semicolons |
| --------------------------------------- | ------------- | ------------------------- |
| `.js`, `.mjs`, `.cjs`, built-in example | Yes           | Yes                       |
| `.ts`, `.mts`, `.cts`                   | Yes           | Yes                       |
| `.py`, `.qnt`                           | Yes           | No                        |

Other extensions, including `.tsx`, do not support syntax skipping. Skipped text remains visible but does not require typing or affect WPM. Comment markers in strings and Python docstrings remain targets. JavaScript and TypeScript can skip explicit semicolons ending recognized statements or declarations, not `for` header separators, empty statements, or type-member separators. In code-lines-only mode, lines containing only omitted syntax and whitespace need no Enter. All-lines mode requires every source LF, even inside skipped comments. Whitespace separating code from omitted text at a line edge does not need typing.

If no targets remain or syntax analysis fails, change the options or turn them off to continue. Completing a segment counts once across all options, even if you skipped some characters. A segment skipped in its entirety earns no completion. The library counts all segments that can be practiced, including those that require enabling indentation or Enter on blank lines. Practice counts only the segments available with the current settings. For example, skipping two comment-only segments can give you 8/8 in practice and 8/10 in the library. History still groups scores by the options used.

### What counts as a result

Check the local file's byte size before reading it. Accept files up to and including 1 MiB (1,048,576 bytes); reject larger files before decoding or splitting them. Accept only nonempty UTF-8 text. Reject malformed bytes before practice; a correctly encoded replacement character (`�`) is valid text. After normalizing line endings to LF, reject Unicode control characters other than LF and horizontal tab. Explain why the selected file cannot be used before practice starts.

Move within typed text with the arrow keys or click in the source. Hold Shift while moving or drag to select a range. Typing replaces a selection or inserts at the cursor. Backspace deletes backward and Delete deletes forward. On macOS, Control-P/N move up/down, Control-B/F move left/right, and Control-A/E move to the start/end of the input line. You cannot jump ahead into untyped text.

The source shows the expected characters. The first mismatch is underlined in red. The rest of the typed range turns amber, even where individual characters match. Fix the first mismatch to reveal the next one or clear the warning. The cursor and selection move independently of these markers.

Enter inserts LF; for tabs that remain in the typing target, provide a way to enter a literal tab without preventing keyboard users from leaving the practice field. Finish when the full input first matches the typing target after a committed edit. Treat an IME commit as one edit for matching, even when it inserts multiple code points. The practice date is the completion time; elapsed time runs from the first counted input through the match, including pauses. Leaving before the match creates no result.

Count each inserted or removed Unicode code point as one input. Each removal also counts as one correction, even in a replacement. Navigation, selection, empty deletions, uncommitted composition and paste do not count.

Count one mistake if an insertion introduces the first mismatch, including an extra character beyond the target. Do not count characters typed after an unresolved mismatch or rescore existing text when it shifts. For example, typing `acd` for `abcd` counts one mistake. Inserting `b` after `a` completes the segment with four inputs, one mistake and no deletions. Fixing an error never subtracts a past mistake.

For target `ab`:

| Input                    | History outcome                                 |
| ------------------------ | ----------------------------------------------- |
| `a`, `b`                 | One result: 2 inputs, 0 mistakes, 0 corrections |
| `a`, `x`, Backspace, `b` | One result: 4 inputs, 1 mistake, 1 correction   |
| `a`, then leave          | No result                                       |
| IME commits `abc`        | No result: the committed text does not match    |

Completion is independent of persistence. Report “saved” only after the [IndexedDB transaction completes](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction/complete_event), not when an individual write succeeds. If the database is unavailable or the transaction aborts, show the completed result as unsaved and leave history and totals unchanged. Retrying the same result must not count it twice.

Keep unsaved scores in memory on the current lesson page only. Offer manual retry even after the learner moves on. At the next segment completion, retry outstanding scores alongside the new one; do not poll or retry on every edit. Each attempt keeps its original ID, metrics, completion time, mode and source revision. Leaving or reloading the page can lose unsaved scores. Never include input text in the retry queue.

Clearing history discards unsaved results and invalidates attempts already in progress, including in other tabs. A delayed write must not restore cleared progress. In contrast, resetting or resizing one lesson preserves previous scores without applying them to its new boundaries.

## Local practice and optional sync

Save one result per completed lesson in IndexedDB: practice date, elapsed time, counted inputs, mistakes, and corrections. These records support both individual results and totals. Local history belongs to the browser profile, not the signed-in Google account. On a shared PC, use separate browser profiles for separate local histories. Signing in alone neither uploads nor removes results. Clearing site data or [browser storage eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) can erase both lesson snapshots and history. In the app, clearing history resets progress but keeps the library.

| Material                    | What the app retains or sends                                                                                                                          | Practicing on another device                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Selected local file         | Store the selected file name and its code in this browser only. Do not save its filesystem path or typed text, or transmit them.                       | Select the file again.                                                            |
| Selected public GitHub file | Keep the selected code in the local library only. Save its commit-pinned URL with the result, not its contents. The app does not republish the source. | Import the same commit-pinned file on the other device. Saved code is not synced. |

There is no Drive connection in the shipped app. If cleared for release, connecting Drive or switching to another Drive account copies this profile's existing results, including their GitHub references, to the destination account. Before uploading, show the destination account and the number of local results, explain that results completed while connected will also sync, and ask the user to confirm. There is no separate history-import setting. Switching accounts leaves both local history and the previous account's copy in place. Do not sync typed strings, clipboard contents or per-key logs. Disconnecting Drive, deleting cloud history and deleting local history are separate actions.

## Open product decisions

- **Scoring.** Use [Soukoreff and MacKenzie's text-entry metrics](https://www.yorku.ca/mack/chi03.html) as a reference for keystrokes per character and corrected versus uncorrected errors. The milestone counters above describe editing actions, not the paper's metrics. Result WPM divides completed target code points by five and by elapsed minutes; extra edits do not inflate it. Show a dash for zero elapsed time. No composite score has been selected; do not report one.

## Implementation and release checks

### Guest practice

Serve static files from a dedicated HTTPS origin without an application backend. Treat local and GitHub files as text, never as code to run. Render source, filenames and typed input as text nodes or field values, not HTML. Before enabling either import path, verify that HTML tags appear literally and that displaying or typing them does not load referenced resources. Folder selection can expose many filenames before the user chooses a file to read. Review script publishing permissions and omit unnecessary third-party scripts: another page on the same origin can access the same IndexedDB.

Before release, use synthetic filenames, paths and text on the intended build and host. Trace page load, selection, practice, errors and deletion. Check network requests, persistent storage and available host and error logs against the stated policy. Distinguish host access logs from source transmission and logical deletion from erasure of device caches. Identify the operator, audience and recipients for each enabled feature before publishing [privacy disclosures](release-research.md#hosting-privacy-and-audience).

### Google Drive sync safeguards

**Release boundary.** Keep Drive disabled for release. For live progress sync, document which [approved Drive use case](release-research.md#drive-history-and-recovery) covers both the initial upload of existing results and ongoing sync; if unclear, seek clarification from Google before requesting access. Separately, do not offer device-loss recovery unless both policies permit it, including Google's express prior written consent if the backup restriction applies. Use synthetic records in local simulations until the use case is cleared.

**Local simulation.** With synthetic lessons and a mock `about.get` response, `test/node/data/drive-sync.test.ts` exercises account switches, retries, offline merges and deletion. A deletion covers the lesson IDs visible at confirmation; the model retains only those IDs to prevent stale uploads from restoring the deleted records. It does not establish that concurrent Drive writes are safe or that cloud data has been erased. There is no sign-in, token acquisition or Drive transfer in the shipped app.

1. **Authorize.** Request `drive.appdata` separately from sign-in using the [browser token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model). Use the user's `appDataFolder`. Explain data access immediately before consent; publish the privacy policy and deletion instructions. Follow [Google's CSP guidance](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid#content_security_policy_and_coop). Keep short-lived tokens in memory, never in storage or logs. Do not bundle a client secret or store refresh tokens. After expiry, call `requestAccessToken()` from a user action; do not depend on background renewal.
2. **Verify the destination.** For each new token, call [Drive `about.get`](https://developers.google.com/workspace/drive/api/reference/rest/v3/about/get) with `fields=user(permissionId,emailAddress)`. Confirm the destination before the first upload and after an account switch. Bind pending uploads and deletions to `permissionId`, not email (which may be absent). Stop if lookup fails, the ID is absent or mismatched, or the user cannot identify the account. Never transfer pending work between accounts.
3. **Delete deliberately.** Confirm the account and scope before cloud deletion: `appDataFolder` files cannot be trashed.
4. **Test with real accounts and separate devices.** Verify consent, write, restore, disconnect and delete. Queue an upload and deletion for account A, then acquire a token for B: neither operation may touch B. Confirm the switch to B and verify that B receives its own copy of the local results without changing A's history. Complete different lessons offline on two devices for the same account, then reconnect in either order: both histories and totals must include each lesson exactly once. Drop the acknowledgement after a successful upload and retry: the counts must not change. After deletion on one device, reconnect a stale device and verify the records do not return. Successful cross-origin preflight for listing and upload did not test these flows.

### GitHub import safeguards

**Open GitHub URL** opens the address in the input field. For a repository or folder, request the recursive tree at the pinned commit. If GitHub truncates it, discard the partial result, show a dismissible warning above the tree, and load each folder on first expansion. Retry failed requests beside the affected folder.

Each level lists folders first, then files, sorted by name within each group. Click a folder row to expand or collapse it and a file row to toggle selection. Collapsing a folder keeps its selected files. **Add lessons** saves one lesson per file and skips duplicates. If an import fails, the failed and remaining files stay selected. Opening a pinned file URL directly still imports just that file.

1. For `https://github.com/OWNER/REPO`, resolve the repository's default branch to its tip commit when the URL is opened. List the root at that commit and use the same commit for navigation, file retrieval and the saved file permalink, even if the branch advances. Also accept commit permalinks: `/blob/FULL_SHA/PATH` for a file, `/tree/FULL_SHA` for the root, and `/tree/FULL_SHA/PATH` for a directory. Verify that the full 40-hex ID identifies a commit in the repository. For blob or tree URLs with branch names (including `feature/ui`), tags or abbreviated IDs, ask for a commit permalink rather than guessing the ref/path boundary or substituting the default branch. Never store a temporary `download_url`.
2. Check the exact pinned tree entry for each selected path, including direct file URLs. Accept only regular text blobs (mode `100644` or `100755`); exclude symlinks, submodules and unverifiable entries. For either entry point, reject blobs larger than 1 MiB (a lesson limit, not GitHub's API limit). Bound the response before decoding and require its bytes to match the pinned blob. Reject invalid UTF-8, NUL-containing text and LFS pointers; never follow a pointer to download its object.
3. Fetch only the file the learner selects, directly from the Contents API into their browser using the raw response. Use it only for that learner's practice. Store the verified snapshot only in the importing browser. Do not send the source to the app's host or offer sharing or redistribution. Do not reject a file solely because its license is missing or unverified. Public access does not establish permission for every use; see [GitHub terms and source licenses](source-import-research.md#github-terms-and-source-licenses).
4. Honor rate-limit retry instructions; see [live API observations and mocked retrieval tests](source-import-research.md#versioned-references-and-remaining-cases).
