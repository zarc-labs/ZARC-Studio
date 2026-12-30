# Native CAN FD to SOME/IP gateway campaign

The campaign builds two Zephyr firmware images using the pinned upstream ZARC
codec. Renode connects the virtual CAN FD and Ethernet buses. ECU 0 sends a
bounded ZARC request over CAN FD. ECU 1 admits the received request and forwards
its payload in a fixed SOME/IP request profile over UDP. ECU 0 validates the
returned datagram and records the observed value. The gateway is a scoped
fixture, with a fixed identifier, service, method and endpoint.

## Run

Provision Linux, west, Renode, renode-test, readelf and the pinned Zephyr
workspace. Use a clean ZARC checkout at the exact revision in
`runtime/gateway_campaign.py`. Supply simple absolute Linux paths and a new
output directory outside the checkout.

```sh
python3 -B runtime/gateway_campaign.py --source /path/to/ZARC \
  --workspace /path/to/zephyr-workspace --output /tmp/gateway-17 --value 17
python3 -B runtime/gateway_campaign.py --source /path/to/ZARC \
  --workspace /path/to/zephyr-workspace --output /tmp/gateway-83 --value 83
python3 -B tests/test_gateway_campaign.py
```

The runner reuses upstream board configuration and Renode orchestration. It
checks source revisions, required linked codec symbols, expected UART event
order and value, and firmware hashes. The output retains build logs, images,
UART logs, Renode results and a report. A failed or interrupted run has no
successful report. Use independently verified toolchain provisioning and retain
the entire output directory for inspection.

## Scope

This exercises virtual CAN FD reception and an Ethernet/UDP SOME/IP request
profile in compiled Zephyr firmware. It does not claim physical bus execution,
SOME/IP service discovery, general SOME/IP conformance, a production gateway,
or safety qualification. The UART event parser tests exercise validation logic
only. A provisioned Renode campaign is required to establish native execution.
The fixed campaign is standalone and has yet to be admitted to Studio's trusted
runtime router or live topology. Those integrations require a separate reviewed
change. The upstream pin differs from the general runtime bridge pin.
