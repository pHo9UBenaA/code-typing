# Practice state and storage

[Practice behavior](practice-design.md) defines what the learner sees. These boundaries keep editing, scoring and storage independent.

## Input lifetime

Keep editing pure. Retain committed text and the length of its matching prefix separately from historical counters. An edit after the first mismatch cannot change that prefix. For an earlier edit, resume comparison at the edit position and stop at the first mismatch. Complete only when the prefix covers both the input and the target. Apply a whole IME commit to the selection captured before composition.

Use UTF-16 offsets for textarea selections and Unicode code points for scoring and highlighting. Map pointer positions and vertical movement against the rendered source, not the textarea: skipped indentation and syntax occupy screen space but have no input positions. Replacing a selection counts both removed and inserted points, preserving `inputs - 2 × corrections` as the completed target length for WPM.

The surface owns native event listeners, the input buffer and cursor updates. End their lifetime on completion, stop or replacement, not when a later save finishes. A result needs counters and timing, not an editor, a DOM reference or the typed string. Retain the highlighted source while the result is visible.

## Distinct identities

| Identity             | Lifetime                                                        | Check                                                                                               |
| -------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Source ID            | Same normalized local name and text, or pinned GitHub file      | Concurrent imports return the same stored metadata. Registration order is independent of the ID.    |
| Source revision      | From registration or reset to the next reset, resize or removal | A stale tab must not modify a replacement. A previous score never advances a new revision.          |
| Source segment index | Position before filtering empty targets                         | Visible positions may change with typing options. Never persist a visible position as a checkpoint. |
| Result ID            | One completed attempt, including retries                        | Replaying a write cannot duplicate the score. A repeat practice gets a new ID.                      |
| History generation   | Until local history is cleared                                  | Check inside the write transaction, not just when updating the screen.                              |

This pre-release schema assumes a fresh installation. Do not migrate, reinterpret or purge earlier development databases. There is only one segmentation rule; no legacy split mode.

## Save boundaries

A completion or explicit retry requests one save pass. If a pass is active, coalesce subsequent requests until it settles. A failure alone must not schedule another pass. Update pending IDs only after transaction completion. A read failure after a committed write is not a failed write.

Clear scores and change the history generation atomically. If a write wins the race it is cleared; if clear wins, the old write must not commit. Cross-tab notifications help refresh the UI but are not the authority for writes. Never substitute the current generation for an unknown attempt generation after a storage outage.

Exercise failure followed by another completion, a second completion during a delayed write, repeated manual retry, clear during a write, a stale tab after clear, and reset during a pending save. Check stored IDs, visible status, current progress and the ability to continue typing independently.
