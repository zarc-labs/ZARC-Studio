# Causal timeline and replay

Open Vehicle demonstration workbench, then Evidence timeline, then Causal timeline and bookmarks. Refresh events after running or pausing a scenario. Filter the retained events, inspect a selected chain, and replay to its command boundary. Bookmark positions and compare their vehicle, update and IPC state.

The inspector uses the existing deterministic Mission.replay API. A command containing multiple ticks replays to the end of that command. Native processes are not rewound. Captured observations remain distinct from newly executed native work.

Vehicle frame SEND and RECEIVE/DROP rows are correlated by bus, endpoints, signal and value. The resulting link is a candidate match because the behavioral transport does not carry a unique message identity. Command links represent log intervals. Missing retained rows are reported as outside retention. The bounded display reports omitted and dropped events. Bookmarks are session-local and reset when the mission resets.

Run `node --test tests/causal-timeline.test.mjs tests/causal-mission.test.mjs` to verify the pure inspection and real mission replay paths. Browser interaction and native checkpointing require separate verification.
