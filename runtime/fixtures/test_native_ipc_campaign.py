import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location(
    "native_ipc_campaign", Path(__file__).with_name("native_ipc_campaign.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ObservationTests(unittest.TestCase):
    def setUp(self):
        self.data = {"schema": "zarc-studio.native-ipc/1",
                     "scope": "host-processes-with-upstream-ipc-admission",
                     "firstValue": 10752, "recoveredValue": 4352, "queueLimit": 2,
                     "fullRefused": True, "staleRefused": True, "submitted": 3,
                     "acknowledged": 2, "restarts": 1, "rejected": 1,
                     "peerEpochChanged": True, "consumerEpochPreserved": True,
                     "acceptance": "NOT RUN"}

    def test_valid(self):
        module.validate_observation(self.data)

    def test_corruption_and_type_confusion(self):
        for key, value in [("recoveredValue", 0), ("fullRefused", 1),
                           ("acceptance", "PASS"), ("submitted", False)]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                module.validate_observation({**self.data, key: value})
        with self.assertRaises(ValueError):
            module.validate_observation({**self.data, "extra": 1})


if __name__ == "__main__":
    unittest.main()
