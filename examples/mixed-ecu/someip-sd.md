# SOME/IP-SD IPv4 UDP lab endpoint

The endpoint uses host IPv4 UDP sockets. Supply a local interface address on
the virtual Ethernet network and a multicast group shared by the participants.
This is a development subset, not a complete AUTOSAR SD implementation.

Example configuration (replace addresses with your lab interface):

```json
{
  "interfaceAddress": "192.0.2.10",
  "group": "239.255.42.1",
  "port": 30490,
  "offers": [
    {"service": 4660, "instance": 1, "major": 1, "minor": 0,
     "ttl": 3, "address": "192.0.2.10", "port": 30501}
  ],
  "find": {"service": 4660, "instance": 1}
}
```

```sh
node examples/mixed-ecu/sd-endpoint.mjs lab-sd.json
node --test examples/mixed-ecu/someip-sd.test.mjs
```

Offers are announced every second and matching FindService messages are
answered by unicast. Output is JSON lines. On clean shutdown the endpoint
sends StopOffer (TTL zero). Run on an isolated lab network; messages are not
authenticated. A service's advertised port must be separately served.
Eventgroup subscription, TCP endpoints, service reboot detection, and the
full AUTOSAR timing/state machine are not implemented. The loopback tests
cover unicast UDP; multicast operation requires a configured network interface.
