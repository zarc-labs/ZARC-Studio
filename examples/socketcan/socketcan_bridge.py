# SPDX-License-Identifier: Apache-2.0
"""Linux SocketCAN bridge for a local virtual ECU lab. Classic CAN data frames only."""
import argparse
import json
import selectors
import socket
import struct
import time

FRAME = struct.Struct("=IB3x8s")
EFF = 0x80000000
RTR = 0x40000000
ERR = 0x20000000
MASK = 0x1fffffff


def encode_frame(can_id, data, extended=False):
    if type(can_id) is not int or not 0 <= can_id <= (MASK if extended else 0x7ff):
        raise ValueError("invalid CAN identifier")
    if not isinstance(data, bytes) or len(data) > 8:
        raise ValueError("invalid CAN payload")
    return FRAME.pack(can_id | (EFF if extended else 0), len(data), data)


def decode_frame(raw):
    if len(raw) != FRAME.size:
        raise ValueError("invalid frame size")
    ident, length, data = FRAME.unpack(raw)
    if ident & (RTR | ERR) or length > 8:
        raise ValueError("unsupported CAN frame")
    extended = bool(ident & EFF)
    can_id = ident & MASK
    if not extended and can_id > 0x7ff:
        raise ValueError("invalid standard identifier")
    return {"id": can_id, "extended": extended, "data": data[:length].hex()}


def encode_message(obj):
    if not isinstance(obj, dict) or type(obj.get("extended", False)) is not bool:
        raise ValueError("invalid message")
    data = obj.get("data")
    if not isinstance(data, str) or len(data) > 16 or len(data) % 2:
        raise ValueError("invalid hex payload")
    return encode_frame(obj.get("id"), bytes.fromhex(data), obj.get("extended", False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--interface", required=True, help="existing Linux CAN interface")
    parser.add_argument("--port", type=int, required=True, help="loopback UDP command port")
    parser.add_argument("--events-port", type=int, required=True, help="loopback UDP observation port")
    args = parser.parse_args()
    if not hasattr(socket, "AF_CAN"):
        parser.error("Linux SocketCAN is required")
    if not 1 <= args.port <= 65535 or not 1 <= args.events_port <= 65535 or args.port == args.events_port:
        parser.error("distinct valid ports required")
    with socket.socket(socket.AF_CAN, socket.SOCK_RAW, socket.CAN_RAW) as can, socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
        can.bind((args.interface,))
        udp.bind(("127.0.0.1", args.port))
        with selectors.DefaultSelector() as selector:
            selector.register(can, selectors.EVENT_READ)
            selector.register(udp, selectors.EVENT_READ)
            while True:
                for key, _ in selector.select():
                    try:
                        if key.fileobj is can:
                            frame = decode_frame(can.recv(FRAME.size))
                            frame.update({"interface": args.interface, "timestampMs": time.time_ns() // 1_000_000})
                            payload = json.dumps(frame).encode()
                            udp.sendto(payload, ("127.0.0.1", args.events_port))
                            print(payload.decode(), flush=True)
                        else:
                            data, _ = udp.recvfrom(1025)
                            if len(data) > 1024:
                                continue
                            can.send(encode_message(json.loads(data)))
                    except (ValueError, TypeError, OSError):
                        # Malformed input and transient socket errors never become CAN frames.
                        continue


if __name__ == "__main__":
    main()
