# Offline measurement inspection

This read-only Node.js tool consumes validated Studio measurement recordings. It does not launch a provider, acquire traffic, decode proprietary messages, authenticate a source, or claim physical qualification. No additional dependencies are required.

From a Studio checkout containing the measurement module:

```sh
node tools/measurement-inspect.mjs summary recording.json
node tools/measurement-inspect.mjs summary recording.csv
node tools/measurement-inspect.mjs convert recording.json csv > exported.csv
node tools/measurement-inspect.mjs convert exported.csv json > restored.json
```

The summary includes the exact execution identity, declared provenance, retention capacity, dropped-event and dropped-signal-sample counts, first and last retained sequence, quality counts, distinct clock-domain ranges, and catalog definitions with canonical signal keys. Clock ranges are deliberately separate: their numerical timestamps do not establish synchronization.

Copy a signal key from the summary (keep its JSON array representation intact). For a hypothetical catalog entry:

```sh
node tools/measurement-inspect.mjs series recording.json '["zarc",1,"speed","ecu-1","simulation"]'
node tools/measurement-inspect.mjs timeline recording.json simulation communication
node tools/measurement-inspect.mjs correlate recording.json '["zarc",1,"speed","ecu-1","simulation"]' 10 100
node tools/measurement-inspect.mjs compare recording.json second.json '["zarc",1,"speed","ecu-1","simulation"]' --aligned
```

The correlation arguments are a retained observed-event sequence and a nonnegative millisecond window; the event and signal must share a clock domain. Comparison requires distinct sessions, compatible scope and definitions, and an explicit caller declaration of aligned elapsed-time origins. This flag is not synchronization evidence. Every filtered inspection includes recording-level retention (capacity, retained and dropped event counts, dropped signal-sample count, and first/last retained sequence). The dropped signal-sample count is a subset of the dropped-event count; these counts reflect local retention eviction, not inferred transport loss. Comparisons report it separately for each run, so an absent point is not evidence that the original event never occurred. Missing or invalid values do not become zero; duplicate timestamps in a comparison are refused rather than interpolated.

Output goes to stdout; failures go to stderr with nonzero exit status. The tool reads only bounded regular UTF-8 files with the JSON or canonical CSV extension, validates their recording envelope and rejects unsupported formats, including MDF. Conversion preserves the complete admitted record and loss metadata, not necessarily its original JSON whitespace. It does not overwrite input files; choose a different output path when redirecting stdout.

```sh
node --test tests/measurement-inspect.test.mjs
```

Tests use explicitly synthetic fixtures and do not constitute native runtime or physical test evidence. The measurement module and its independent instrumentation tests remain owned by the measurement workstream.
