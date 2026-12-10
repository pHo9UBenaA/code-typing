# Typing practice

## First milestone: finish a lesson with a local file

Select one source file, practice without signing in, and view the completed lesson in this browser's history. This milestone does not require folder selection, GitHub import, or Google Drive. All features are free. Appearance follows the system color scheme by default; learners can switch to light or dark for the current page. Use `?hl=ja` for Japanese or `?hl=en` for English. Regional variants such as `ja-JP` use their base language; a missing, invalid, or unsupported language defaults to English. The URL changes only the interface language, not the typing target or saved history.

### Splitting a file and continuing practice

Split the LF-normalized file into source segments. Proposed starting limits: 20 source lines and 1,000 Unicode code points per segment. Take as many whole lines as fit both limits, counting LF with the preceding line. Only split within a line if that line alone exceeds the character limit. Keep blank lines and the final LF; concatenating the nonempty source segments must reproduce the normalized file exactly. Test 20 and 21 short lines, a single overlong line, and 10,000 short lines (500 segments when each group of 20 fits).

Display each source segment with its indentation intact. The typing cursor skips leading spaces and horizontal tabs on each source line. Those characters are not part of the typing target and do not count as inputs. For `    return x;`, start at `r` and require the space between `return` and `x`. Other spaces, tabs and LF remain in the target. Apply this rule to the original line, not to the start of each segment: if an overlong line is split, skip only whitespace that belongs to its original indentation. Omit segments with no typing target from selection and progress without creating a result. If none remain, explain that the file has nothing to type.

Let the learner choose a practice segment by line range. Show the current segment out of the total and its source lines; distinguish multiple parts of a long line. After a segment, show its result separately from file progress and offer the next segment or stop. Repeating a segment is another lesson result, not another segment of file progress.

Automatically remember completed segments in this browser profile without a save prompt. When the learner selects the same content again, offer **Continue this file** or practice from the start. Starting from the beginning does not erase history. Anyone using the same profile and content sees the same progress. Proposed checkpoint: keep a local content fingerprint, segmentation version and completed segment numbers, not the source, filename, path or typed text. Offer the first unfinished segment; if all are complete, offer practice again. After three saved segments and an interruption in the fourth, history contains three results and continuation starts at the beginning of the fourth, not at the last keystroke. Changes to the normalized source or segmentation version start fresh; renaming unchanged content does not. Change the version when segmentation or typing-target rules change. Commit the checkpoint with the result, clear both on local history deletion, and never upload the fingerprint or checkpoint to Drive.

### What counts as a result

Check the local file's byte size before reading it. Accept files up to and including 1 MiB (1,048,576 bytes); reject larger files before decoding or splitting them. Test a valid text file at the limit and one byte over it. Accept only nonempty UTF-8 text. Reject malformed bytes before practice; a correctly encoded replacement character (`�`) is valid text. After normalizing line endings to LF, reject Unicode control characters other than LF and horizontal tab. Explain why the selected file cannot be used before practice starts.

Allow input only at the end and remove the last code point with Backspace. Show mistakes as they occur. Enter inserts LF; for tabs that remain in the typing target, provide a way to enter a literal tab without preventing keyboard users from leaving the practice field. Finish when the full input first matches the typing target after a committed edit. Treat an IME commit as one edit for matching, even when it inserts multiple code points. The practice date is the completion time; elapsed time runs from the first counted input through the match, including pauses. Leaving before the match creates no result.

Count committed Unicode code points, not physical key presses: each inserted code point counts as one input. Count a mistake when the inserted value differs from the target at that position, including past its end. Backspace counts as one input and one correction, even when it removes a correct character. Backspace on empty input, modifier keys, composition updates before commit, and paste do not change the counters or text.

For target `ab`:

| Input                    | History outcome                                 |
| ------------------------ | ----------------------------------------------- |
| `a`, `b`                 | One result: 2 inputs, 0 mistakes, 0 corrections |
| `a`, `x`, Backspace, `b` | One result: 4 inputs, 1 mistake, 1 correction   |
| `a`, then leave          | No result                                       |
| IME commits `abc`        | No result: the committed text does not match    |

Completion is independent of persistence. Report “saved” only after the [IndexedDB transaction completes](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction/complete_event), not when an individual write succeeds. Test an unavailable database and an abort after write success: show the completed result as unsaved and leave history and totals unchanged. Retrying the same result must not count it twice.

## Local practice and optional sync

Save one result per completed lesson in IndexedDB: practice date, elapsed time, counted inputs, mistakes, and corrections. These records support both individual results and totals. Local history belongs to the browser profile, not the signed-in Google account. On a shared PC, use separate browser profiles for separate local histories. Signing in alone neither uploads nor removes results. Clearing site data or [browser storage eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) can erase local history.

| Material                    | What the app retains or sends                                                                                                          | Practicing on another device                                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Local file or folder        | The app keeps source, filenames, paths and typed text in memory only and does not send them. It saves results and checkpoints locally. | Select the file again.                                                                                                               |
| Selected public GitHub file | Save its commit-pinned URL with the result, not its contents. The app does not republish the source.                                   | Reopen the URL from synced history to fetch the same version. If unavailable, keep the result and do not substitute another version. |

If cleared for release, connecting Drive or switching to another Drive account copies this profile's existing results, including their GitHub references, to the destination account. Before uploading, show the destination account and the number of local results, explain that results completed while connected will also sync, and ask the user to confirm. There is no separate history-import setting. Switching accounts leaves both local history and the previous account's copy in place. Do not sync typed strings, clipboard contents or per-key logs. Disconnecting Drive, deleting cloud history and deleting local history are separate actions.

## Open product decisions

- **Scoring.** Use [Soukoreff and MacKenzie's text-entry metrics](https://www.yorku.ca/mack/chi03.html) as a reference for keystrokes per character and corrected versus uncorrected errors. The milestone counters above describe editing actions, not the paper's metrics. No composite score has been selected; do not report one.

## Implementation and release checks

### Guest practice

Serve static files from a dedicated HTTPS origin without an application backend. Treat local and GitHub files as text, never as code to run. Render source, filenames and typed input as text nodes or field values, not HTML. Before enabling either import path, verify that HTML tags appear literally and that displaying or typing them does not load referenced resources. Folder selection can expose many filenames before the user chooses a file to read. Review script publishing permissions and omit unnecessary third-party scripts: another page on the same origin can access the same IndexedDB.

Before release, use synthetic filenames, paths and text on the intended build and host. Trace page load, selection, practice, errors and deletion. Check network requests, persistent storage and available host and error logs against the stated policy. Distinguish host access logs from source transmission and logical deletion from erasure of device caches. Identify the operator, audience and recipients for each enabled feature before publishing [privacy disclosures](release-research.md#hosting-privacy-and-audience).

### Google Drive sync safeguards

**Release boundary.** Keep Drive disabled for release. For live progress sync, document which [approved Drive use case](release-research.md#drive-history-and-recovery) covers both the initial upload of existing results and ongoing sync; if unclear, seek clarification from Google before requesting access. Separately, do not offer device-loss recovery unless both policies permit it, including Google's express prior written consent if the backup restriction applies. Use synthetic records in local simulations until the use case is cleared.

**Local simulation.** With synthetic lessons and a mock `about.get` response, `test/data/drive-sync.test.js` exercises account switches, retries, offline merges and deletion. A deletion covers the lesson IDs visible at confirmation; the model retains only those IDs to prevent stale uploads from restoring the deleted records. It does not establish that concurrent Drive writes are safe or that cloud data has been erased. There is no sign-in, token acquisition or Drive transfer in the shipped app.

1. **Authorize.** Request `drive.appdata` separately from sign-in using the [browser token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model). Use the user's `appDataFolder`. Explain data access immediately before consent; publish the privacy policy and deletion instructions. Follow [Google's CSP guidance](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid#content_security_policy_and_coop). Keep short-lived tokens in memory, never in storage or logs. Do not bundle a client secret or store refresh tokens. After expiry, call `requestAccessToken()` from a user action; do not depend on background renewal.
2. **Verify the destination.** For each new token, call [Drive `about.get`](https://developers.google.com/workspace/drive/api/reference/rest/v3/about/get) with `fields=user(permissionId,emailAddress)`. Confirm the destination before the first upload and after an account switch. Bind pending uploads and deletions to `permissionId`, not email (which may be absent). Stop if lookup fails, the ID is absent or mismatched, or the user cannot identify the account. Never transfer pending work between accounts.
3. **Delete deliberately.** Confirm the account and scope before cloud deletion: `appDataFolder` files cannot be trashed.
4. **Test with real accounts and separate devices.** Verify consent, write, restore, disconnect and delete. Queue an upload and deletion for account A, then acquire a token for B: neither operation may touch B. Confirm the switch to B and verify that B receives its own copy of the local results without changing A's history. Complete different lessons offline on two devices for the same account, then reconnect in either order: both histories and totals must include each lesson exactly once. Drop the acknowledgement after a successful upload and retry: the counts must not change. After deletion on one device, reconnect a stale device and verify the records do not return. Successful cross-origin preflight for listing and upload did not test these flows.

### GitHub import safeguards

1. For `https://github.com/OWNER/REPO`, resolve the repository's default branch to its tip commit when the URL is opened. List the root at that commit and use the same commit for navigation, file retrieval and the saved file permalink, even if the branch advances. Also accept commit permalinks: `/blob/FULL_SHA/PATH` for a file, `/tree/FULL_SHA` for the root, and `/tree/FULL_SHA/PATH` for a directory. Verify that the full 40-hex ID identifies a commit in the repository. For blob or tree URLs with branch names (including `feature/ui`), tags or abbreviated IDs, ask for a commit permalink rather than guessing the ref/path boundary or substituting the default branch. Never store a temporary `download_url`.
2. Check the exact pinned tree entry for each selected path, including direct file URLs. Accept only regular text blobs (mode `100644` or `100755`); exclude symlinks, submodules and unverifiable entries. For either entry point, reject blobs larger than 1 MiB (a lesson limit, not GitHub's API limit). Bound the response before decoding and require its bytes to match the pinned blob. Reject invalid UTF-8, NUL-containing text and LFS pointers; never follow a pointer to download its object.
3. Fetch only the file the learner selects, directly from the Contents API into their browser using the raw response. Use it only for that learner's practice. Do not send the source to the app's host, store it persistently, or offer sharing or redistribution. Do not reject a file solely because its license is missing or unverified. Public access does not establish permission for every use; see [GitHub terms and source licenses](source-import-research.md#github-terms-and-source-licenses).
4. Honor rate-limit retry instructions and test the [remaining retrieval cases](source-import-research.md#versioned-references-and-remaining-cases) before shipping.
