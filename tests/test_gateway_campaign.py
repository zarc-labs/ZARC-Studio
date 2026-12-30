# SPDX-License-Identifier: Apache-2.0
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("gateway_campaign", Path(__file__).resolve().parents[1] / "runtime/gateway_campaign.py")
gateway = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gateway)


def capture(index, value):
    events = "\n".join(f"ZARC-GW {event} {value}" for event in gateway.EVENTS[index])
    return f"boot log\nZARC-GW READY {index}\n{events}\nZARC-GW COMPLETE {index}\n"


class GatewayEvidenceTests(unittest.TestCase):
    def test_scoped_trace(self):
        for index in (0, 1):
            self.assertEqual(len(gateway.parse_uart(capture(index, 83), index, 83)), 2)

    def test_rejects_missing_changed_duplicate_and_reordered_events(self):
        text = capture(1, 17)
        for bad in (text.replace("COMPLETE 1", "COMPLETE 0"),
                    text.replace("CAN_RECEIVE 17", "CAN_RECEIVE 18"),
                    text.replace("ZARC-GW SOMEIP_SEND 17", ""),
                    text + "ZARC-GW SOMEIP_SEND 17\\n",
                    text.replace("CAN_RECEIVE", "TEMP").replace("SOMEIP_SEND", "CAN_RECEIVE").replace("TEMP", "SOMEIP_SEND"),
                    text + "ZARC-GW FAILED 1\\n"):
            with self.assertRaises(ValueError):
                gateway.parse_uart(bad, 1, 17)

    def test_rejects_invalid_stimulus_before_starting(self):
        with tempfile.TemporaryDirectory() as tmp:
            for value in (-1, 101, True, 1.5):
                with self.assertRaises(ValueError):
                    gateway.execute(tmp, tmp, Path(tmp) / "out", value)

    def test_digest(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "payload"
            path.write_bytes(b"abc")
            self.assertEqual(gateway.sha(path), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")


if __name__ == "__main__":
    unittest.main()
