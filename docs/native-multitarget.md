# Independent native multi-target campaigns

`NativeMultiTargetCampaign` in `runtime/native-multitarget.mjs` is a trusted-host
coordination API over existing `RuntimeSession` providers. It starts two to four
operator-configured fixed campaigns concurrently, reports each target separately,
propagates cancellation and checks the completed source and Studio revision
identities. It retains the provider evidence digest and the verified observation
projection for each completed target. A failed target never receives synthetic
observations. The API is single-use.

Configure each target with an opaque unique ID and the normal trusted
`RuntimeSession` configuration, including its source, commit, output, profile and
required operator-owned toolchain options. Output directories must be distinct and
fresh. Example for a provisioned Linux host

```js
import {NativeMultiTargetCampaign} from './runtime/native-multitarget.mjs';
const campaign = new NativeMultiTargetCampaign([
  {id: 'gateway', config: gatewayConfig},
  {id: 'controller', config: controllerConfig}
]);
const unsubscribe = campaign.subscribe(snapshot => renderTrustedHostStatus(snapshot));
const result = await campaign.start();
unsubscribe();
```

Configurations and paths are host-owned. Do not pass renderer-provided commands,
paths or toolchain options to this API. Use the existing authorized host router
if adding a UI. Cancellation requests are forwarded to each session and the final
state is determined by the actual session results.

## Scope

This coordinates independently verified fixed campaigns. It provides no shared
logical clock, cross-target transport, arbitrary stimulus, native rewind or AAOS
execution. Concurrent completion does not prove that the targets communicated.
For an upstream synchronized campaign use the existing `runtime-lockstep`
profile and its documented provisioned configuration. A separate mixed-target
transport campaign and retained ingress/egress evidence are required to establish
cross-target communication. Product acceptance remains NOT RUN.

Run the unit tests with `node --test tests/native-multitarget.test.mjs`.
They use injected sessions and do not establish native execution. Provision and
run the existing runtime bridge campaigns separately for native evidence.
