/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Generated from the vendored OAIF release bytes by tools/oaif5-authority.mjs.
// Do not hand-edit: every payload below is pinned by byte count, SHA-256 and git
// blob id, and tests/oaif5-conformance.test.mjs recomputes all three. This module
// imports nothing, so the studio layer stays free of Node built-ins and of any
// edge to services/ or tooling/ (architecture/boundaries.json).
//
// The bytes are a released upstream artefact, not an admission. Studio carries no
// rights clearance, no independent review and no release authorization for them;
// consumers_cutover stays NOT_AUTHORIZED and qualification stays NOT_RUN.
export const OAIF_AUTHORITY = {
 "release": "5.0.0",
 "origin_repository": "zarc-labs/OAIF",
 "commit": "f449a24253748631d7f4e4328a13a9897238bc16",
 "tree": "0209f4d6e6722ae3fb5472566213f774213a2fc6",
 "interface_format": "oaif/3.0.0",
 "canonical_profile": "oaif-canonical-json/1",
 "canonical_profile_version": "4.0.0",
 "schema_id_namespace": "https://zarc-labs.github.io/OAIF/schemas/4/",
 "schema_id_note": "The published $id family of every vendored schema lives under /schemas/4/ while the on-disk directory is the flat schemas/. An $id is a namespace, never a path in this tree, and nothing here resolves one.",
 "profile_format": "oaif.profiles/4.0.0",
 "readers": [
  "strict-json",
  "restricted-yaml"
 ],
 "input_modes": [
  "inline_text",
  "tracked_file",
  "inline_hex"
 ],
 "limits": {
  "maxSourceBytes": 1048576,
  "maxNesting": 48,
  "maxParsedNodes": 50000,
  "safeInt": 9007199254740991
 },
 "profiles": [
  "embedded",
  "realtime",
  "safety",
  "secure",
  "stateful",
  "stateless",
  "asynchronous",
  "streaming",
  "distributed",
  "adaptive",
  "ai",
  "agent",
  "robotics",
  "hpc",
  "accelerated",
  "iot",
  "cloud",
  "simulation",
  "diagnostics"
 ],
 "element_types": [
  "int8",
  "int16",
  "int32",
  "int64",
  "uint8",
  "uint16",
  "uint32",
  "uint64",
  "float16",
  "float32",
  "float64",
  "bfloat16",
  "decimal",
  "rational",
  "bool"
 ],
 "scalar_bases": [
  "int8",
  "int16",
  "int32",
  "int64",
  "uint8",
  "uint16",
  "uint32",
  "uint64",
  "float16",
  "float32",
  "float64",
  "bfloat16",
  "decimal",
  "rational"
 ],
 "member_kinds": [
  "property",
  "operation",
  "action",
  "event",
  "stream"
 ],
 "member_availability": [
  "required",
  "optional"
 ],
 "member_required_fields": {
  "action": [
   "kind",
   "input",
   "output",
   "feedback",
   "effect",
   "errors"
  ],
  "event": [
   "kind",
   "type"
  ],
  "operation": [
   "kind",
   "input",
   "output",
   "execution",
   "effect",
   "errors"
  ],
  "property": [
   "kind",
   "type",
   "access"
  ],
  "stream": [
   "kind",
   "type"
  ]
 },
 "named_type_forms": [
  "scalar",
  "text",
  "bytes",
  "record",
  "enum",
  "union",
  "sequence",
  "array",
  "map",
  "nullable",
  "tensor",
  "external"
 ],
 "outcomes": [
  "accepted",
  "succeeded",
  "rejected",
  "failed",
  "cancelled",
  "timeout",
  "unavailable",
  "invalid",
  "unauthorized",
  "stale",
  "unsupported",
  "conflict"
 ],
 "facet_keys": [
  "adaptation",
  "agent",
  "ai",
  "compute",
  "delivery",
  "diagnostics",
  "distribution",
  "resource",
  "robotics",
  "safety",
  "simulation",
  "state",
  "timing",
  "trust"
 ],
 "distribution_scopes": [
  "local",
  "vehicle",
  "edge",
  "cloud",
  "federated"
 ],
 "compute_devices": [
  "cpu",
  "gpu",
  "npu",
  "fpga",
  "dsp",
  "other"
 ],
 "profile_obligations": {
  "accelerated": {
   "required_facets": [
    "compute",
    "resource"
   ],
   "critical_path": false
  },
  "adaptive": {
   "required_facets": [
    "adaptation",
    "distribution",
    "trust"
   ],
   "critical_path": false
  },
  "agent": {
   "required_facets": [
    "agent",
    "trust"
   ],
   "critical_path": false
  },
  "ai": {
   "required_facets": [
    "ai",
    "resource"
   ],
   "critical_path": false
  },
  "asynchronous": {
   "required_facets": [
    "delivery"
   ],
   "critical_path": false
  },
  "cloud": {
   "required_facets": [
    "distribution",
    "delivery",
    "trust"
   ],
   "critical_path": false
  },
  "diagnostics": {
   "required_facets": [
    "diagnostics"
   ],
   "critical_path": false
  },
  "distributed": {
   "required_facets": [
    "distribution",
    "delivery",
    "trust"
   ],
   "critical_path": false
  },
  "embedded": {
   "required_facets": [
    "resource"
   ],
   "critical_path": false
  },
  "hpc": {
   "required_facets": [
    "compute",
    "resource"
   ],
   "critical_path": false
  },
  "iot": {
   "required_facets": [
    "distribution",
    "resource",
    "delivery"
   ],
   "critical_path": false
  },
  "realtime": {
   "required_facets": [
    "timing",
    "resource"
   ],
   "critical_path": true
  },
  "robotics": {
   "required_facets": [
    "robotics",
    "timing"
   ],
   "critical_path": false
  },
  "safety": {
   "required_facets": [
    "safety",
    "timing",
    "trust"
   ],
   "critical_path": true
  },
  "secure": {
   "required_facets": [
    "trust"
   ],
   "critical_path": false
  },
  "simulation": {
   "required_facets": [
    "simulation",
    "timing"
   ],
   "critical_path": false
  },
  "stateful": {
   "required_facets": [
    "state"
   ],
   "critical_path": false,
   "state_mode": "stateful",
   "conflicts_with": [
    "stateless"
   ]
  },
  "stateless": {
   "required_facets": [
    "state"
   ],
   "critical_path": false,
   "state_mode": "stateless",
   "conflicts_with": [
    "stateful"
   ]
  },
  "streaming": {
   "required_facets": [
    "delivery"
   ],
   "critical_path": false,
   "requires_member_kind": "stream"
  }
 },
 "placement_clauses": {
  "OAIF2-083": "Backpressure, continuity, persistence and dependency order MUST be ruled over the facet documents the schema admits, and no core field MUST be invented to hold them. A bounded block MUST declare a positive queue depth, a volatile store MUST NOT promise restore or reconcile recovery, a durable store MUST name its recovery class, and a cyclic or self-referential dependency graph MUST be refused.",
  "OAIF2-084": "The difference between two declarations sharing one id MUST be classified from a closed change vocabulary in which subtraction outranks addition, and MUST NOT be reported as a compatibility verdict. A configuration variant MUST hold one canonical key over its sorted duplicate-free profile list, and two declarations with different ids MUST be refused as different interfaces rather than read as evolution.",
  "OAIF2-085": "Each of the 29 software-defined-vehicle architecture classes MUST be describable as a placement carrying its substrates, its timing ceiling, its ownership boundary and the assumption a reader draws from it. A class MUST NOT be admitted without that assumption stated, and the placement relation MUST be a strict order, so no nesting chain loops back on itself.",
  "OAIF2-086": "A deployment MUST state the substrate each component runs on and the component it sits inside, and a placement MUST be refused where the class declares no admission for it or where the host substrate is not able to hold the guest substrate. Component names MUST be unique, self-nesting MUST be refused, and an empty deployment MUST be refused as describing nothing.",
  "OAIF2-087": "A placement's timing and state obligations MUST be read from the pinned contract it names and not from the deployment's own description, using the class order and mode set the interface schema declares. An obligation stricter than the ceiling of the class a component sits in MUST carry a stated reservation, and a contract pin this review was not given MUST be refused rather than reported as unchecked.",
  "OAIF2-088": "A dependency reaching outside the operator's ownership MUST be reported with the components it reaches through, and a deployment that declares a disconnected vehicle MUST NOT also place an externally owned component. An architecture coverage claim MUST stay at the state its cited evidence supports and MUST state the limit of its own claim; a described architecture MUST NOT be reported as a supported or exercised platform.",
  "OAIF2-089": "Evidence bytes MUST be read from the object the caller named and MUST NOT be read through a name that resolves to a different object. The size and modification time recorded for an artifact MUST come from the opened object before and after the read, and an artifact whose bytes do not match its own description MUST be refused. A platform without no-follow open flags MUST refuse a reparse point, a directory and a non-disk object by testing the opened handle, and MUST NOT fall back to an ordinary read."
 },
 "placement_enforcement": [
  "OAIF2-083=SEMANTIC",
  "OAIF2-084=SEMANTIC",
  "OAIF2-085=EXTERNAL",
  "OAIF2-086=EXTERNAL",
  "OAIF2-087=EXTERNAL",
  "OAIF2-088=MANUAL",
  "OAIF2-089=SEMANTIC"
 ],
 "artifact_status_classes": [
  "automation",
  "conformance",
  "governance",
  "informative",
  "normative"
 ],
 "timing_classes": [
  "hard",
  "firm",
  "soft",
  "best_effort"
 ],
 "sdv_class_claim": {
  "clause": "OAIF2-085",
  "claimed_count": 29,
  "enumerated_in_release_bytes": 0,
  "enumerating_paths": [],
  "enforcement": "EXTERNAL",
  "count_source": "specification/core.md",
  "count_source_sha256": "b9563a064b2a979a6249454b15af4a4d49d71b16dea9c0b45a8c7c4192af3516"
 },
 "evolution_vocabulary": {
  "clause": "OAIF2-084",
  "named_in_release_bytes": false,
  "naming_paths": []
 }
};

export const OAIF_CARRIER_PINS = Object.freeze({
 "corpus": {"originPath":"conformance/manifest.json","bytes":7622,"sha256":"680b9d4b5ffac20e5b08cdfe3f71a946845a30cfa60373a8990f5b5525e2f390","gitBlob":"379f81a18c838fdb0978c766e49c0424c81477a7"},
 "source:examples/adaptive_provider.yaml": {"originPath":"examples/adaptive_provider.yaml","bytes":907,"sha256":"98132077e8ac4d59e9d340b6b6a5cfeeabc50c1202ed72c905c1d55ae042d38e","gitBlob":"738beaba1e9b3c54bf50da9eb21b1af244cb60d7"},
 "source:examples/agent_catalog.yaml": {"originPath":"examples/agent_catalog.yaml","bytes":671,"sha256":"ff8a5ca9240328c7ad9900829b9838e09942695b968fb3e83669d474c5a853ad","gitBlob":"0b800bb2d368e1b9d8b5d2da893adb3b02082eb2"},
 "source:examples/ai_perception.yaml": {"originPath":"examples/ai_perception.yaml","bytes":1482,"sha256":"8be22e7e5455d1ef226628119d5b606acb802e774c871f7fe37f265358b61406","gitBlob":"fdeb59a28d1492b4cb64c4c3f93a18ba41ec9931"},
 "source:examples/compositions/mixed_system.json": {"originPath":"examples/compositions/mixed_system.json","bytes":1913,"sha256":"24c390dc0a2735fef74e81a08ed6a1c43ff7d5c0d7b35e6816c27e4ef42559b8","gitBlob":"1dd289960b16ab1c975b26ad6e0611c0831942dc"},
 "source:examples/embedded_speed.yaml": {"originPath":"examples/embedded_speed.yaml","bytes":766,"sha256":"b3dd3482d97d359a9903249b1b7700080801a92245b47068a597d45816528eae","gitBlob":"985149cfc2bff74f567b0a78d7d750ffe7ce5d79"},
 "source:examples/external_observation.yaml": {"originPath":"examples/external_observation.yaml","bytes":632,"sha256":"515b7bee8dd75234415a40d8359b9cddb2f65f6468215327bee08c7ae22aa0c5","gitBlob":"ea00107d0b09929cd3982a440ef56cb9b09e31ef"},
 "source:examples/fleet_events.yaml": {"originPath":"examples/fleet_events.yaml","bytes":911,"sha256":"f5a5537e5443565d3b14ed8256c59e4208408010ac88a2b19cd2e1c16252525d","gitBlob":"fb78eae20f8bb7269acb0544be0bd8048a2bf300"},
 "source:examples/iot_offline.yaml": {"originPath":"examples/iot_offline.yaml","bytes":659,"sha256":"22e47833dd17cdb5e25f77910f593076d53aa61444fcf5cf61ef8a9f6645a43b","gitBlob":"131dd82329a24fcd2f544a16817c51593e67b0ec"},
 "source:examples/observation.yaml": {"originPath":"examples/observation.yaml","bytes":269,"sha256":"108276b03ee422c1c3a3aefff43d74c48bee067ab2d1e3e1183483b6dbe9286f","gitBlob":"abc776e579971fea943ef9e8fe7b3f3d1e8f8d2c"},
 "source:examples/robot_observation.yaml": {"originPath":"examples/robot_observation.yaml","bytes":1339,"sha256":"03f9d0e16de582ea8e2d683a9961b4bcd9d1e71aa490d78d3bb10950f759cd0d","gitBlob":"45cc91d0b711433ad412a0183d539a7e890f46de"},
 "source:examples/safety_observation.yaml": {"originPath":"examples/safety_observation.yaml","bytes":963,"sha256":"1e5ed27f04b07cc4055c64909b799cfef31b4a277bebc0bbd8f6765a10365406","gitBlob":"5c1d3b47a57fa86a22adda5a37dac9723772dbb6"},
 "source:examples/simulator.yaml": {"originPath":"examples/simulator.yaml","bytes":1357,"sha256":"d14da832146b6efe82cdc266e6c512cfa9213c085a05c20d95fb9af808287c7d","gitBlob":"cf5e82d981749a3d5bc69dba0505d3c735603ff1"},
 "source:examples/stateful_config.yaml": {"originPath":"examples/stateful_config.yaml","bytes":909,"sha256":"08322307b11bbb764bf57ffd6e9f3d34e14612c9261a5c53d886bdd9af03703d","gitBlob":"969ae24746acceeaf2160d3f8c37434f3fbdf874"},
 "source:examples/structured_data.yaml": {"originPath":"examples/structured_data.yaml","bytes":1103,"sha256":"61e20d621cd3191a5ca70c28476c0d867d9f8a7b7e2f96f23106a57d5fe1be3d","gitBlob":"7b4edc4bc77b39d5b5277584d3b029e71ab42445"},
 "source:examples/temperature.binding.json": {"originPath":"examples/temperature.binding.json","bytes":621,"sha256":"bb84ee0dc168651eea0a58bf07cfc63d424460d8dc905ddb0abdfca83a8ae785","gitBlob":"565362cc3ee35ab6a267e9533f2fcdc8ee8ec93f"},
 "source:examples/temperature.json": {"originPath":"examples/temperature.json","bytes":347,"sha256":"0d96da4478ef3a73c2e08ad0505717b6a4ac6c8466fa91b72198c3483299acec","gitBlob":"01f11f4fcf8a16147f255df024b854e764cff2a3"},
 "source:examples/temperature.yaml": {"originPath":"examples/temperature.yaml","bytes":246,"sha256":"1163515f5b3ef590b2e949a35570ca5a05bb6b0f1a9e4da2164289d1f6eac927","gitBlob":"095357f9e61f5ed7c2b371be1065238e7e2c940a"},
 "source:examples/values/structured.json": {"originPath":"examples/values/structured.json","bytes":269,"sha256":"f5649fc826ffadf50c58d5328b5195ff6de3631ab4ce828035ac78356029c8bd","gitBlob":"7d43d56f6eb78cba1d00700aefd26a8996885568"},
 "source:examples/values/temperature.json": {"originPath":"examples/values/temperature.json","bytes":85,"sha256":"9df88faac811928334e4feee1dfe8878d0e5277f5c758270c3cfef86e80c3f17","gitBlob":"ba6563bf1276891482a94a879dbd9ad826db6d98"},
 "vector:OAIF-CAN-001": {"originPath":"conformance/vectors/OAIF-CAN-001.json","bytes":588,"sha256":"7b8c9b929feb5b415c331dd0a2ac64b18b3db532849138471d4ff6d75448a57a","gitBlob":"1edc902f70597e1e720249eda73e45799aee7bd7"},
 "vector:OAIF-CAN-002": {"originPath":"conformance/vectors/OAIF-CAN-002.json","bytes":825,"sha256":"49a8611c3bac3f256b267925056ffd251f8a79f2f8b5d025e3694437d044402f","gitBlob":"1fa6e6c254bd8280d04f1e1917504349cfeeeeba"},
 "vector:OAIF-CAN-003": {"originPath":"conformance/vectors/OAIF-CAN-003.json","bytes":748,"sha256":"a3ac75b28cebbfe3b69e14397005e284254594deaa9edcb1fe9fd9751c1e5006","gitBlob":"7d3139683f50c2b49171d4bc9b71d3333ac1899f"},
 "vector:OAIF-CAN-004": {"originPath":"conformance/vectors/OAIF-CAN-004.json","bytes":763,"sha256":"d082dfad486bc808f501e11bac552ceac36b9252bc0120df477fb3ee9d57721e","gitBlob":"5a24fb5f825070a6b0ee4b79956e5d9df3399058"},
 "vector:OAIF-CAN-005": {"originPath":"conformance/vectors/OAIF-CAN-005.json","bytes":625,"sha256":"15416363f402a29bd876ec713fb1b25f4d0e695700ec8d198086a41c562b047e","gitBlob":"7eaa4ce7e5d9c86d0f6e9821a0558058aa58e8df"},
 "vector:OAIF-CAN-006": {"originPath":"conformance/vectors/OAIF-CAN-006.json","bytes":625,"sha256":"9356794e5c59acbeb83bdc2eb445e92c995447c00eece7f7949860ec787af205","gitBlob":"d8d40aeee415dd20713edacc4bf045ddddc860bd"},
 "vector:OAIF-CAN-007": {"originPath":"conformance/vectors/OAIF-CAN-007.json","bytes":628,"sha256":"15b7b35c56f36e947d7ba5f6db17e31693d77d844145b927a20e96130caa4f6e","gitBlob":"c539487017e4b9c9c8a2285bceb92e2b94d26d37"},
 "vector:OAIF-CAN-008": {"originPath":"conformance/vectors/OAIF-CAN-008.json","bytes":665,"sha256":"d651ce9b734fbcbf7c26f47e30952aa4608d5ca17c3d2bf22b3a6db310236669","gitBlob":"d4e9cfc3637ec1e3ec70804f6a87b0afed1164b7"},
 "vector:OAIF-CAN-009": {"originPath":"conformance/vectors/OAIF-CAN-009.json","bytes":659,"sha256":"9d491d5b443588f388878b538d83cd9b2e5452aaa6aa56fb1a6b839cd39d90d6","gitBlob":"492c0d0987dc08734c98b35e547cd7e798463024"},
 "vector:OAIF-CAN-010": {"originPath":"conformance/vectors/OAIF-CAN-010.json","bytes":710,"sha256":"357e0439ec91beb07fc9357e0fa3e36d3630fd1a2a0eb42a7ab1c35d431cb203","gitBlob":"fa73affe4964d5874fced26ebec1f05582527ed1"},
 "vector:OAIF-CAN-011": {"originPath":"conformance/vectors/OAIF-CAN-011.json","bytes":763,"sha256":"5f352ac504b716428caae1dce075bd68698c4f588883d64a6bd878c125d7234e","gitBlob":"5e724104ff9011a49f2abdbd606c633b57958673"},
 "vector:OAIF-CAN-012": {"originPath":"conformance/vectors/OAIF-CAN-012.json","bytes":847,"sha256":"c5672a7cc30c686f0baa16988aa67d40f31943b6a9696624b1297f000ba35689","gitBlob":"5c0bae6336fb83d8a93d4330e6b6c2d0b4255c12"},
 "vector:OAIF-CAN-013": {"originPath":"conformance/vectors/OAIF-CAN-013.json","bytes":766,"sha256":"bb184b13118b4c95e8b2fcf6ea6a47b8286e5ee2d219ca16abe5459138766f7f","gitBlob":"46a0509d89332c97b3162b31a29c625706c41cb3"},
 "vector:OAIF-CAN-014": {"originPath":"conformance/vectors/OAIF-CAN-014.json","bytes":788,"sha256":"9cddd46898802231bff2f26963259770e35257a985198a467a96dd0f41a81686","gitBlob":"8f52c8be9de430b82ab51e082966bf762303c247"},
 "vector:OAIF-CAN-015": {"originPath":"conformance/vectors/OAIF-CAN-015.json","bytes":849,"sha256":"c593ed588d5386eceffe6dd3a4f5fdd149b4ce015c8c7292e36b24ca4e02560a","gitBlob":"3655514bbebffab1983de2336f6ba4cc19fea0a7"},
 "vector:OAIF-CAN-016": {"originPath":"conformance/vectors/OAIF-CAN-016.json","bytes":740,"sha256":"7a9c37e76b6b22b4c6857423ee47e4473e303c4eac879e64e8270b4b0d630d90","gitBlob":"f017e80df954ea0e72873badf448e643240beb23"},
 "vector:OAIF-CAN-017": {"originPath":"conformance/vectors/OAIF-CAN-017.json","bytes":1492,"sha256":"53796cf60788a965f0c82b46f3757eff6826ec146cbc7314fbf1385b40bf225a","gitBlob":"4129354989332d147cbbdaca23a11be73037ac21"},
 "vector:OAIF-CAN-018": {"originPath":"conformance/vectors/OAIF-CAN-018.json","bytes":1383,"sha256":"40d6066aed3d4d8671f57041386a86f9d3c5aba74913b230d1f232fca7aa50d1","gitBlob":"062c0c6662cb8a69a07458b03ccc4d5ef4c1012a"},
 "vector:OAIF-CAN-019": {"originPath":"conformance/vectors/OAIF-CAN-019.json","bytes":2277,"sha256":"3770517d6c7231a5811e58bdfb76fc24c5084de1316699dee253f67d100eb3f4","gitBlob":"3ed4053786b9179e3f0f56b8afc8e5e675d52b08"},
 "vector:OAIF-CAN-020": {"originPath":"conformance/vectors/OAIF-CAN-020.json","bytes":4945,"sha256":"2b8a88dabf7adf2144869b3d1017c382301b1c7217d43cef412622394ce691c6","gitBlob":"f89f32cbfc5369f598381df18e180eaaefd54ed5"},
 "vector:OAIF-CAN-021": {"originPath":"conformance/vectors/OAIF-CAN-021.json","bytes":1603,"sha256":"6823ed0bfd165d935d5e41d979c7bbaa53e2539532cd656b0a04336e99ada883","gitBlob":"72f38122f8449cb3672022746ba09ef606e4df29"},
 "vector:OAIF-CAN-022": {"originPath":"conformance/vectors/OAIF-CAN-022.json","bytes":3029,"sha256":"abf5f9ee287005c981a0552ca9a65afa047fd7aded2b50bd5fd96d04d14e5cbf","gitBlob":"16fea95d97a4746c5c82d7f8791f8d9ea4efe7ea"},
 "vector:OAIF-REF-001": {"originPath":"conformance/vectors/OAIF-REF-001.json","bytes":578,"sha256":"59e14a9c5b8bbe0e32f75c7a12f12b572052f4fd702246d06b48a17d19e79ab3","gitBlob":"47651316b043743b2e3be941e2d29b92450470e5"},
 "vector:OAIF-REF-002": {"originPath":"conformance/vectors/OAIF-REF-002.json","bytes":662,"sha256":"e8a65f1e51e782fd7ec07e2303e26fa75cc92d05693540dfa0be7a638fb600c7","gitBlob":"dafd315118b79e8d1ba0dd50caac55e85093fce9"},
 "vector:OAIF-REF-003": {"originPath":"conformance/vectors/OAIF-REF-003.json","bytes":648,"sha256":"3545cde3e20a5fb00a364befcc48a82a3f5a1f9bb2135548560ac34efeb05eeb","gitBlob":"bc85650ab159ae43993b4e2a1dd041e41aaee700"},
 "vector:OAIF-REF-004": {"originPath":"conformance/vectors/OAIF-REF-004.json","bytes":676,"sha256":"1200e50cf6ecae06be0d3ddba13f591930cb6dc5f543ed9202509405402c87cd","gitBlob":"c6c6852834e091ae4e63c6df50a21714a43461fb"},
 "vector:OAIF-REF-005": {"originPath":"conformance/vectors/OAIF-REF-005.json","bytes":645,"sha256":"1c697d8ddb20dd47469be40f1577948f86c11cb262e4502b6261b9b3ba0d27cc","gitBlob":"cc228fe3eeba678fdc62c2818bb11132efe8895f"},
 "vector:OAIF-REF-006": {"originPath":"conformance/vectors/OAIF-REF-006.json","bytes":685,"sha256":"a219a481f4f0e80c981bd38ff9fd949c709ddb87955d5a87d1203576ae0a702e","gitBlob":"f632e35aa9379edb860ccd73b7d760892e8af053"},
 "vector:OAIF-REF-007": {"originPath":"conformance/vectors/OAIF-REF-007.json","bytes":637,"sha256":"6adecd92c7a357d73875a52a7485242b2732737f2cd09096d01e35744eeb42c5","gitBlob":"819ea5cfc444d13935da85c87c6912b3db8ad305"},
 "vector:OAIF-REF-008": {"originPath":"conformance/vectors/OAIF-REF-008.json","bytes":621,"sha256":"c6944ff8c732c3b4f751f7bec267cffff2b8b6338ca2f6a62203ddf512a9108f","gitBlob":"1c9ef607dfe9c41de6ad69cbce55d9d799aa70b1"},
 "vector:OAIF-REF-009": {"originPath":"conformance/vectors/OAIF-REF-009.json","bytes":606,"sha256":"125e029371dbf4c8f86188aadd1bad13ddb4b613d7f2896008f7620cbb5be6c8","gitBlob":"3482ebfe4020993cde2796345a5d679be41c63c1"},
 "vector:OAIF-REF-010": {"originPath":"conformance/vectors/OAIF-REF-010.json","bytes":634,"sha256":"288df7d4f5675adf8d0c5c578a130b3ef82e2f04f65fa2ba172e97da24410dae","gitBlob":"9b1729f5f14546b65622755d009ef113f662e9e5"},
 "vector:OAIF-REF-011": {"originPath":"conformance/vectors/OAIF-REF-011.json","bytes":651,"sha256":"d61bef59b1261df568dbfa9fe905cf9812335a6da54ec64994559dcc2b85a57a","gitBlob":"878c78f9a90dd18dcc6591d41a97f9feaae90d18"},
 "vector:OAIF-REF-012": {"originPath":"conformance/vectors/OAIF-REF-012.json","bytes":625,"sha256":"cccf371ba3c6521cfcd9c13469903ba823be484ccbe464073686b8b5b4ae0c06","gitBlob":"a095759a78ffec512782332d657f9f16be0fbcec"},
 "vector:OAIF-REF-013": {"originPath":"conformance/vectors/OAIF-REF-013.json","bytes":1334,"sha256":"09f4773cb61dd5fe64b06f2d625a61854188a4a6132b0d19e34f2d8ca689015b","gitBlob":"cd98b1ff0276a846240ea97abe61dde12b828819"}
});

const PAYLOADS = {
 "corpus": "{\"corpus\":\"oaif-conformance-corpus\",\"counts\":{\"accept\":22,\"refuse\":13,\"total\":35},\"digest_input\":\"each entry's sha256 pins the vector file's own bytes as shipped: the canonical UTF-8 JSON document plus a single trailing LF as the file delimiter\",\"disclaimer\":\"Derivation vectors for the declared OAIF canonical JSON representation. This corpus is not a qualification, a conformance certificate, an approval or evidence of production readiness; matching every vector proves byte-identical canonicalisation and nothing else.\",\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"profile\":\"oaif-canonical-json/1\",\"profile_version\":\"4.0.0\",\"status\":\"PROPOSED / REVIEW ONLY / NON-NORMATIVE\",\"vectors\":[{\"octets\":588,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-001.json\",\"reader\":\"strict-json\",\"sha256\":\"7b8c9b929feb5b415c331dd0a2ac64b18b3db532849138471d4ff6d75448a57a\",\"vector\":\"OAIF-CAN-001\"},{\"octets\":825,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-002.json\",\"reader\":\"strict-json\",\"sha256\":\"49a8611c3bac3f256b267925056ffd251f8a79f2f8b5d025e3694437d044402f\",\"vector\":\"OAIF-CAN-002\"},{\"octets\":748,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-003.json\",\"reader\":\"strict-json\",\"sha256\":\"a3ac75b28cebbfe3b69e14397005e284254594deaa9edcb1fe9fd9751c1e5006\",\"vector\":\"OAIF-CAN-003\"},{\"octets\":763,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-004.json\",\"reader\":\"strict-json\",\"sha256\":\"d082dfad486bc808f501e11bac552ceac36b9252bc0120df477fb3ee9d57721e\",\"vector\":\"OAIF-CAN-004\"},{\"octets\":625,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-005.json\",\"reader\":\"strict-json\",\"sha256\":\"15416363f402a29bd876ec713fb1b25f4d0e695700ec8d198086a41c562b047e\",\"vector\":\"OAIF-CAN-005\"},{\"octets\":625,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-006.json\",\"reader\":\"strict-json\",\"sha256\":\"9356794e5c59acbeb83bdc2eb445e92c995447c00eece7f7949860ec787af205\",\"vector\":\"OAIF-CAN-006\"},{\"octets\":628,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-007.json\",\"reader\":\"strict-json\",\"sha256\":\"15b7b35c56f36e947d7ba5f6db17e31693d77d844145b927a20e96130caa4f6e\",\"vector\":\"OAIF-CAN-007\"},{\"octets\":665,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-008.json\",\"reader\":\"strict-json\",\"sha256\":\"d651ce9b734fbcbf7c26f47e30952aa4608d5ca17c3d2bf22b3a6db310236669\",\"vector\":\"OAIF-CAN-008\"},{\"octets\":659,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-009.json\",\"reader\":\"strict-json\",\"sha256\":\"9d491d5b443588f388878b538d83cd9b2e5452aaa6aa56fb1a6b839cd39d90d6\",\"vector\":\"OAIF-CAN-009\"},{\"octets\":710,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-010.json\",\"reader\":\"strict-json\",\"sha256\":\"357e0439ec91beb07fc9357e0fa3e36d3630fd1a2a0eb42a7ab1c35d431cb203\",\"vector\":\"OAIF-CAN-010\"},{\"octets\":763,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-011.json\",\"reader\":\"strict-json\",\"sha256\":\"5f352ac504b716428caae1dce075bd68698c4f588883d64a6bd878c125d7234e\",\"vector\":\"OAIF-CAN-011\"},{\"octets\":847,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-012.json\",\"reader\":\"strict-json\",\"sha256\":\"c5672a7cc30c686f0baa16988aa67d40f31943b6a9696624b1297f000ba35689\",\"vector\":\"OAIF-CAN-012\"},{\"octets\":766,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-013.json\",\"reader\":\"strict-json\",\"sha256\":\"bb184b13118b4c95e8b2fcf6ea6a47b8286e5ee2d219ca16abe5459138766f7f\",\"vector\":\"OAIF-CAN-013\"},{\"octets\":788,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-014.json\",\"reader\":\"strict-json\",\"sha256\":\"9cddd46898802231bff2f26963259770e35257a985198a467a96dd0f41a81686\",\"vector\":\"OAIF-CAN-014\"},{\"octets\":849,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-015.json\",\"reader\":\"strict-json\",\"sha256\":\"c593ed588d5386eceffe6dd3a4f5fdd149b4ce015c8c7292e36b24ca4e02560a\",\"vector\":\"OAIF-CAN-015\"},{\"octets\":740,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-016.json\",\"reader\":\"strict-json\",\"sha256\":\"7a9c37e76b6b22b4c6857423ee47e4473e303c4eac879e64e8270b4b0d630d90\",\"vector\":\"OAIF-CAN-016\"},{\"octets\":1492,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-017.json\",\"reader\":\"strict-json\",\"sha256\":\"53796cf60788a965f0c82b46f3757eff6826ec146cbc7314fbf1385b40bf225a\",\"vector\":\"OAIF-CAN-017\"},{\"octets\":1383,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-018.json\",\"reader\":\"strict-json\",\"sha256\":\"40d6066aed3d4d8671f57041386a86f9d3c5aba74913b230d1f232fca7aa50d1\",\"vector\":\"OAIF-CAN-018\"},{\"octets\":2277,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-019.json\",\"reader\":\"strict-json\",\"sha256\":\"3770517d6c7231a5811e58bdfb76fc24c5084de1316699dee253f67d100eb3f4\",\"vector\":\"OAIF-CAN-019\"},{\"octets\":4945,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-020.json\",\"reader\":\"strict-json\",\"sha256\":\"2b8a88dabf7adf2144869b3d1017c382301b1c7217d43cef412622394ce691c6\",\"vector\":\"OAIF-CAN-020\"},{\"octets\":1603,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-021.json\",\"reader\":\"restricted-yaml\",\"sha256\":\"6823ed0bfd165d935d5e41d979c7bbaa53e2539532cd656b0a04336e99ada883\",\"vector\":\"OAIF-CAN-021\"},{\"octets\":3029,\"outcome\":\"ACCEPT\",\"path\":\"vectors/OAIF-CAN-022.json\",\"reader\":\"restricted-yaml\",\"sha256\":\"abf5f9ee287005c981a0552ca9a65afa047fd7aded2b50bd5fd96d04d14e5cbf\",\"vector\":\"OAIF-CAN-022\"},{\"octets\":578,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-001.json\",\"reader\":\"strict-json\",\"sha256\":\"59e14a9c5b8bbe0e32f75c7a12f12b572052f4fd702246d06b48a17d19e79ab3\",\"vector\":\"OAIF-REF-001\"},{\"octets\":662,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-002.json\",\"reader\":\"strict-json\",\"sha256\":\"e8a65f1e51e782fd7ec07e2303e26fa75cc92d05693540dfa0be7a638fb600c7\",\"vector\":\"OAIF-REF-002\"},{\"octets\":648,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-003.json\",\"reader\":\"strict-json\",\"sha256\":\"3545cde3e20a5fb00a364befcc48a82a3f5a1f9bb2135548560ac34efeb05eeb\",\"vector\":\"OAIF-REF-003\"},{\"octets\":676,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-004.json\",\"reader\":\"strict-json\",\"sha256\":\"1200e50cf6ecae06be0d3ddba13f591930cb6dc5f543ed9202509405402c87cd\",\"vector\":\"OAIF-REF-004\"},{\"octets\":645,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-005.json\",\"reader\":\"strict-json\",\"sha256\":\"1c697d8ddb20dd47469be40f1577948f86c11cb262e4502b6261b9b3ba0d27cc\",\"vector\":\"OAIF-REF-005\"},{\"octets\":685,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-006.json\",\"reader\":\"strict-json\",\"sha256\":\"a219a481f4f0e80c981bd38ff9fd949c709ddb87955d5a87d1203576ae0a702e\",\"vector\":\"OAIF-REF-006\"},{\"octets\":637,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-007.json\",\"reader\":\"strict-json\",\"sha256\":\"6adecd92c7a357d73875a52a7485242b2732737f2cd09096d01e35744eeb42c5\",\"vector\":\"OAIF-REF-007\"},{\"octets\":621,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-008.json\",\"reader\":\"strict-json\",\"sha256\":\"c6944ff8c732c3b4f751f7bec267cffff2b8b6338ca2f6a62203ddf512a9108f\",\"vector\":\"OAIF-REF-008\"},{\"octets\":606,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-009.json\",\"reader\":\"strict-json\",\"sha256\":\"125e029371dbf4c8f86188aadd1bad13ddb4b613d7f2896008f7620cbb5be6c8\",\"vector\":\"OAIF-REF-009\"},{\"octets\":634,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-010.json\",\"reader\":\"strict-json\",\"sha256\":\"288df7d4f5675adf8d0c5c578a130b3ef82e2f04f65fa2ba172e97da24410dae\",\"vector\":\"OAIF-REF-010\"},{\"octets\":651,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-011.json\",\"reader\":\"strict-json\",\"sha256\":\"d61bef59b1261df568dbfa9fe905cf9812335a6da54ec64994559dcc2b85a57a\",\"vector\":\"OAIF-REF-011\"},{\"octets\":625,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-012.json\",\"reader\":\"strict-json\",\"sha256\":\"cccf371ba3c6521cfcd9c13469903ba823be484ccbe464073686b8b5b4ae0c06\",\"vector\":\"OAIF-REF-012\"},{\"octets\":1334,\"outcome\":\"REFUSE\",\"path\":\"vectors/OAIF-REF-013.json\",\"reader\":\"strict-json\",\"sha256\":\"09f4773cb61dd5fe64b06f2d625a61854188a4a6132b0d19e34f2d8ca689015b\",\"vector\":\"OAIF-REF-013\"}]}\n",
 "source:examples/adaptive_provider.yaml": "format: oaif/3.0.0\nid: org.example.synthetic_adaptive\nversion: 1.0.0\ndescription: Declarative approved-only provider selection; no automatic deployment.\nmembers:\n  value:\n    kind: property\n    type: uint32\n    access: read\nprofiles:\n- adaptive\n- distributed\n- secure\nfacets:\n  adaptation:\n    mode: approved_only\n    allowed_changes:\n    - provider\n    - binding\n    fallback: Use approved local provider or return unavailable\n    evidence_ref: synthetic:planned-not-qualified\n  distribution:\n    scope: vehicle\n    connectivity: intermittent\n    discovery: dynamic\n    partition: local_fallback\n  trust:\n    identity: mutual\n    policy_ref: example-policy:review-only\n    integrity: true\n    confidentiality: true\n    audit: true\n    revocation: required\n  delivery:\n    reliability: best_effort\n    ordering: per_source\n    queue_depth: 8\n    history: 1\n    overflow: drop_oldest\n    deduplication: none\n",
 "source:examples/agent_catalog.yaml": "format: oaif/3.0.0\nid: org.example.agent_catalog\nversion: 1.0.0\ndescription: Read-only synthetic capability catalog for authorized tools.\ntypes:\n  Summary:\n    kind: text\n    max_bytes: 1024\nmembers:\n  describe:\n    kind: operation\n    input: unit\n    output: Summary\n    execution: sync\n    effect: read_only\n    errors: {}\nprofiles:\n- agent\n- secure\n- stateless\nfacets:\n  agent:\n    exposed_members:\n    - describe\n    approval: read_only\n    policy_ref: synthetic:catalog-policy\n  trust:\n    identity: mutual\n    policy_ref: example-policy:review-only\n    integrity: true\n    confidentiality: true\n    audit: true\n    revocation: required\n  state:\n    mode: stateless\n",
 "source:examples/ai_perception.yaml": "format: oaif/3.0.0\nid: org.example.synthetic_detection\nversion: 1.0.0\ndescription: Illustrative offline model inference over synthetic images.\ntypes:\n  Image:\n    kind: tensor\n    element: uint8\n    shape:\n    - 480\n    - 640\n    - 3\n    layout: row_major\n  Score:\n    kind: scalar\n    base: float32\n    range:\n    - '0'\n    - '1'\n  Result:\n    kind: record\n    fields:\n      score:\n        type: Score\n        required: true\n      valid:\n        type: bool\n        required: true\nmembers:\n  detect:\n    kind: operation\n    input: Image\n    output: Result\n    execution: async\n    effect: read_only\n    errors: {}\nprofiles:\n- ai\n- accelerated\n- hpc\n- asynchronous\nfacets:\n  resource:\n    max_payload_bytes: 1048576\n    max_memory_bytes: 16777216\n    max_concurrency: 2\n    allocation: bounded\n  ai:\n    model_format: ONNX\n    model_ref: synthetic:model-not-supplied\n    model_version: 1.0.0\n    artifact_sha256: '0000000000000000000000000000000000000000000000000000000000000000'\n    intended_use: Offline demonstration only\n    uncertainty: Detection confidence is a score, not guaranteed correctness\n    fallback: Return unavailable\n  compute:\n    devices:\n    - cpu\n    - gpu\n    - npu\n    transfer: shared\n    synchronization: fence\n    lifetime: owner_retained\n    max_inflight: 2\n    fallback: Refuse unsupported buffer or device\n  delivery:\n    reliability: reliable\n    ordering: per_source\n    queue_depth: 8\n    history: 1\n    overflow: drop_oldest\n    deduplication: none\n",
 "source:examples/compositions/mixed_system.json": "{\n  \"format\": \"oaif.composition/4.0.0\",\n  \"id\": \"org.example.mixed_system\",\n  \"version\": \"1.0.0\",\n  \"description\": \"Synthetic heterogeneous integration review; no deployment or runtime approval.\",\n  \"contracts\": {\n    \"Speed\": {\n      \"id\": \"org.example.bench_wheel_speed\",\n      \"version\": \"1.0.0\",\n      \"sha256\": \"46dde647843da65aa0b3cb88d8cdb14991ed93a235d375f0374effe22938e529\"\n    },\n    \"Perception\": {\n      \"id\": \"org.example.synthetic_detection\",\n      \"version\": \"1.0.0\",\n      \"sha256\": \"771f685e9e5d142f1cefcb68181564a9e5b8621c4e02560a7787d623638aa776\"\n    },\n    \"Fleet\": {\n      \"id\": \"org.example.fleet_events\",\n      \"version\": \"1.0.0\",\n      \"sha256\": \"9ad66026140bedc1839004bf6bc5dfb2ba4465ec84f7105d5f293adda157dfe2\"\n    },\n    \"External\": {\n      \"id\": \"org.example.external_observation\",\n      \"version\": \"1.0.0\",\n      \"sha256\": \"0afaa0310ec331e5a0b1bf8159ed0c839e43d1b744f0e8f0b8471da7661ac738\"\n    }\n  },\n  \"components\": {\n    \"Sensor\": {\n      \"provides\": [\n        \"Speed\"\n      ],\n      \"requires\": []\n    },\n    \"Compute\": {\n      \"provides\": [\n        \"Perception\"\n      ],\n      \"requires\": [\n        \"Speed\"\n      ]\n    },\n    \"Gateway\": {\n      \"provides\": [\n        \"Fleet\"\n      ],\n      \"requires\": [\n        \"Perception\",\n        \"External\"\n      ]\n    },\n    \"ExternalProvider\": {\n      \"provides\": [\n        \"External\"\n      ],\n      \"requires\": []\n    },\n    \"Cloud\": {\n      \"provides\": [],\n      \"requires\": [\n        \"Fleet\"\n      ]\n    }\n  },\n  \"connections\": [\n    {\n      \"provider\": \"Sensor\",\n      \"consumer\": \"Compute\",\n      \"contract\": \"Speed\"\n    },\n    {\n      \"provider\": \"Compute\",\n      \"consumer\": \"Gateway\",\n      \"contract\": \"Perception\"\n    },\n    {\n      \"provider\": \"ExternalProvider\",\n      \"consumer\": \"Gateway\",\n      \"contract\": \"External\"\n    },\n    {\n      \"provider\": \"Gateway\",\n      \"consumer\": \"Cloud\",\n      \"contract\": \"Fleet\"\n    }\n  ]\n}\n",
 "source:examples/embedded_speed.yaml": "format: oaif/3.0.0\nid: org.example.bench_wheel_speed\nversion: 1.0.0\ndescription: Synthetic bench wheel-speed samples; no actual vehicle control.\nmembers:\n  speed:\n    kind: stream\n    type: uint16\n    unit: km/h\n    range:\n    - '0'\n    - '400'\nprofiles:\n- embedded\n- realtime\n- streaming\nfacets:\n  resource:\n    max_payload_bytes: 16\n    max_memory_bytes: 4096\n    max_concurrency: 1\n    allocation: static\n  timing:\n    class: hard\n    clock:\n      id: local_mono\n      kind: monotonic\n    deadline_ns: '5000000'\n    freshness_ns: '20000000'\n    jitter_ns: '1000000'\n    period_ns: '10000000'\n    on_miss: discard\n  delivery:\n    reliability: best_effort\n    ordering: per_source\n    queue_depth: 8\n    history: 1\n    overflow: drop_oldest\n    deduplication: none\n",
 "source:examples/external_observation.yaml": "format: oaif/3.0.0\nid: org.example.external_observation\nversion: \"1.0.0\"\ndescription: Observation whose content uses an independently specified external format.\ntypes:\n  ExternalObservation:\n    kind: external\n    artifact:\n      uri: urn:example:synthetic-observation-schema\n      version: \"3.2\"\n      sha256: \"1111111111111111111111111111111111111111111111111111111111111111\"\n    selector: Observation\n    media_type: application/octet-stream\n    max_bytes: 4096\nmembers:\n  observation:\n    kind: event\n    type: ExternalObservation\n  diagnostic_note:\n    kind: property\n    type: bool\n    access: read\n    availability: optional\n",
 "source:examples/fleet_events.yaml": "format: oaif/3.0.0\nid: org.example.fleet_events\nversion: 1.0.0\ndescription: Synthetic cloud telemetry events.\ntypes:\n  Health:\n    kind: enum\n    values:\n      ok: 0\n      degraded: 1\n      unavailable: 2\nmembers:\n  health:\n    kind: event\n    type: Health\nprofiles:\n- cloud\n- distributed\n- secure\n- diagnostics\nfacets:\n  distribution:\n    scope: cloud\n    connectivity: connected\n    discovery: startup\n    partition: reject\n  delivery:\n    reliability: reliable\n    ordering: per_source\n    queue_depth: 8\n    history: 1\n    overflow: drop_oldest\n    deduplication: none\n  trust:\n    identity: mutual\n    policy_ref: example-policy:review-only\n    integrity: true\n    confidentiality: true\n    audit: true\n    revocation: required\n  diagnostics:\n    health_semantics: Synthetic health category\n    correlation: provider-local opaque event identifier\n    redaction_policy: No vehicle identity or personal data\n",
 "source:examples/iot_offline.yaml": "format: oaif/3.0.0\nid: org.example.offline_sensor\nversion: 1.0.0\ndescription: Intermittently connected synthetic temperature sensor.\nmembers:\n  temperature:\n    kind: stream\n    type: int16\n    unit: Cel\n    range:\n    - '-40'\n    - '85'\nprofiles:\n- iot\n- embedded\n- streaming\nfacets:\n  resource:\n    max_payload_bytes: 8\n    max_memory_bytes: 4096\n    max_concurrency: 1\n    allocation: static\n  distribution:\n    scope: edge\n    connectivity: intermittent\n    discovery: static\n    partition: store_forward\n  delivery:\n    reliability: best_effort\n    ordering: per_source\n    queue_depth: 8\n    history: 1\n    overflow: drop_oldest\n    deduplication: none\n",
 "source:examples/observation.yaml": "format: oaif/3.0.0\nid: org.example.wire_observation\nversion: \"1.0.0\"\ndescription: Synthetic non-actuating scalar observation for contract wire examples.\nmembers:\n  count:\n    kind: property\n    type: uint32\n    access: read\n  observed:\n    kind: event\n    type: uint32\n",
 "source:examples/robot_observation.yaml": "format: oaif/3.0.0\nid: org.example.robot_pose\nversion: 1.0.0\ndescription: Synthetic robot pose observation, not an actuation interface.\ntypes:\n  Metres:\n    kind: scalar\n    base: float32\n    unit: m\n    range:\n    - '-10'\n    - '10'\n  Pose:\n    kind: record\n    fields:\n      x:\n        type: Metres\n        required: true\n      y:\n        type: Metres\n        required: true\n      z:\n        type: Metres\n        required: true\nmembers:\n  pose:\n    kind: stream\n    type: Pose\nprofiles:\n- robotics\n- realtime\n- streaming\n- secure\nfacets:\n  robotics:\n    frames:\n    - world\n    - base\n    reference_frame: world\n    convention: right-handed Cartesian metres\n    time_semantics: Sample production clock\n  timing:\n    class: firm\n    clock:\n      id: local_mono\n      kind: monotonic\n    deadline_ns: '5000000'\n    freshness_ns: '20000000'\n    jitter_ns: '1000000'\n    period_ns: '10000000'\n    on_miss: discard\n  resource:\n    max_payload_bytes: 65536\n    max_memory_bytes: 262144\n    max_concurrency: 4\n    allocation: bounded\n  delivery:\n    reliability: best_effort\n    ordering: per_source\n    queue_depth: 8\n    history: 1\n    overflow: drop_oldest\n    deduplication: none\n  trust:\n    identity: mutual\n    policy_ref: example-policy:review-only\n    integrity: true\n    confidentiality: true\n    audit: true\n    revocation: required\n",
 "source:examples/safety_observation.yaml": "format: oaif/3.0.0\nid: org.example.safety_review\nversion: 1.0.0\ndescription: Synthetic safety-related observation; no actual safety claim.\nmembers:\n  health:\n    kind: property\n    type: bool\n    access: read\nprofiles:\n- safety\n- realtime\n- embedded\n- secure\nfacets:\n  resource:\n    max_payload_bytes: 8\n    max_memory_bytes: 4096\n    max_concurrency: 1\n    allocation: static\n  timing:\n    class: hard\n    clock:\n      id: local_mono\n      kind: monotonic\n    deadline_ns: '5000000'\n    freshness_ns: '20000000'\n    jitter_ns: '1000000'\n    period_ns: '10000000'\n    on_miss: discard\n  trust:\n    identity: mutual\n    policy_ref: example-policy:review-only\n    integrity: true\n    confidentiality: true\n    audit: true\n    revocation: required\n  safety:\n    context: Synthetic bench only\n    assumptions:\n    - No connection to physical actuators\n    failure_response: Mark unavailable, no physical action\n    evidence_ref: planned:independent-assurance-not-run\n",
 "source:examples/simulator.yaml": "format: oaif/3.0.0\nid: org.example.simulation_job\nversion: 1.0.0\ndescription: Synthetic long-running simulation job.\ntypes:\n  Scenario:\n    kind: text\n    max_bytes: 128\n  Result:\n    kind: record\n    fields:\n      success:\n        type: bool\n        required: true\n      steps:\n        type: uint32\n        required: true\nmembers:\n  run:\n    kind: action\n    input: Scenario\n    output: Result\n    feedback: uint8\n    effect: read_only\n    errors: {}\nprofiles:\n- simulation\n- asynchronous\n- stateful\nfacets:\n  simulation:\n    time_mode: virtual\n    seed: '123'\n    replay: deterministic_required\n    scenario_ref: synthetic:bench\n  timing:\n    class: soft\n    clock:\n      id: virtual_sim\n      kind: simulation\n    deadline_ns: '5000000'\n    freshness_ns: '20000000'\n    jitter_ns: '1000000'\n    period_ns: '10000000'\n    on_miss: discard\n  delivery:\n    reliability: reliable\n    ordering: per_source\n    queue_depth: 8\n    history: 1\n    overflow: drop_oldest\n    deduplication: none\n  state:\n    mode: stateful\n    states:\n    - idle\n    - running\n    - done\n    initial: idle\n    system_events:\n    - complete\n    - reset\n    transitions:\n    - from: idle\n      trigger: run\n      to: running\n    - from: running\n      trigger: complete\n      to: done\n    - from: done\n      trigger: reset\n      to: idle\n    persistence: volatile\n    recovery: reset\n",
 "source:examples/stateful_config.yaml": "format: oaif/3.0.0\nid: org.example.configuration\nversion: 1.0.0\ndescription: Synthetic logical configuration preview; no real control.\ntypes:\n  Mode:\n    kind: enum\n    values:\n      standard: 0\n      demo: 1\nmembers:\n  set_mode:\n    kind: operation\n    input: Mode\n    output: bool\n    execution: sync\n    effect: logical_write\n    errors: {}\n  current:\n    kind: property\n    type: Mode\n    access: read\nprofiles:\n- stateful\n- secure\nfacets:\n  trust:\n    identity: mutual\n    policy_ref: example-policy:review-only\n    integrity: true\n    confidentiality: true\n    audit: true\n    revocation: required\n  state:\n    mode: stateful\n    states:\n    - ready\n    - configured\n    initial: ready\n    system_events:\n    - reset\n    transitions:\n    - from: ready\n      trigger: set_mode\n      to: configured\n    - from: configured\n      trigger: reset\n      to: ready\n    persistence: volatile\n    recovery: reset\n",
 "source:examples/structured_data.yaml": "format: oaif/3.0.0\nid: org.example.structured_data\nversion: 1.0.0\ndescription: Illustrates bounded structured types and exact data domains.\ntypes:\n  Label:\n    kind: text\n    max_bytes: 64\n  Blob:\n    kind: bytes\n    max_bytes: 128\n  MaybeLabel:\n    kind: nullable\n    value: Label\n  List:\n    kind: sequence\n    items: uint8\n    max_items: 8\n  Fixed:\n    kind: array\n    items: int16\n    length: 3\n  Metadata:\n    kind: map\n    values: Label\n    max_items: 4\n    max_key_bytes: 16\n  Reading:\n    kind: scalar\n    base: rational\n    range:\n    - -1/3\n    - 2/3\n  Variant:\n    kind: union\n    variants:\n      reading: Reading\n      empty: unit\n  Record:\n    kind: record\n    fields:\n      label:\n        type: MaybeLabel\n        required: false\n      blob:\n        type: Blob\n        required: true\n      items:\n        type: List\n        required: true\n      fixed:\n        type: Fixed\n        required: true\n      metadata:\n        type: Metadata\n        required: true\n      variant:\n        type: Variant\n        required: true\nmembers:\n  record:\n    kind: property\n    type: Record\n    access: read\n",
 "source:examples/temperature.binding.json": "{\n  \"format\": \"oaif.binding/4.0.0\",\n  \"id\": \"org.example.temperature_review\",\n  \"version\": \"1.0.0\",\n  \"status\": \"review_only\",\n  \"contract\": {\n    \"id\": \"org.example.cabin_temperature\",\n    \"version\": \"1.0.0\",\n    \"sha256\": \"496316193dac6dbb886ddeeb39a16c6898bb10b45c52f14c8d3ed0146c844314\"\n  },\n  \"technology\": \"Unimplemented example mapping\",\n  \"technology_version\": \"proposal\",\n  \"members\": {\n    \"temperature\": {\n      \"target\": null,\n      \"classification\": \"unsupported\",\n      \"assumptions\": [],\n      \"losses\": [\n        \"No implementation or verification campaign\"\n      ],\n      \"evidence_refs\": []\n    }\n  }\n}\n",
 "source:examples/temperature.json": "{\n  \"format\": \"oaif/3.0.0\",\n  \"id\": \"org.example.cabin_temperature\",\n  \"version\": \"1.0.0\",\n  \"description\": \"Reports the current cabin temperature.\",\n  \"members\": {\n    \"temperature\": {\n      \"kind\": \"property\",\n      \"type\": \"float32\",\n      \"access\": \"read\",\n      \"unit\": \"Cel\",\n      \"range\": [\n        \"-40\",\n        \"85\"\n      ]\n    }\n  }\n}\n",
 "source:examples/temperature.yaml": "format: oaif/3.0.0\nid: org.example.cabin_temperature\nversion: 1.0.0\ndescription: Reports the current cabin temperature.\nmembers:\n  temperature:\n    kind: property\n    type: float32\n    access: read\n    unit: Cel\n    range:\n    - '-40'\n    - '85'\n",
 "source:examples/values/structured.json": "{\n  \"format\": \"oaif.value/4.0.0\",\n  \"type\": \"Record\",\n  \"value\": {\n    \"label\": null,\n    \"blob\": \"abcd\",\n    \"items\": [\"0\", \"255\"],\n    \"fixed\": [\"-32768\", \"0\", \"32767\"],\n    \"metadata\": {\"source\": \"synthetic\"},\n    \"variant\": {\"tag\": \"reading\", \"value\": \"1/3\"}\n  }\n}\n",
 "source:examples/values/temperature.json": "{\n  \"format\": \"oaif.value/4.0.0\",\n  \"member\": \"temperature\",\n  \"value\": \"41a00000\"\n}\n",
 "vector:OAIF-CAN-001": "{\"expected\":{\"canonical_hex\":\"7b7d\",\"canonical_text\":\"{}\",\"octets\":2,\"sha256\":\"44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"empty object is the smallest canonical document\",\"vector\":\"OAIF-CAN-001\"}\n",
 "vector:OAIF-CAN-002": "{\"expected\":{\"canonical_hex\":\"7b2230223a382c2241223a362c225a223a322c225f223a332c225f7a223a342c2261223a312c227e223a397d\",\"canonical_text\":\"{\\\"0\\\":8,\\\"A\\\":6,\\\"Z\\\":2,\\\"_\\\":3,\\\"_z\\\":4,\\\"a\\\":1,\\\"~\\\":9}\",\"octets\":44,\"sha256\":\"ebf4cdf59cfcad3362d2039f6b80d4c20f7d42e2d6b2dbe2d180a76d03ab0172\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"~\\\":9,\\\"a\\\":1,\\\"_z\\\":4,\\\"Z\\\":2,\\\"0\\\":8,\\\"A\\\":6,\\\"_\\\":3}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"keys sort by Unicode code point across digits, uppercase, low line, lowercase and tilde\",\"vector\":\"OAIF-CAN-002\"}\n",
 "vector:OAIF-CAN-003": "{\"expected\":{\"canonical_hex\":\"7b2241223a322c225a223a342c225f223a332c2261223a312c227a223a357d\",\"canonical_text\":\"{\\\"A\\\":2,\\\"Z\\\":4,\\\"_\\\":3,\\\"a\\\":1,\\\"z\\\":5}\",\"octets\":31,\"sha256\":\"3d0a9ecf6ceccee22fb82f1bb2587ecc6827c9750ba08a2bf9bcfc372a868335\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":1,\\\"A\\\":2,\\\"_\\\":3,\\\"Z\\\":4,\\\"z\\\":5}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"uppercase precedes lowercase and U+005F sits between U+005A and U+0061\",\"vector\":\"OAIF-CAN-003\"}\n",
 "vector:OAIF-CAN-004": "{\"expected\":{\"canonical_hex\":\"7b2262c3bc223a322c22636166c3a9223a312c22c389223a342c22e4b8ade69687223a337d\",\"canonical_text\":\"{\\\"bü\\\":2,\\\"café\\\":1,\\\"É\\\":4,\\\"中文\\\":3}\",\"octets\":37,\"sha256\":\"64bb07b0b9a325c4999e9a12c6771be61fb83f33d979d7375bfd13a14684e872\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"café\\\":1,\\\"bü\\\":2,\\\"中文\\\":3,\\\"É\\\":4}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"non-ASCII keys are emitted as raw UTF-8 and ordered by code point\",\"vector\":\"OAIF-CAN-004\"}\n",
 "vector:OAIF-CAN-005": "{\"expected\":{\"canonical_hex\":\"7b22612662223a22632664227d\",\"canonical_text\":\"{\\\"a&b\\\":\\\"c&d\\\"}\",\"octets\":13,\"sha256\":\"b053c874bc5af3458b8898ecb19f9819c167fe2d475366ade9ee5dcb0a7697a1\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a&b\\\":\\\"c&d\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"U+0026 AMPERSAND is not escaped\",\"vector\":\"OAIF-CAN-005\"}\n",
 "vector:OAIF-CAN-006": "{\"expected\":{\"canonical_hex\":\"7b22613c62223a22633c64227d\",\"canonical_text\":\"{\\\"a<b\\\":\\\"c<d\\\"}\",\"octets\":13,\"sha256\":\"f38b8c10bc223287cb0eeae2d5ca33208841679e3625dd2cff15a2153e6a0a50\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a<b\\\":\\\"c<d\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"U+003C LESS-THAN is not escaped\",\"vector\":\"OAIF-CAN-006\"}\n",
 "vector:OAIF-CAN-007": "{\"expected\":{\"canonical_hex\":\"7b22613e62223a22633e64227d\",\"canonical_text\":\"{\\\"a>b\\\":\\\"c>d\\\"}\",\"octets\":13,\"sha256\":\"72045a6ae6d64cce939ffc06242dc9084a2bf96d502590377ecf2a04d4a84cda\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a>b\\\":\\\"c>d\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"U+003E GREATER-THAN is not escaped\",\"vector\":\"OAIF-CAN-007\"}\n",
 "vector:OAIF-CAN-008": "{\"expected\":{\"canonical_hex\":\"7b226b7f223a22767f227d\",\"canonical_text\":\"{\\\"k\\\":\\\"v\\\"}\",\"octets\":11,\"sha256\":\"749b3ee5102dd1f28afd6dd73f7b30da5152c3e8869da0b5879774a93f54ade6\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"k\\\":\\\"v\\\\u007f\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"U+007F DELETE is emitted raw, from both a raw source octet and a u-escape\",\"vector\":\"OAIF-CAN-008\"}\n",
 "vector:OAIF-CAN-009": "{\"expected\":{\"canonical_hex\":\"7b2270223a2278e280a879e280a97a227d\",\"canonical_text\":\"{\\\"p\\\":\\\"x y z\\\"}\",\"octets\":17,\"sha256\":\"9fc541dc64a25994444192c7cd6acd46ad0f77603a20f4a5964cec2c3f23ca95\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"p\\\":\\\"x y z\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"U+2028 and U+2029 line separators are emitted raw\",\"vector\":\"OAIF-CAN-009\"}\n",
 "vector:OAIF-CAN-010": "{\"expected\":{\"canonical_hex\":\"7b22615c22625c2263223a225c5c642f65227d\",\"canonical_text\":\"{\\\"a\\\\\\\"b\\\\\\\"c\\\":\\\"\\\\\\\\d/e\\\"}\",\"octets\":19,\"sha256\":\"72de3f6365981a8b587907f4db00b67d2f537ac33699d57895c64499798cb55c\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\\\\\"b\\\\\\\"c\\\":\\\"\\\\\\\\d\\\\/e\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"quotation mark and reverse solidus are the only non-control ASCII escapes used\",\"vector\":\"OAIF-CAN-010\"}\n",
 "vector:OAIF-CAN-011": "{\"expected\":{\"canonical_hex\":\"7b2274223a225c625c665c6e5c725c745c75303030305c7530303166227d\",\"canonical_text\":\"{\\\"t\\\":\\\"\\\\b\\\\f\\\\n\\\\r\\\\t\\\\u0000\\\\u001f\\\"}\",\"octets\":30,\"sha256\":\"634873d795c2edde6796e75d9e4093133061e612e1c1086a9a470bd56e3bd723\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"t\\\":\\\"\\\\b\\\\f\\\\n\\\\r\\\\t\\\\u0000\\\\u001f\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"C0 controls use the short forms where JSON names them and lowercase u-escapes otherwise\",\"vector\":\"OAIF-CAN-011\"}\n",
 "vector:OAIF-CAN-012": "{\"expected\":{\"canonical_hex\":\"7b2261223a5b7b226a223a322c226b223a317d2c7b2262223a5b332c312c325d7d5d2c2262223a7b2241223a322c227a223a317d7d\",\"canonical_text\":\"{\\\"a\\\":[{\\\"j\\\":2,\\\"k\\\":1},{\\\"b\\\":[3,1,2]}],\\\"b\\\":{\\\"A\\\":2,\\\"z\\\":1}}\",\"octets\":53,\"sha256\":\"03c704435ca1bf5763886de763fb21f2c30cf181c39a1cd538ec204307af18c2\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"b\\\":{\\\"z\\\":1,\\\"A\\\":2},\\\"a\\\":[{\\\"k\\\":1,\\\"j\\\":2},{\\\"b\\\":[3,1,2]}]}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"nested objects sort at every depth while array element order is preserved\",\"vector\":\"OAIF-CAN-012\"}\n",
 "vector:OAIF-CAN-013": "{\"expected\":{\"canonical_hex\":\"7b2241223a2241222c2265223a22c3a9222c2267223a22f09f9880227d\",\"canonical_text\":\"{\\\"A\\\":\\\"A\\\",\\\"e\\\":\\\"é\\\",\\\"g\\\":\\\"😀\\\"}\",\"octets\":29,\"sha256\":\"8af3a851c5f28d98801b53a9984ffc3eb93fa03b2306e7601605ddb7b59f6af0\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"A\\\":\\\"\\\\u0041\\\",\\\"e\\\":\\\"\\\\u00e9\\\",\\\"g\\\":\\\"\\\\uD83D\\\\uDE00\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"input escape forms are decoded to raw UTF-8, including a surrogate pair\",\"vector\":\"OAIF-CAN-013\"}\n",
 "vector:OAIF-CAN-014": "{\"expected\":{\"canonical_hex\":\"7b226d6178223a393030373139393235343734303939312c226e6567223a2d312c227a65726f223a307d\",\"canonical_text\":\"{\\\"max\\\":9007199254740991,\\\"neg\\\":-1,\\\"zero\\\":0}\",\"octets\":42,\"sha256\":\"14e379f415322b2f353e3ff1f76ccac482f73d56f76a207b1e32580555a3b3ce\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"max\\\":9007199254740991,\\\"zero\\\":0,\\\"neg\\\":-1}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"the largest accepted structural integer token is 2^53-1, emitted unchanged\",\"vector\":\"OAIF-CAN-014\"}\n",
 "vector:OAIF-CAN-015": "{\"expected\":{\"canonical_hex\":\"7b2261223a222d30222c2262223a22302e30303030303030303031222c2263223a2239303037313939323534373430393933227d\",\"canonical_text\":\"{\\\"a\\\":\\\"-0\\\",\\\"b\\\":\\\"0.0000000001\\\",\\\"c\\\":\\\"9007199254740993\\\"}\",\"octets\":52,\"sha256\":\"ee5b93d46fce5e54d1265f0f1f9443a6b66c648bf5ef0f932e6dc619cdd8335c\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":\\\"-0\\\",\\\"b\\\":\\\"0.0000000001\\\",\\\"c\\\":\\\"9007199254740993\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"exact quantities are carried as strings, so negative zero and long decimals survive\",\"vector\":\"OAIF-CAN-015\"}\n",
 "vector:OAIF-CAN-016": "{\"expected\":{\"canonical_hex\":\"7b22223a22222c2266223a66616c73652c2274223a747275652c2278223a6e756c6c7d\",\"canonical_text\":\"{\\\"\\\":\\\"\\\",\\\"f\\\":false,\\\"t\\\":true,\\\"x\\\":null}\",\"octets\":35,\"sha256\":\"5b012210db8af6ff549361a0e6913fbbce07b865314dd13a0198c6d1334fc752\"},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"\\\":\\\"\\\",\\\"x\\\":null,\\\"t\\\":true,\\\"f\\\":false}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"empty key, null and lowercase boolean literals\",\"vector\":\"OAIF-CAN-016\"}\n",
 "vector:OAIF-CAN-017": "{\"expected\":{\"canonical_hex\":\"7b226465736372697074696f6e223a225265706f727473207468652063757272656e7420636162696e2074656d70657261747572652e222c22666f726d6174223a226f6169662f332e302e30222c226964223a226f72672e6578616d706c652e636162696e5f74656d7065726174757265222c226d656d62657273223a7b2274656d7065726174757265223a7b22616363657373223a2272656164222c226b696e64223a2270726f7065727479222c2272616e6765223a5b222d3430222c223835225d2c2274797065223a22666c6f61743332222c22756e6974223a2243656c227d7d2c2276657273696f6e223a22312e302e30227d\",\"canonical_text\":\"{\\\"description\\\":\\\"Reports the current cabin temperature.\\\",\\\"format\\\":\\\"oaif/3.0.0\\\",\\\"id\\\":\\\"org.example.cabin_temperature\\\",\\\"members\\\":{\\\"temperature\\\":{\\\"access\\\":\\\"read\\\",\\\"kind\\\":\\\"property\\\",\\\"range\\\":[\\\"-40\\\",\\\"85\\\"],\\\"type\\\":\\\"float32\\\",\\\"unit\\\":\\\"Cel\\\"}},\\\"version\\\":\\\"1.0.0\\\"}\",\"octets\":246,\"sha256\":\"496316193dac6dbb886ddeeb39a16c6898bb10b45c52f14c8d3ed0146c844314\"},\"input\":{\"mode\":\"tracked_file\",\"path\":\"examples/temperature.json\",\"source_octets\":347,\"source_sha256\":\"0d96da4478ef3a73c2e08ad0505717b6a4ac6c8466fa91b72198c3483299acec\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"a shipped example contract read as RFC 8259 JSON\",\"vector\":\"OAIF-CAN-017\"}\n",
 "vector:OAIF-CAN-018": "{\"expected\":{\"canonical_hex\":\"7b22666f726d6174223a226f6169662e76616c75652f342e302e30222c2274797065223a225265636f7264222c2276616c7565223a7b22626c6f62223a2261626364222c226669786564223a5b222d3332373638222c2230222c223332373637225d2c226974656d73223a5b2230222c22323535225d2c226c6162656c223a6e756c6c2c226d65746164617461223a7b22736f75726365223a2273796e746865746963227d2c2276617269616e74223a7b22746167223a2272656164696e67222c2276616c7565223a22312f33227d7d7d\",\"canonical_text\":\"{\\\"format\\\":\\\"oaif.value/4.0.0\\\",\\\"type\\\":\\\"Record\\\",\\\"value\\\":{\\\"blob\\\":\\\"abcd\\\",\\\"fixed\\\":[\\\"-32768\\\",\\\"0\\\",\\\"32767\\\"],\\\"items\\\":[\\\"0\\\",\\\"255\\\"],\\\"label\\\":null,\\\"metadata\\\":{\\\"source\\\":\\\"synthetic\\\"},\\\"variant\\\":{\\\"tag\\\":\\\"reading\\\",\\\"value\\\":\\\"1/3\\\"}}}\",\"octets\":209,\"sha256\":\"c23691dd0cfcb95bec012fd0712b4399ca11c4218436f6e0c60c096a19bdf4ac\"},\"input\":{\"mode\":\"tracked_file\",\"path\":\"examples/values/structured.json\",\"source_octets\":269,\"source_sha256\":\"f5649fc826ffadf50c58d5328b5195ff6de3631ab4ce828035ac78356029c8bd\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"a shipped portable review-value document\",\"vector\":\"OAIF-CAN-018\"}\n",
 "vector:OAIF-CAN-019": "{\"expected\":{\"canonical_hex\":\"7b22636f6e7472616374223a7b226964223a226f72672e6578616d706c652e636162696e5f74656d7065726174757265222c22736861323536223a2234393633313631393364616336646262383836646465656233396131366336383938626231306234356335326631346338643365643031343663383434333134222c2276657273696f6e223a22312e302e30227d2c22666f726d6174223a226f6169662e62696e64696e672f342e302e30222c226964223a226f72672e6578616d706c652e74656d70657261747572655f726576696577222c226d656d62657273223a7b2274656d7065726174757265223a7b22617373756d7074696f6e73223a5b5d2c22636c617373696669636174696f6e223a22756e737570706f72746564222c2265766964656e63655f72656673223a5b5d2c226c6f73736573223a5b224e6f20696d706c656d656e746174696f6e206f7220766572696669636174696f6e2063616d706169676e225d2c22746172676574223a6e756c6c7d7d2c22737461747573223a227265766965775f6f6e6c79222c22746563686e6f6c6f6779223a22556e696d706c656d656e746564206578616d706c65206d617070696e67222c22746563686e6f6c6f67795f76657273696f6e223a2270726f706f73616c222c2276657273696f6e223a22312e302e30227d\",\"canonical_text\":\"{\\\"contract\\\":{\\\"id\\\":\\\"org.example.cabin_temperature\\\",\\\"sha256\\\":\\\"496316193dac6dbb886ddeeb39a16c6898bb10b45c52f14c8d3ed0146c844314\\\",\\\"version\\\":\\\"1.0.0\\\"},\\\"format\\\":\\\"oaif.binding/4.0.0\\\",\\\"id\\\":\\\"org.example.temperature_review\\\",\\\"members\\\":{\\\"temperature\\\":{\\\"assumptions\\\":[],\\\"classification\\\":\\\"unsupported\\\",\\\"evidence_refs\\\":[],\\\"losses\\\":[\\\"No implementation or verification campaign\\\"],\\\"target\\\":null}},\\\"status\\\":\\\"review_only\\\",\\\"technology\\\":\\\"Unimplemented example mapping\\\",\\\"technology_version\\\":\\\"proposal\\\",\\\"version\\\":\\\"1.0.0\\\"}\",\"octets\":496,\"sha256\":\"39fd2c99776d70e12eeda900aeb8f97ecbf3719592f5d697c415a220353783f1\"},\"input\":{\"mode\":\"tracked_file\",\"path\":\"examples/temperature.binding.json\",\"source_octets\":621,\"source_sha256\":\"bb84ee0dc168651eea0a58bf07cfc63d424460d8dc905ddb0abdfca83a8ae785\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"Canonical representation of examples/temperature.binding.json\",\"vector\":\"OAIF-CAN-019\"}\n",
 "vector:OAIF-CAN-020": "{\"expected\":{\"canonical_hex\":\"7b22636f6d706f6e656e7473223a7b22436c6f7564223a7b2270726f7669646573223a5b5d2c227265717569726573223a5b22466c656574225d7d2c22436f6d70757465223a7b2270726f7669646573223a5b2250657263657074696f6e225d2c227265717569726573223a5b225370656564225d7d2c2245787465726e616c50726f7669646572223a7b2270726f7669646573223a5b2245787465726e616c225d2c227265717569726573223a5b5d7d2c2247617465776179223a7b2270726f7669646573223a5b22466c656574225d2c227265717569726573223a5b2250657263657074696f6e222c2245787465726e616c225d7d2c2253656e736f72223a7b2270726f7669646573223a5b225370656564225d2c227265717569726573223a5b5d7d7d2c22636f6e6e656374696f6e73223a5b7b22636f6e73756d6572223a22436f6d70757465222c22636f6e7472616374223a225370656564222c2270726f7669646572223a2253656e736f72227d2c7b22636f6e73756d6572223a2247617465776179222c22636f6e7472616374223a2250657263657074696f6e222c2270726f7669646572223a22436f6d70757465227d2c7b22636f6e73756d6572223a2247617465776179222c22636f6e7472616374223a2245787465726e616c222c2270726f7669646572223a2245787465726e616c50726f7669646572227d2c7b22636f6e73756d6572223a22436c6f7564222c22636f6e7472616374223a22466c656574222c2270726f7669646572223a2247617465776179227d5d2c22636f6e747261637473223a7b2245787465726e616c223a7b226964223a226f72672e6578616d706c652e65787465726e616c5f6f62736572766174696f6e222c22736861323536223a2230616661613033313065633333316535613062316266383135396564306338333965343364316237343466306538663062383437316461373636316163373338222c2276657273696f6e223a22312e302e30227d2c22466c656574223a7b226964223a226f72672e6578616d706c652e666c6565745f6576656e7473222c22736861323536223a2239616436363032363134306265646331383339303034626636626335646662326261343436356563383466373130356435663239336164646131353764666532222c2276657273696f6e223a22312e302e30227d2c2250657263657074696f6e223a7b226964223a226f72672e6578616d706c652e73796e7468657469635f646574656374696f6e222c22736861323536223a2237373166363835653965356431343266316365666362363831383135363461396535623836323163346530323536306137373837643632333633386161373736222c2276657273696f6e223a22312e302e30227d2c225370656564223a7b226964223a226f72672e6578616d706c652e62656e63685f776865656c5f7370656564222c22736861323536223a2234366464653634373834336461363561613062336362383864386364623134393931656439336132333564333735663033373465666665323239333865353239222c2276657273696f6e223a22312e302e30227d7d2c226465736372697074696f6e223a2253796e7468657469632068657465726f67656e656f757320696e746567726174696f6e207265766965773b206e6f206465706c6f796d656e74206f722072756e74696d6520617070726f76616c2e222c22666f726d6174223a226f6169662e636f6d706f736974696f6e2f342e302e30222c226964223a226f72672e6578616d706c652e6d697865645f73797374656d222c2276657273696f6e223a22312e302e30227d\",\"canonical_text\":\"{\\\"components\\\":{\\\"Cloud\\\":{\\\"provides\\\":[],\\\"requires\\\":[\\\"Fleet\\\"]},\\\"Compute\\\":{\\\"provides\\\":[\\\"Perception\\\"],\\\"requires\\\":[\\\"Speed\\\"]},\\\"ExternalProvider\\\":{\\\"provides\\\":[\\\"External\\\"],\\\"requires\\\":[]},\\\"Gateway\\\":{\\\"provides\\\":[\\\"Fleet\\\"],\\\"requires\\\":[\\\"Perception\\\",\\\"External\\\"]},\\\"Sensor\\\":{\\\"provides\\\":[\\\"Speed\\\"],\\\"requires\\\":[]}},\\\"connections\\\":[{\\\"consumer\\\":\\\"Compute\\\",\\\"contract\\\":\\\"Speed\\\",\\\"provider\\\":\\\"Sensor\\\"},{\\\"consumer\\\":\\\"Gateway\\\",\\\"contract\\\":\\\"Perception\\\",\\\"provider\\\":\\\"Compute\\\"},{\\\"consumer\\\":\\\"Gateway\\\",\\\"contract\\\":\\\"External\\\",\\\"provider\\\":\\\"ExternalProvider\\\"},{\\\"consumer\\\":\\\"Cloud\\\",\\\"contract\\\":\\\"Fleet\\\",\\\"provider\\\":\\\"Gateway\\\"}],\\\"contracts\\\":{\\\"External\\\":{\\\"id\\\":\\\"org.example.external_observation\\\",\\\"sha256\\\":\\\"0afaa0310ec331e5a0b1bf8159ed0c839e43d1b744f0e8f0b8471da7661ac738\\\",\\\"version\\\":\\\"1.0.0\\\"},\\\"Fleet\\\":{\\\"id\\\":\\\"org.example.fleet_events\\\",\\\"sha256\\\":\\\"9ad66026140bedc1839004bf6bc5dfb2ba4465ec84f7105d5f293adda157dfe2\\\",\\\"version\\\":\\\"1.0.0\\\"},\\\"Perception\\\":{\\\"id\\\":\\\"org.example.synthetic_detection\\\",\\\"sha256\\\":\\\"771f685e9e5d142f1cefcb68181564a9e5b8621c4e02560a7787d623638aa776\\\",\\\"version\\\":\\\"1.0.0\\\"},\\\"Speed\\\":{\\\"id\\\":\\\"org.example.bench_wheel_speed\\\",\\\"sha256\\\":\\\"46dde647843da65aa0b3cb88d8cdb14991ed93a235d375f0374effe22938e529\\\",\\\"version\\\":\\\"1.0.0\\\"}},\\\"description\\\":\\\"Synthetic heterogeneous integration review; no deployment or runtime approval.\\\",\\\"format\\\":\\\"oaif.composition/4.0.0\\\",\\\"id\\\":\\\"org.example.mixed_system\\\",\\\"version\\\":\\\"1.0.0\\\"}\",\"octets\":1342,\"sha256\":\"2b29a1ecb34a4c773ed70abdb444eb0e762ec5f1e4b376e9de62535873ec37f1\"},\"input\":{\"mode\":\"tracked_file\",\"path\":\"examples/compositions/mixed_system.json\",\"source_octets\":1913,\"source_sha256\":\"24c390dc0a2735fef74e81a08ed6a1c43ff7d5c0d7b35e6816c27e4ef42559b8\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"Canonical representation of examples/compositions/mixed_system.json\",\"vector\":\"OAIF-CAN-020\"}\n",
 "vector:OAIF-CAN-021": "{\"expected\":{\"canonical_hex\":\"7b226465736372697074696f6e223a2253796e746865746963206e6f6e2d616374756174696e67207363616c6172206f62736572766174696f6e20666f7220636f6e74726163742077697265206578616d706c65732e222c22666f726d6174223a226f6169662f332e302e30222c226964223a226f72672e6578616d706c652e776972655f6f62736572766174696f6e222c226d656d62657273223a7b22636f756e74223a7b22616363657373223a2272656164222c226b696e64223a2270726f7065727479222c2274797065223a2275696e743332227d2c226f62736572766564223a7b226b696e64223a226576656e74222c2274797065223a2275696e743332227d7d2c2276657273696f6e223a22312e302e30227d\",\"canonical_text\":\"{\\\"description\\\":\\\"Synthetic non-actuating scalar observation for contract wire examples.\\\",\\\"format\\\":\\\"oaif/3.0.0\\\",\\\"id\\\":\\\"org.example.wire_observation\\\",\\\"members\\\":{\\\"count\\\":{\\\"access\\\":\\\"read\\\",\\\"kind\\\":\\\"property\\\",\\\"type\\\":\\\"uint32\\\"},\\\"observed\\\":{\\\"kind\\\":\\\"event\\\",\\\"type\\\":\\\"uint32\\\"}},\\\"version\\\":\\\"1.0.0\\\"}\",\"octets\":280,\"sha256\":\"ecf3969ea3e04c63f4d03d211a52ce80fdebfdde26c467e2e5b9d1142c643e4f\"},\"input\":{\"mode\":\"tracked_file\",\"path\":\"examples/observation.yaml\",\"source_octets\":269,\"source_sha256\":\"108276b03ee422c1c3a3aefff43d74c48bee067ab2d1e3e1183483b6dbe9286f\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"restricted-yaml\",\"title\":\"Canonical representation of examples/observation.yaml\",\"vector\":\"OAIF-CAN-021\"}\n",
 "vector:OAIF-CAN-022": "{\"expected\":{\"canonical_hex\":\"7b226465736372697074696f6e223a2253796e7468657469632062656e636820776865656c2d73706565642073616d706c65733b206e6f2061637475616c2076656869636c6520636f6e74726f6c2e222c22666163657473223a7b2264656c6976657279223a7b2264656475706c69636174696f6e223a226e6f6e65222c22686973746f7279223a312c226f72646572696e67223a227065725f736f75726365222c226f766572666c6f77223a2264726f705f6f6c64657374222c2271756575655f6465707468223a382c2272656c696162696c697479223a22626573745f6566666f7274227d2c227265736f75726365223a7b22616c6c6f636174696f6e223a22737461746963222c226d61785f636f6e63757272656e6379223a312c226d61785f6d656d6f72795f6279746573223a343039362c226d61785f7061796c6f61645f6279746573223a31367d2c2274696d696e67223a7b22636c617373223a2268617264222c22636c6f636b223a7b226964223a226c6f63616c5f6d6f6e6f222c226b696e64223a226d6f6e6f746f6e6963227d2c22646561646c696e655f6e73223a2235303030303030222c2266726573686e6573735f6e73223a223230303030303030222c226a69747465725f6e73223a2231303030303030222c226f6e5f6d697373223a2264697363617264222c22706572696f645f6e73223a223130303030303030227d7d2c22666f726d6174223a226f6169662f332e302e30222c226964223a226f72672e6578616d706c652e62656e63685f776865656c5f7370656564222c226d656d62657273223a7b227370656564223a7b226b696e64223a2273747265616d222c2272616e6765223a5b2230222c22343030225d2c2274797065223a2275696e743136222c22756e6974223a226b6d2f68227d7d2c2270726f66696c6573223a5b22656d626564646564222c227265616c74696d65222c2273747265616d696e67225d2c2276657273696f6e223a22312e302e30227d\",\"canonical_text\":\"{\\\"description\\\":\\\"Synthetic bench wheel-speed samples; no actual vehicle control.\\\",\\\"facets\\\":{\\\"delivery\\\":{\\\"deduplication\\\":\\\"none\\\",\\\"history\\\":1,\\\"ordering\\\":\\\"per_source\\\",\\\"overflow\\\":\\\"drop_oldest\\\",\\\"queue_depth\\\":8,\\\"reliability\\\":\\\"best_effort\\\"},\\\"resource\\\":{\\\"allocation\\\":\\\"static\\\",\\\"max_concurrency\\\":1,\\\"max_memory_bytes\\\":4096,\\\"max_payload_bytes\\\":16},\\\"timing\\\":{\\\"class\\\":\\\"hard\\\",\\\"clock\\\":{\\\"id\\\":\\\"local_mono\\\",\\\"kind\\\":\\\"monotonic\\\"},\\\"deadline_ns\\\":\\\"5000000\\\",\\\"freshness_ns\\\":\\\"20000000\\\",\\\"jitter_ns\\\":\\\"1000000\\\",\\\"on_miss\\\":\\\"discard\\\",\\\"period_ns\\\":\\\"10000000\\\"}},\\\"format\\\":\\\"oaif/3.0.0\\\",\\\"id\\\":\\\"org.example.bench_wheel_speed\\\",\\\"members\\\":{\\\"speed\\\":{\\\"kind\\\":\\\"stream\\\",\\\"range\\\":[\\\"0\\\",\\\"400\\\"],\\\"type\\\":\\\"uint16\\\",\\\"unit\\\":\\\"km/h\\\"}},\\\"profiles\\\":[\\\"embedded\\\",\\\"realtime\\\",\\\"streaming\\\"],\\\"version\\\":\\\"1.0.0\\\"}\",\"octets\":735,\"sha256\":\"46dde647843da65aa0b3cb88d8cdb14991ed93a235d375f0374effe22938e529\"},\"input\":{\"mode\":\"tracked_file\",\"path\":\"examples/embedded_speed.yaml\",\"source_octets\":766,\"source_sha256\":\"b3dd3482d97d359a9903249b1b7700080801a92245b47068a597d45816528eae\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"ACCEPT\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"restricted-yaml\",\"title\":\"a shipped embedded example contract\",\"vector\":\"OAIF-CAN-022\"}\n",
 "vector:OAIF-REF-001": "{\"expected\":{\"refusal\":{\"message_contains\":\"duplicate key\",\"reference_message\":\"source: duplicate key 'a'\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":1,\\\"a\\\":2}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"duplicate name in one object\",\"vector\":\"OAIF-REF-001\"}\n",
 "vector:OAIF-REF-002": "{\"expected\":{\"refusal\":{\"message_contains\":\"non-integer or non-finite\",\"reference_message\":\"source: non-integer or non-finite numeric token 'NaN'; use a quoted exact value\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":NaN}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"NaN is not a JSON value and is not an exact quantity\",\"vector\":\"OAIF-REF-002\"}\n",
 "vector:OAIF-REF-003": "{\"expected\":{\"refusal\":{\"message_contains\":\"non-integer or non-finite\",\"reference_message\":\"source: non-integer or non-finite numeric token 'Infinity'; use a quoted exact value\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":Infinity}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"Infinity is not a JSON value\",\"vector\":\"OAIF-REF-003\"}\n",
 "vector:OAIF-REF-004": "{\"expected\":{\"refusal\":{\"message_contains\":\"non-integer or non-finite\",\"reference_message\":\"source: non-integer or non-finite numeric token '1.5'; use a quoted exact value\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":1.5}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"a fractional number token is refused; exact quantities use strings\",\"vector\":\"OAIF-REF-004\"}\n",
 "vector:OAIF-REF-005": "{\"expected\":{\"refusal\":{\"message_contains\":\"non-integer or non-finite\",\"reference_message\":\"source: non-integer or non-finite numeric token '1e2'; use a quoted exact value\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":1e2}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"an exponent number token is refused\",\"vector\":\"OAIF-REF-005\"}\n",
 "vector:OAIF-REF-006": "{\"expected\":{\"refusal\":{\"message_contains\":\"integer token exceeds interoperable range\",\"reference_message\":\"source: integer token exceeds interoperable range; use a string for exact quantities\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":9007199254740993}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"an integer token beyond 2^53-1 is refused\",\"vector\":\"OAIF-REF-006\"}\n",
 "vector:OAIF-REF-007": "{\"expected\":{\"refusal\":{\"message_contains\":\"noncanonical or oversized integer token\",\"reference_message\":\"source: noncanonical or oversized integer token\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":-0}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"negative zero is not a canonical integer token\",\"vector\":\"OAIF-REF-007\"}\n",
 "vector:OAIF-REF-008": "{\"expected\":{\"refusal\":{\"message_contains\":\"Extra data\",\"reference_message\":\"source: Extra data: line 1 column 9 (char 8)\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":1} {\\\"b\\\":2}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"a second document after the first is trailing content\",\"vector\":\"OAIF-REF-008\"}\n",
 "vector:OAIF-REF-009": "{\"expected\":{\"refusal\":{\"message_contains\":\"invalid Unicode surrogate\",\"reference_message\":\"source: invalid Unicode surrogate\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"{\\\"a\\\":\\\"\\\\ud800\\\"}\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"a lone surrogate escape is refused\",\"vector\":\"OAIF-REF-009\"}\n",
 "vector:OAIF-REF-010": "{\"expected\":{\"refusal\":{\"message_contains\":\"BOM\",\"reference_message\":\"source: Unexpected UTF-8 BOM (decode using utf-8-sig): line 1 column 1 (char 0)\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"hex\":\"efbbbf7b2261223a317d\",\"mode\":\"inline_hex\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"a UTF-8 byte order mark is not stripped\",\"vector\":\"OAIF-REF-010\"}\n",
 "vector:OAIF-REF-011": "{\"expected\":{\"refusal\":{\"message_contains\":\"codec can't decode\",\"reference_message\":\"source: 'utf-8' codec can't decode byte 0xff in position 7: invalid start byte\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"hex\":\"7b2261223a2278fffe227d\",\"mode\":\"inline_hex\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"input that is not valid UTF-8 is refused\",\"vector\":\"OAIF-REF-011\"}\n",
 "vector:OAIF-REF-012": "{\"expected\":{\"refusal\":{\"message_contains\":\"top-level document must be an object\",\"reference_message\":\"source: top-level document must be an object\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"mode\":\"inline_text\",\"text\":\"[1,2]\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"the top level of a document must be an object\",\"vector\":\"OAIF-REF-012\"}\n",
 "vector:OAIF-REF-013": "{\"expected\":{\"refusal\":{\"message_contains\":\"nesting limit exceeded\",\"reference_message\":\"source: document nesting limit exceeded\",\"stage\":\"read-or-canonicalise\"}},\"input\":{\"hex\":\"7b2261223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a7b2262223a317d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d\",\"mode\":\"inline_hex\"},\"normalization_rules\":[\"object-keys-sorted-by-code-point\",\"compact-separators-no-insignificant-whitespace\",\"utf8-no-ascii-escaping-beyond-json-required\",\"array-order-preserved\",\"digest-input-has-no-trailing-newline\",\"sha256-lowercase-hex\"],\"outcome\":\"REFUSE\",\"profile\":\"oaif-canonical-json/1\",\"reader\":\"strict-json\",\"title\":\"nesting beyond the declared ceiling is refused\",\"vector\":\"OAIF-REF-013\"}\n"
};

/** The embedded text of one carried payload, or undefined. */
export function payload(name) {
 return Object.hasOwn(PAYLOADS, name) ? PAYLOADS[name] : undefined;
}

/** Every carried payload name, sorted, so a reader can enumerate the set. */
export function payloadNames() {
 return Object.keys(PAYLOADS).sort();
}

/** The corpus manifest plus its 35 vectors, parsed from the embedded bytes. */
export function corpus() {
 const manifest = JSON.parse(payload("corpus"));
 const vectors = manifest.vectors.map((row) => JSON.parse(payload("vector:" + row.vector)));
 return {manifest, vectors};
}

const encoder = new TextEncoder();

/** The carried payload as bytes: the digest input a pin describes. */
export function payloadBytes(name) {
 const body = payload(name);
 if (typeof body !== "string") throw new Error("no such carried payload: " + String(name));
 return encoder.encode(body);
}

export const CARRIER_CONSUMER_CUTOVER = "NOT_AUTHORIZED";
export const CARRIER_QUALIFICATION = "NOT_RUN";

/**
 * Recompute every embedded payload against the pins the carrier itself states.
 * This is the check that makes the carrier a proof rather than a copy: it runs in
 * the browser too, because it needs only TextEncoder and an injected digest.
 */
export async function checkCarrierPins(digestHex) {
 if (typeof digestHex !== "function") throw new TypeError("a SHA-256 provider is required");
 const names = payloadNames();
 if (!names.length) throw new Error("the carrier holds no payload");
 const checked = [];
 for (const name of names) {
  const pin = OAIF_CARRIER_PINS[name];
  const bytes = payloadBytes(name);
  if (bytes.length !== pin.bytes) throw new Error("payload " + name + " drifted from its byte pin: " + bytes.length + " vs " + pin.bytes);
  const digest = await digestHex(bytes);
  if (digest !== pin.sha256) throw new Error("payload " + name + " drifted from its authority pin");
  checked.push(name);
 }
 return {payloads: checked.length, consumer_cutover: CARRIER_CONSUMER_CUTOVER, qualification: CARRIER_QUALIFICATION};
}
