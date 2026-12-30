# SPDX-License-Identifier: Apache-2.0
import unittest
from socketcan_bridge import encode_frame, decode_frame, encode_message

class FrameTests(unittest.TestCase):
    def test_roundtrip(self):
        for ident, extended in [(0x123, False), (0x1234567, True)]:
            frame = decode_frame(encode_frame(ident, b"\x00\xff", extended))
            self.assertEqual(frame, {"id": ident, "extended": extended, "data": "00ff"})
            self.assertEqual(decode_frame(encode_message(frame)), frame)

    def test_reject(self):
        for obj in [{"id": 2048, "data": ""}, {"id": 1, "data": "zz"},
                    {"id": 1, "data": "00" * 9}, {"id": True, "data": ""}]:
            with self.assertRaises(ValueError):
                encode_message(obj)
        with self.assertRaises(ValueError):
            decode_frame(b"short")

if __name__ == "__main__":
    unittest.main()
