# Linux SocketCAN adapter

Requires Linux SocketCAN and an existing CAN interface, including a configured
vcan interface. This adapter handles classic CAN data frames only. Remote,
error and CAN FD frames are currently excluded. It does not emulate arbitration
or physical bus timing.

```sh
python3 examples/socketcan/socketcan_bridge.py --interface vcan0 --port 28601 --events-port 28602 > can.log
```

Send a JSON datagram to 127.0.0.1:28601 with id (integer), extended (boolean)
and data (up to 8 bytes of hex). Received frames are emitted as JSON lines on
stdout and sent to the configured event port. Tail can.log using the Studio
collector's file adapter. Local processes can send commands to this port, so
use only on a trusted isolated host and virtual interface.

```sh
python3 -m unittest discover -s examples/socketcan -v
```

The unit tests cover frame encoding and validation. A configured Linux
SocketCAN interface is needed to verify actual bus traffic.
