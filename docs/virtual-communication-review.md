# Virtual communication evidence review

The ZARC virtual communication fixture produces real host-process TCP
observations using the portable ZARC codec and admission functions. Run
the fixture in ZARC as described in
simulation/virtual-communication/README.md. Transfer report.json and obtain
its expected SHA-256 and exact ZARC commit through a trusted channel.

From the Studio checkout:

~~~sh
node tools/virtual-communication-review.mjs report.json "$REPORT_SHA256" "$ZARC_COMMIT"
node --test tests/virtual-communication-review.test.mjs
~~~

The review is offline and read-only. It checks the report digest, revision,
scope, six expected cases, encoded values and echoed responses. It reports
host round-trip timing, which includes process scheduling. The report
digest alone does not establish producer authenticity or independently prove
execution. Keep the producer artifacts and compile log for review.

This tool does not launch a target, import data into the live viewport or
grant runtime authority. The existing trusted Studio runtime profiles
remain the path for native Zephyr/Renode and P01 observations. The new
host-process report cannot establish Zephyr/Linux guest communication,
container networking, CAN, SOME/IP, hypervisor or physical ECU qualification.

## Selected topology review

After running the ZARC selected-topology campaign, provide the original
Studio topology export and its independently obtained SHA-256.

~~~sh
node tools/virtual-communication-review.mjs report.json "$REPORT_SHA256" \
  "$ZARC_COMMIT" topology.json "$TOPOLOGY_SHA256"
~~~

The reviewer checks the selected revision, graph connectivity, every
directed ECU pair, hop paths and encoded payloads. It distinguishes host
process results from separately inspected emulated target images.
Target-to-target communication remains NOT RUN. The review does not
authenticate the producer or start a Studio runtime session.
