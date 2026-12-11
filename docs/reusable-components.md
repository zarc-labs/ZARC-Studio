# Reusable component inventory — ARC-002

The reviewed machine-readable inventory is [architecture/reuse-catalog.json](../architecture/reuse-catalog.json). Before writing a replacement, consult its component group, layer, reuse decision, review-test references and restrictions. Prefer the existing module when its contract fits; otherwise record the reason in an architecture decision.

* **reuse:** existing domain/core functionality is a candidate for reuse behind its current contracts.
* **adapter:** extend the existing integration or presentation boundary rather than transferring its authority to another layer.
* **retain-only:** preserve the historical demo without importing it into the product.

The catalog covers production ES modules admitted by the current architecture manifest. The graph validator still owns permitted imports. New production modules require an explicit catalog entry; removed or moved modules invalidate stale entries. Test references are review leads, not claims that every module has passed feature-specific acceptance. Non-ES-module artifacts, upstream implementation internals and physical providers are outside this catalog; no compatibility or release qualification is implied.

Repeatable check:

```sh
python tools/reuse-catalog.py
python tools/reuse-catalog.py
python tools/reuse-catalog.py --self-test
node --test tests/architecture.test.mjs
```

The two inventory summaries must match; the negative cases check missing, duplicate, wrong-layer and unknown references, legacy isolation decisions and missing rationales. The existing Foundation workflow runs the Node regression.
