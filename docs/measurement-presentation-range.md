# Measurement presentation: numeric extremes and indexed retained windows

Baseline: `1ba593b03a1f6800c1044b95b8fdcd989196c216`. The histogram previously divided by a step that could overflow or underflow, causing an exception for otherwise valid finite samples. Bin edges now use overflow-safe interpolation; half-open intervals include the maximum in the final bin. Counts, data quality and source samples remain unchanged.

The existing multi-track measurement workspace now caches a range index with each admitted signal series. Inclusive binary search selects the visible retained interval, preserving equal timestamps, sequence order, invalid samples and exact accessible sample pages. Cost of selection changes from O(n) to O(log n + k), after O(n) index construction; the renderer and accessible tables still process the selected k samples. This is a complexity result, not a measured browser speedup. Index/cache lifetime follows existing recording replacement.

Verification: reproduced the old histogram exception for finite signed extremes; 4 candidate test bodies, 250 assertion calls passed in isolated V8 using strict assertion shims; candidate measurement-tools module body parsed. Full Node, browser, GPU and performance verification NOT RUN due to checkout DNS limitations. Run `node --test tests/measurement-presentation-range.test.mjs` on a full checkout. No requirement or product acceptance is promoted.

## Local track layout round trip

With a recording loaded, choose up to six numeric tracks in one source clock and set a source-time window. Export the track layout as JSON. Later, load a recording with the same declared identity and provenance, select a signal from the same clock, and choose **Import track layout**. The importer validates the version, exact signal definitions, ordered nonnegative integer window and track uniqueness before restoring the ordered lanes and visible time range. It refuses incompatible layouts and leaves the existing display unchanged on validation failure. The 64 KiB local file limit bounds admission. No recording samples, source timestamps, live provider, project configuration or qualification state are changed. Matching metadata is not cryptographic proof that recording samples are identical.

Coverage is in `tests/measurement-presentation-range.test.mjs`; browser and formal acceptance are separate.

## Selected-window statistics (MCL-016 increment)

The measurement display and exported analysis now distinguish full retained recording statistics from statistics for the selected inclusive source-time window. Both describe unweighted valid numeric observations; missing, stale and other quality states remain counted separately and are never substituted. The selected-window result is cached with the indexed window, so cursor changes do not reprocess unchanged samples. Empty windows report unavailable numeric values. No time weighting, clock synchronization, interpolation or qualification is implied.

Five isolated positive cases and five refusal cases executed against the exact authored statistics function. Full Node, browser and consolidated CI NOT RUN for this increment. Regression cases are in `tests/measurement-presentation-range.test.mjs`. MCL-016 remains IN_PROGRESS pending the full task acceptance and dependency gates.
