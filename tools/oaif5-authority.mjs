/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* The ONLY writer of studio/oaif5-authority.mjs — the browser-side carrier.

   Why a carrier exists at all: `architecture/boundaries.json` gives the `studio`
   layer `may_import_node: false` and no edge to `services`, `tooling` or the
   filesystem, so a Studio module cannot read `examples/oaif-6.0.0/` and cannot
   import the Node-side vendoring tool. The bytes Studio executes are therefore
   COPIED here from the vendored tree, and this tool is what copies them, so a
   hand-edited carrier is distinguishable from a generated one: the emitted file
   carries each payload's byte count and SHA-256, and
   tests/oaif5-conformance.test.mjs recomputes them on every run. A payload that
   drifts from its own pin is a hard failure, in the browser as here.

   What is carried, and why that is the right cut:
     corpus  — conformance/manifest.json plus all 35 vectors: the bytes the
               runner scores. Without them the browser cannot score anything.
     sources — the six upstream example documents the corpus names through its
               `tracked_file` input mode. An accept vector whose source is absent
               cannot be reproduced, so they travel with the vectors.
     model   — the vocabularies Studio projects (profiles, element types, outcome
               vocabulary, facet keys, distribution scopes, compute devices, the
               timing classes, the read-dialect ceilings, the placement clauses
               OAIF2-083..OAIF2-089 and their enforcement classes), EXTRACTED from
               the vendored schema, profiles, core.md and enforcement.json rather
               than re-typed, each with the digest of the file it came from.
     sources — every example document the vendored index lists: 19 paths matching
               `examples/**.{json,yaml}` at this pin. Only 6 of them are named by a
               `tracked_file` vector, but the accept vectors replay from sources and
               a reader may want any of them, so the whole indexed set travels.
     edition — the two edition-6 control records (edition6/release.json,
               edition6/provenance.json). This is how the browser can show the edition
               axis at all: the format token, the publication state, the open decisions
               and the dependency revisions are UPSTREAM words read out of those bytes,
               so `blocked` and `pending` stay exactly that. The derived summary is then
               cross-checked against docs/oaif-6.0.0-release-pin.json, so the two
               generated surfaces cannot disagree about one release.
     schemas — the two declaration grammars a consumer admits a user document
               against: `schemas/interface.schema.json` (the `oaif/3.0.0` declaration
               grammar) and `schemas/value.schema.json` (the `oaif.value/4.0.0`
               envelope). They travel as PAYLOAD TEXT, not as a re-derived model
               vocabulary, on purpose: a hand-selected subset of an upstream schema is
               a second dialect, and the release's rule text is the thing Studio must
               not paraphrase. `model.schema_payloads` names them so a consumer reads
               the payload id instead of typing one.

   Nothing here interprets a JSON Schema and nothing here validates a contract:
   a declared vocabulary is not a validator, and neither is an embedded schema —
   the validator is studio/oaif5-contract.mjs, which reads these bytes.

   Usage: node tools/oaif5-authority.mjs [--check] */
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 OAIF_UPSTREAM_REPOSITORY, OAIF_RELEASE, PINNED_OAIF_REVISION, PINNED_OAIF_TREE,
 OAIF_INTERFACE_FORMAT, OAIF_CANONICAL_PROFILE, OAIF_CANONICAL_PROFILE_VERSION, OAIF_SCHEMA_ID_BASE,
} from '../core/oaif-revision.mjs';
import {OAIF_LIMITS, OAIF_READERS, OAIF_INPUT_MODES} from '../core/oaif-canonical.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const VENDORED = 'examples/oaif-6.0.0';
export const CARRIER = 'studio/oaif5-authority.mjs';
export const VECTORS = 35;
/** The upstream document each extracted vocabulary came from. */
export const VOCABULARY_SOURCES = Object.freeze({
 interface: 'schemas/interface.schema.json',
 profiles: 'schemas/profiles.json',
 core: 'specification/core.md',
 status: 'governance/artifact-status.json',
});
/** The clause keys the zonal surface is built on, in the order the spec states them. */
export const PLACEMENT_CLAUSES = Object.freeze(['OAIF2-083','OAIF2-084','OAIF2-085','OAIF2-086','OAIF2-087','OAIF2-088','OAIF2-089']);
/** The grammar documents the carrier holds verbatim, as payload name -> vendored origin path.
    `interface` is the grammar a `oaif/3.0.0` declaration is admitted against; `value` is the
    envelope a value document declares itself into, which resolves no type reference and applies
    no range or size rule of its own (its own `description` says so, and names the reference tool
    as the party that does). Studio carries it so a consumer can quote that limit rather than
    imply a value-admission it does not perform. */
export const DECLARATION_GRAMMARS = Object.freeze([
 {payload: 'schema:interface.schema.json', originPath: VOCABULARY_SOURCES.interface},
 {payload: 'schema:value.schema.json', originPath: 'schemas/value.schema.json'},
]);
/** The record of what this vendored set IS NOT. The carrier copies the pin's own words rather than
    restating them, so the panel cannot drift ahead of the governance record that made the claim. */
export const RELEASE_PIN = 'docs/oaif-6.0.0-release-pin.json';
/** The edition-6 control records, carried so the browser can read the edition axis out of
    released bytes. Which paths those are is upstream's classification, not a name match:
    the artifacts map in edition6/release.json labels exactly these two rows `control`, and
    deriveEdition6 below refuses any other pairing. */
export const EDITION_RECORDS = Object.freeze(['edition6/release.json','edition6/provenance.json']);
export const RELEASE_REFUSALS = Object.freeze(['consumer_cutover', 'normative_admission',
 'release_authorization', 'rights_clearance', 'independent_review', 'qualification']);

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const text = (relative) => readFileSync(join(ROOT, relative), 'utf8');
const bytesOf = (relative) => new Uint8Array(readFileSync(join(ROOT, relative)));
/** The vendored index, which is the digest table the carrier must agree with. */
function readIndex() {
 const index = JSON.parse(text(join(VENDORED, 'index.json').replace(/\\/g, '/')));
 const rows = new Map(index.files.map((row) => [row.originPath, row]));
 if (index.revision !== PINNED_OAIF_REVISION) throw Error('vendored index revision is not the pinned release');
 return {index, rows};
}

/** The named kinds from the `| Named kind | Definition and meaning |` table in
    the vendored core.md, in documented order. Returns [] when the table is gone,
    which the caller treats as a disagreement, not as an empty vocabulary. */
function namedKindTable(markdown) {
 const lines = markdown.split('\n');
 const at = lines.findIndex((line) => /^\s*\|\s*Named kind\s*\|/.test(line));
 if (at < 0) return [];
 const names = [];
 for (let i = at + 2; i < lines.length; i += 1) {
  const line = lines[i];
  if (!/^\s*\|/.test(line)) break;
  const cells = line.split('|').map((cell) => cell.trim());
  if (cells.length < 3 || !cells[1]) throw Error('unparsable named-kind row: ' + line);
  names.push(cells[1]);
 }
 return names;
}

/** The reserved primitive type names from the `| Primitive | Value space |` table in the
    vendored core.md §3, in documented order. The table groups widths into one row
    (`int8/int16/int32/int64`), so the names come from splitting the cell. Returns [] when the
    table is gone, which the caller treats as a disagreement, not as an empty vocabulary. */
function primitiveTable(markdown) {
 const lines = markdown.split('\n');
 const at = lines.findIndex((line) => /^\s*\|\s*Primitive\s*\|/.test(line));
 if (at < 0) return [];
 const names = [];
 for (let i = at + 2; i < lines.length; i += 1) {
  const line = lines[i];
  if (!/^\s*\|/.test(line)) break;
  const cells = line.split('|').map((cell) => cell.trim());
  if (cells.length < 3 || !cells[1]) throw Error('unparsable primitive row: ' + line);
  for (const name of cells[1].split('/')) {
   if (!/^[a-z][a-z0-9]*$/.test(name)) throw Error('unreadable primitive name in the core.md primitive table: ' + name);
   names.push(name);
  }
 }
 return names;
}

/** Every declared vocabulary the Studio surfaces project, read from the vendored
    bytes. Each extraction throws when a vocabulary is absent or empty: an empty
    list would let a surface render a confident projection over nothing. */
function extractModel({files: indexFiles, rows}) {
 const schema = JSON.parse(text(join(VENDORED, VOCABULARY_SOURCES.interface)));
 const profiles = JSON.parse(text(join(VENDORED, VOCABULARY_SOURCES.profiles)));
 const core = text(join(VENDORED, VOCABULARY_SOURCES.core));
 const status = JSON.parse(text(join(VENDORED, VOCABULARY_SOURCES.status)));
 const enumAt = (node, label) => {
  if (!Array.isArray(node?.enum) || !node.enum.length) throw Error('declared vocabulary is empty: ' + label);
  return node.enum;
 };
 const interfaceFormat = schema?.properties?.format?.const;
 if (interfaceFormat !== OAIF_INTERFACE_FORMAT) {
  throw Error('interface schema declares format ' + String(interfaceFormat) + ', this pin states ' + OAIF_INTERFACE_FORMAT);
 }
 const clauses = {};
 for (const clause of PLACEMENT_CLAUSES) {
  const at = core.indexOf('### ' + clause + '\n');
  if (at < 0) throw Error('placement clause is absent from the vendored core.md: ' + clause);
  const body = core.slice(at + clause.length + 5);
  const next = body.indexOf('\n### ');
  const textBody = (next < 0 ? body : body.slice(0, next)).trim();
  if (textBody.length < 40) throw Error('placement clause has no body: ' + clause);
  clauses[clause] = textBody;
 }
 const enforcement = JSON.parse(text(join(VENDORED, 'governance/enforcement.json')));
 const classified = PLACEMENT_CLAUSES.map((clause) => clause + '=' + String(enforcement[clause] ?? 'UNCLASSIFIED'));
 const statusValues = Object.values(status);
 if (!statusValues.length || statusValues.some((row) => typeof row !== 'string')) {
  throw Error('artifact-status map is not a path -> status-word table');
 }
 const statusClasses = [...new Set(statusValues)].sort();
 const declared = (node, label) => {
  const values = [...new Set((Array.isArray(node) ? node : [node]).flatMap((row) =>
   row?.const !== undefined ? [row.const] : Array.isArray(row?.enum) ? row.enum : []))];
  if (!values.length) throw Error('declared vocabulary is empty: ' + label);
  return values;
 };
 const memberVariants = Array.isArray(schema?.$defs?.member?.oneOf) ? schema.$defs.member.oneOf : [];
 if (memberVariants.length !== 5) throw Error('member oneOf variants changed: ' + memberVariants.length);
 const namedTypeVariants = Array.isArray(schema?.$defs?.namedType?.oneOf) ? schema.$defs.namedType.oneOf : [];
 /* Every `namedType.oneOf` variant carries a `kind` const, so the form names come
    from those consts. They are then cross-checked against the named-kind table in
    the vendored `specification/core.md` §3: the carrier restates an upstream
    vocabulary only where two upstream files agree on it, and invents no class. */
 if (!namedTypeVariants.length) throw Error('declared vocabulary is empty: named type form');
 const namedTypeForms = declared(namedTypeVariants.map((row) => row?.properties?.kind), 'named type form');
 const documentedKinds = namedKindTable(core);
 if (documentedKinds.slice().sort().join(',') !== namedTypeForms.slice().sort().join(',')) {
  throw Error('core.md named kinds [' + documentedKinds.join(',') + '] disagree with the interface schema [' + namedTypeForms.join(',') + ']');
 }
 const variantProp = (property, label) => {
  const row = namedTypeVariants.find((candidate) => candidate?.properties?.[property]);
  if (!row) throw Error('no named type variant declares ' + property + ' (' + label + ')');
  return row.properties[property];
 };
 /* The reserved primitive names — what a type reference may resolve to without being declared in
    `types`. `specification/core.md` §3 states them as a table and states that "primitive names are
    reserved"; the interface schema enumerates the same names in one place only (the tensor element
    set, which §3 describes as "numeric or bool primitive"). The carrier restates an upstream
    vocabulary only where two upstream files agree on it, so the two are cross-checked as SETS here,
    with `unit` — a primitive no tensor takes — reconciled against the documented value space rather
    than dropped. A consumer that resolved a type reference against the tensor enum alone would
    refuse `unit`, which the release declares as a primitive. */
 const primitives = primitiveTable(core);
 if (!primitives.length) throw Error('core.md no longer states the primitive type table');
 if (new Set(primitives).size !== primitives.length) throw Error('core.md primitive table names one type twice');
 const elementEnum = enumAt(variantProp('element', 'tensor element'), 'tensor element');
 const numericPrimitives = primitives.filter((name) => elementEnum.includes(name));
 if (numericPrimitives.slice().sort().join(',') !== elementEnum.slice().sort().join(',')) {
  throw Error('core.md primitives [' + primitives.join(',') + '] do not cover the schema tensor element enum [' + elementEnum.join(',') + ']');
 }
 if (elementEnum.includes('unit') || primitives.length !== elementEnum.length + 1) {
  throw Error('core.md primitive table and the schema tensor element enum differ by more than the documented unit type');
 }
 const scalarBases = enumAt(variantProp('base', 'scalar base'), 'scalar base');
 for (const name of scalarBases) {
  if (!primitives.includes(name)) throw Error('core.md primitive table omits a declared scalar base: ' + name);
 }
 /* §3 states the reference-graph rule in prose — "The reference tool limits the longest named-type
    graph path to N nodes" — and a consumer that refuses a deep type graph has to read N from the
    release instead of choosing one. Parsed per run; a reworded §3 is a build failure, not a silent
    loss of the limit. */
 const pathSentence = core.match(/limits the longest named-type graph path to (\d+) nodes/);
 if (!pathSentence) throw Error('core.md §3 no longer states the named-type graph path limit');
 const namedTypePathLimit = Number(pathSentence[1]);
 if (!Number.isSafeInteger(namedTypePathLimit) || namedTypePathLimit < 1) {
  throw Error('unreadable named-type graph path limit: ' + pathSentence[1]);
 }
 /* The timing ladder is carried, not restated by the consumer. OAIF2-087 makes the
    declared order load-bearing (a ceiling stricter than the class it sits in needs a
    stated reservation), so the index of each class is a fact about the release and
    Studio must read it rather than cache it in a browser module. */
 const timingClasses = enumAt(schema?.$defs?.facets?.properties?.timing?.properties?.class, 'timing class');
 /* OAIF2-085 states a COUNT of software-defined-vehicle architecture classes and the
    release enumerates none of them. The number is parsed out of the clause body — the
    carrier does not memorise it — and `carried` records whether any vendored file
    actually enumerates the classes, which is measured, not asserted. */
 const sdvSentence = core.match(/Each of the (\d+) software-defined-vehicle architecture classes/);
 if (!sdvSentence) throw Error('core.md no longer states the architecture-class count');
 const claimedCount = Number(sdvSentence[1]);
 if (!Number.isSafeInteger(claimedCount) || claimedCount < 1) throw Error('unreadable architecture-class count: ' + sdvSentence[1]);
 const enumerations = indexFiles.filter((row) => row.originPath.endsWith('.json')
  && /"architecture_classes"|"sdv_classes"|"placement_classes"/.test(text(join(VENDORED, row.originPath))));
 /* OAIF2-084 declares that the difference is classified "from a closed change
    vocabulary" but names none of its members anywhere in the release bytes. This is
    measured per run so a consumer can never present its own labels as upstream's. */
 const vocabularyNames = indexFiles.filter((row) => /\.(json|md|py|txt)$/.test(row.originPath))
  .filter((row) => /profile_removed|profile_added|profile_unchanged/.test(text(join(VENDORED, row.originPath))))
  .map((row) => row.originPath);
 return {
  release: OAIF_RELEASE,
  origin_repository: OAIF_UPSTREAM_REPOSITORY,
  commit: PINNED_OAIF_REVISION,
  tree: PINNED_OAIF_TREE,
  interface_format: interfaceFormat,
  canonical_profile: OAIF_CANONICAL_PROFILE,
  canonical_profile_version: OAIF_CANONICAL_PROFILE_VERSION,
  schema_id_namespace: OAIF_SCHEMA_ID_BASE,
  schema_id_note: 'The published $id family of every vendored schema lives under /schemas/4/ while the on-disk directory is the flat schemas/. An $id is a namespace, never a path in this tree, and nothing here resolves one.',
  profile_format: profiles.format,
  readers: [...OAIF_READERS],
  input_modes: [...OAIF_INPUT_MODES],
  limits: {...OAIF_LIMITS},
  profiles: enumAt(schema?.properties?.profiles?.items, 'profiles'),
  element_types: elementEnum,
  scalar_bases: [...scalarBases],
  /* The reserved names a type reference resolves to without a declaration: core.md §3's primitive
     table, which is wider than `element_types` by the single-value `unit` type. */
  primitive_types: [...primitives],
  member_kinds: declared(memberVariants.map((row) => row?.properties?.kind), 'member kind'),
  member_availability: declared(memberVariants.map((row) => row?.properties?.availability), 'member availability'),
  /* The access a declaration may state. The release narrowed this to a single const (the schema's
     own $comment records the owner fork and the corpus measurement behind it), so the vocabulary is
     read from that const rather than remembered: a consumer that typed "read" itself would be
     stating a rule it does not own. */
  member_access: declared(memberVariants.map((row) => row?.properties?.access), 'member access'),
  member_required_fields: Object.fromEntries(memberVariants
   .map((row) => [row.properties.kind.const, [...(row.required ?? [])]])
   .sort((a, b) => a[0] < b[0] ? -1 : 1)),
  named_type_forms: namedTypeForms,
  /* The rule the reference graph check enforces, with the file it was parsed out of, so a refusal
     can cite §3 rather than the number alone. */
  named_type_path_limit: {nodes: namedTypePathLimit, source: VOCABULARY_SOURCES.core},
  /* Which carried payload holds which grammar, so a consumer resolves the grammar by reading the
     authority instead of typing a payload id. The digests of these payloads live in
     OAIF_CARRIER_PINS, which is the one place a pin for them is stated. */
  declaration_grammars: DECLARATION_GRAMMARS.map(({payload, originPath}) => ({payload, origin_path: originPath})),
  outcomes: enumAt(schema?.$defs?.outcome, 'outcome'),
  facet_keys: Object.keys(schema?.$defs?.facets?.properties ?? {}).sort(),
  distribution_scopes: enumAt(schema?.$defs?.facets?.properties?.distribution?.properties?.scope, 'distribution scope'),
  compute_devices: enumAt(schema?.$defs?.facets?.properties?.compute?.properties?.devices?.items, 'compute device'),
  profile_obligations: Object.fromEntries(Object.entries(profiles.profiles)
   .map(([name, row]) => [name, {
    required_facets: row?.required_facets ?? [], critical_path: row?.critical_path ?? null,
    ...(row?.state_mode ? {state_mode: row.state_mode} : {}),
    ...(row?.conflicts_with ? {conflicts_with: row.conflicts_with} : {}),
    ...(row?.requires_member_kind ? {requires_member_kind: row.requires_member_kind} : {}),
   }]).sort((a, b) => a[0] < b[0] ? -1 : 1)),
  placement_clauses: clauses,
  placement_enforcement: classified,
  artifact_status_classes: statusClasses,
  timing_classes: [...timingClasses],
  sdv_class_claim: {
   clause: 'OAIF2-085',
   claimed_count: claimedCount,
   enumerated_in_release_bytes: enumerations.length,
   enumerating_paths: enumerations,
   enforcement: String(enforcement['OAIF2-085'] ?? 'UNCLASSIFIED'),
   count_source: VOCABULARY_SOURCES.core,
   count_source_sha256: rows.get(VOCABULARY_SOURCES.core).sha256,
  },
  evolution_vocabulary: {
   clause: 'OAIF2-084',
   /* True only when some vendored file actually spells the member names out. Measured
      per run: Studio's consumer labels itself by this flag and never by assumption. */
   named_in_release_bytes: vocabularyNames.length > 0,
   naming_paths: vocabularyNames,
  },
 };
}

/** Read the release pin's refusal fields. A missing field is a generation failure, not a default:
    the carrier's whole point is that it states what the vendored bytes do NOT establish, and a silent
    omission there would read as an absence of the refusal. */
export function readReleasePin() {
 try {
  return JSON.parse(text(RELEASE_PIN));
 } catch (error) {
  throw Error('the carrier cannot state its refusals without the release pin: ' + RELEASE_PIN + ' — ' + error.message);
 }
}

/** Read the pin's refusal fields. A missing field is a generation failure, not a default:
    the carrier's whole point is that it states what the vendored bytes do NOT establish, and a silent
    omission there would read as an absence of the refusal. */
export function readReleaseRefusals(pin = readReleasePin()) {
 const refusals = {};
 for (const field of RELEASE_REFUSALS) {
  if (!Object.hasOwn(pin, field)) throw Error(RELEASE_PIN + ' states no ' + field + '; the carrier refuses to invent one');
  refusals[field] = pin[field];
 }
 return refusals;
}

/* Stable projection: key order is a property of how a file was written, not of the state it
   describes, so two independent derivations of one release compare equal here. */
const canonical = (value) => JSON.stringify(value, (key, inner) =>
 inner && typeof inner === 'object' && !Array.isArray(inner)
  ? Object.fromEntries(Object.keys(inner).sort().map((name) => [name, inner[name]])) : inner);

/* The payload table of the run in flight. deriveEdition6 reads the embedded bytes back instead of
   re-opening the filesystem, so the value it states is the one a browser actually receives. */
let CARRIED = new Map();
let CARRIED_PINS = {};
const payloadFromCarrier = (name) => {
 if (!CARRIED.has(name)) throw Error('the carrier holds no edition payload: ' + name);
 return CARRIED.get(name);
};

/**
 * The edition-6 block for the carrier: derived from the two control records this tool
 * embedded, then cross-checked field by field against the block the pin tool derived from
 * the same vendored bytes. Two independent readings that agree is the claim; copying one
 * into the other would prove nothing, so a disagreement — including a pin that stopped
 * stating an edition6 block at all — is a generation failure rather than a fallback.
 */
export function deriveEdition6({pin}) {
 const release = JSON.parse(payloadFromCarrier('edition:release.json'));
 const provenance = JSON.parse(payloadFromCarrier('edition:provenance.json'));
 if (release.version !== OAIF_RELEASE) {
  throw Error('edition6/release.json version ' + release.version + ' disagrees with the release axis ' + OAIF_RELEASE);
 }
 const classes = Object.entries(release.artifacts ?? {});
 const control = classes.filter(([, cls]) => cls === 'control').map(([path]) => path).sort();
 if (canonical(control) !== canonical([...EDITION_RECORDS].sort())) {
  throw Error('the carried control records do not match upstream classification: carried '
   + [...EDITION_RECORDS].sort().join('|') + ', upstream classifies ' + control.join('|'));
 }
 const tally = {};
 for (const [, cls] of classes) tally[cls] = (tally[cls] ?? 0) + 1;
 const derived = {
  source_records: [...EDITION_RECORDS],
  format: release.format,
  version: release.version,
  proposed_tag: release.proposedTag,
  publication: release.publication,
  decisions: {...release.decisions},
  source_baseline: release.sourceBaseline,
  dependencies: {...release.dependencies},
  artifact_count: classes.length,
  artifact_classification: tally,
  control_artifacts: control,
  rights_decision: provenance.rightsDecision,
  provenance_scope: provenance.scope,
  reference_distribution: Object.fromEntries(Object.entries(provenance.references ?? {})
   .map(([name, row]) => [name, row.distributed])),
 };
 if (!Object.hasOwn(pin, 'edition6')) {
  throw Error(RELEASE_PIN + ' states no edition6 block; the carrier refuses to be the only surface stating the edition axis');
 }
 for (const field of Object.keys(derived)) {
  if (canonical(derived[field]) !== canonical(pin.edition6[field])) {
   throw Error('the edition6 ' + field + ' read from the carried bytes disagrees with ' + RELEASE_PIN + ': '
    + canonical(derived[field]) + ' vs ' + canonical(pin.edition6[field]));
  }
 }
 return {
  ...derived,
  /* Quoted, not interpreted: `blocked` is what upstream states at this commit, and no Studio
     surface may present it as anything else, so the source of each word travels with it. */
  publication_source: 'edition6/release.json',
  publication_source_sha256: CARRIED_PINS['edition:release.json'].sha256,
  note: 'Derived by tools/oaif5-authority.mjs from the carried edition6 control records and cross-checked field by field against '
   + RELEASE_PIN + '. publication "blocked" and the pending decisions are upstream states, not Studio progress.',
 };
}

/** The carrier payload set: name -> {path, bytes, sha256, text}. */
export function collectCarrier() {
 const {index, rows} = readIndex();
 const payloads = [];
 const push = (name, originPath, body) => {
  const row = rows.get(originPath);
  if (!row) throw Error('payload is not in the vendored index: ' + originPath);
  const bytes = new Uint8Array(Buffer.from(body, 'utf8'));
  if (bytes.length !== row.bytes) throw Error('payload byte count differs from the vendored row for ' + originPath);
  if (sha256(bytes) !== row.sha256) throw Error('payload does not hash to the vendored row for ' + originPath);
  payloads.push({name, originPath, bytes: row.bytes, sha256: row.sha256, gitBlob: row.gitBlob, text: body});
 };
 push('corpus', 'conformance/manifest.json', text(join(VENDORED, 'conformance/manifest.json')));
 const vectors = index.files.filter((row) => row.originPath.startsWith('conformance/vectors/'))
  .map((row) => row.originPath).sort();
 if (vectors.length !== VECTORS) throw Error('the carrier must hold ' + VECTORS + ' vectors, found ' + vectors.length);
 for (const originPath of vectors) {
  const name = 'vector:' + originPath.split('/').pop().replace(/\.json$/, '');
  push(name, originPath, text(join(VENDORED, originPath)));
 }
 const sources = index.files
  .filter((row) => /examples\/.*\.(json|yaml)$/.test(row.originPath))
  .map((row) => row.originPath).sort();
 for (const originPath of sources) push('source:' + originPath, originPath, text(join(VENDORED, originPath)));
 /* The edition control records are payload bytes first and a derived summary second: pushing them
    through the same `push` means each is refused unless the vendored index pins its exact bytes,
    blob id and digest. */
 for (const originPath of EDITION_RECORDS) push('edition:' + originPath.split('/').pop(), originPath, text(join(VENDORED, originPath)));
 /* The grammars last: a schema payload is what studio/oaif5-contract.mjs validates a user document
    against, so it must be present before anything that reads one, and `push` above has already
    refused a path the vendored index does not pin. */
 for (const grammar of DECLARATION_GRAMMARS) push(grammar.payload, grammar.originPath, text(join(VENDORED, grammar.originPath)));
 const pin = readReleasePin();
 CARRIED = new Map(payloads.map((row) => [row.name, row.text]));
 CARRIED_PINS = Object.fromEntries(payloads.map((row) => [row.name, row]));
 const model = {...extractModel({files: index.files, rows}), edition6: deriveEdition6({pin})};
 /* The corpus names exactly which sources it needs; a missing one is a build
    failure, never a skipped vector. */
 const manifest = JSON.parse(payloads[0].text);
 for (const entry of manifest.vectors) {
  const vector = JSON.parse(payloads.find((p) => p.name === 'vector:' + entry.vector).text);
  if (vector.input?.mode === 'tracked_file') {
   const wanted = 'source:' + vector.input.path;
   if (!payloads.some((p) => p.name === wanted)) throw Error('tracked_file source is not carried: ' + vector.input.path);
  }
 }
 return {index, model, payloads, refusals: readReleaseRefusals(pin), sourceCount: sources.length,
  vectorCount: vectors.length, grammarCount: DECLARATION_GRAMMARS.length, editionCount: EDITION_RECORDS.length};
}

/** Emit the carrier module. Deterministic: the payload order is sorted by name. */
export function renderCarrier({model, payloads, refusals}) {
 const sorted = [...payloads].sort((a, b) => a.name < b.name ? -1 : 1);
 const pins = sorted.map(({name, originPath, bytes, sha256: digest, gitBlob}) =>
  ' ' + JSON.stringify(name) + ': ' + JSON.stringify({originPath, bytes, sha256: digest, gitBlob})).join(',\n');
 const bodies = sorted.map(({name, text: body}) =>
  ' ' + JSON.stringify(name) + ': ' + JSON.stringify(body)).join(',\n');
 return '/* SPDX-License-Identifier: Apache-2.0 */\n'
  + '/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */\n'
  + '// Generated from the vendored OAIF release bytes by tools/oaif5-authority.mjs.\n'
  + '// Do not hand-edit: every payload below is pinned by byte count, SHA-256 and git\n'
  + '// blob id, and tests/oaif5-conformance.test.mjs recomputes all three. This module\n'
  + '// imports nothing, so the studio layer stays free of Node built-ins and of any\n'
  + '// edge to services/ or tooling/ (architecture/boundaries.json).\n'
  + '//\n'
  + '// The bytes are a released upstream artefact, not an admission. CARRIER_REFUSALS below restates\n'
  + '// the refusal fields of ' + RELEASE_PIN + ' verbatim — no rights clearance, no independent review,\n'
  + '// no release authorization, no normative admission, no consumer cutover, no qualification — so a\n'
  + '// consumer quotes the recorded stance instead of paraphrasing it.\n'
  + 'export const OAIF_AUTHORITY = ' + JSON.stringify(model, null, 1) + ';\n\n'
  + 'export const OAIF_CARRIER_PINS = Object.freeze({\n' + pins + '\n});\n\n'
  + 'const PAYLOADS = {\n' + bodies + '\n};\n\n'
  + '/** The embedded text of one carried payload, or undefined. */\n'
  + 'export function payload(name) {\n'
  + ' return Object.hasOwn(PAYLOADS, name) ? PAYLOADS[name] : undefined;\n'
  + '}\n\n'
  + '/** Every carried payload name, sorted, so a reader can enumerate the set. */\n'
  + 'export function payloadNames() {\n'
  + ' return Object.keys(PAYLOADS).sort();\n'
  + '}\n\n'
  + '/** The corpus manifest plus its 35 vectors, parsed from the embedded bytes. */\n'
  + 'export function corpus() {\n'
  + ' const manifest = JSON.parse(payload("corpus"));\n'
  + ' const vectors = manifest.vectors.map((row) => JSON.parse(payload("vector:" + row.vector)));\n'
  + ' return {manifest, vectors};\n'
  + '}\n\n'
  + 'const encoder = new TextEncoder();\n\n'
  + '/** The carried payload as bytes: the digest input a pin describes. */\n'
  + 'export function payloadBytes(name) {\n'
  + ' const body = payload(name);\n'
  + ' if (typeof body !== "string") throw new Error("no such carried payload: " + String(name));\n'
  + ' return encoder.encode(body);\n'
  + '}\n\n'
  + 'export const CARRIER_REFUSALS = ' + JSON.stringify(refusals, null, 1) + ';\n'
  + 'export const CARRIER_CONSUMER_CUTOVER = CARRIER_REFUSALS.consumer_cutover;\n'
  + 'export const CARRIER_QUALIFICATION = CARRIER_REFUSALS.qualification;\n\n'
  + '/**\n'
  + ' * Recompute every embedded payload against the pins the carrier itself states.\n'
  + ' * This is the check that makes the carrier a proof rather than a copy: it runs in\n'
  + ' * the browser too, because it needs only TextEncoder and an injected digest.\n'
  + ' */\n'
  + 'export async function checkCarrierPins(digestHex) {\n'
  + ' if (typeof digestHex !== "function") throw new TypeError("a SHA-256 provider is required");\n'
  + ' const names = payloadNames();\n'
  + ' if (!names.length) throw new Error("the carrier holds no payload");\n'
  + ' const checked = [];\n'
  + ' for (const name of names) {\n'
  + '  const pin = OAIF_CARRIER_PINS[name];\n'
  + '  const bytes = payloadBytes(name);\n'
  + '  if (bytes.length !== pin.bytes) throw new Error("payload " + name + " drifted from its byte pin: " + bytes.length + " vs " + pin.bytes);\n'
  + '  const digest = await digestHex(bytes);\n'
  + '  if (digest !== pin.sha256) throw new Error("payload " + name + " drifted from its authority pin");\n'
  + '  checked.push(name);\n'
  + ' }\n'
  + ' return {payloads: checked.length, consumer_cutover: CARRIER_CONSUMER_CUTOVER, qualification: CARRIER_QUALIFICATION};\n'
  + '}\n';
}

export function main({argv = process.argv.slice(2)} = {}) {
 const check = argv.includes('--check');
 const {index, model, payloads, refusals, vectorCount, sourceCount, grammarCount, editionCount} = collectCarrier();
 const out = renderCarrier({model, payloads, refusals});
 const destination = join(ROOT, CARRIER);
 if (check) {
  if (readFileSync(destination, 'utf8') !== out) throw Error(CARRIER + ' is stale: re-run node tools/oaif5-authority.mjs');
  console.log('carrier verified: ' + payloads.length + ' payloads, ' + vectorCount + ' vectors, ' + sourceCount + ' sources, ' + grammarCount + ' grammars, ' + editionCount + ' edition records');
  return;
 }
 writeFileSync(destination, out);
 console.log('wrote ' + CARRIER + ': ' + payloads.length + ' payloads (' + vectorCount + ' vectors, '
  + sourceCount + ' sources, ' + grammarCount + ' grammars, ' + editionCount + ' edition records) from ' + index.revision + ' — ' + Buffer.byteLength(out, 'utf8') + ' bytes written');
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
 try { main(); } catch (error) { console.error('oaif5-authority: ' + error.message); process.exitCode = 1; }
}
