# Live ECU observability

The live collector accepts declared sources and identifies supported line formats
per record. Unknown lines are retained as text. It never guesses an ECU identity
from a message or probes devices. This is a local development tool.

## Start

From the repository root, copy `examples/observability/collector.example.json`
and edit the paths and source declarations. Paths are relative to the current
working directory. Use a dedicated output directory outside all input files.

```sh
node examples/observability/collector.mjs --config examples/observability/collector.example.json
```

Open **Live ECU observability** in the vehicle workbench and connect the output
directory. The view shows source status, severity and source filters, provenance,
clock domains, truncation and retained-window gaps. Shared workspace widgets
also show the most recent observations. Stop with Ctrl+C to drain the archives.

Each session writes a normalized `.logs.ndjson` archive and an
`.otlp.ndjson` archive. Each line in the latter is an OTLP/JSON
ExportLogsServiceRequest. The rolling `observability-live.json` contains 500
records. Studio retains up to 10,000 observed records per connection.

## Source adapters

- `file` tails newline-delimited files, handles replacement and truncation, and
  reads existing content on first connection. Set `format` to `auto` by default.
- `serial` reads a device stream as Zephyr text. Configure the device baud rate
  and permissions on the host first. Only one process should own the port.
- `logcat` launches `adb -s SERIAL logcat -v threadtime -T 100`. Set `serial`
  to the intended device. The device must authorize ADB.
- `journal` launches `journalctl --follow --output=json --lines=100`. Run on
  the Linux host whose journal is intended, or supply an exported file.
- `dlt` launches the installed COVESA `dlt-receive -a -p PORT HOST` decoder.
  Set `host` and optionally `port`. The collector captures decoded text;
  retain a separate native DLT capture if binary fidelity is required.
- `syslog` listens for UDP on 127.0.0.1 at `syslogPort`. It accepts a single
  declared source. Use a trusted local forwarder for remote ECUs.
- `otlp` enables OTLP/HTTP JSON on 127.0.0.1 at `otlpPort`, path
  `/v1/logs`. Set `serviceName` to match the resource's `service.name`.
  Unknown services, compressed requests and oversized bodies are rejected.
  gRPC is not implemented. Port 0 selects an ephemeral port for tests.

Source examples

```json
[
  {"id":"cockpit","kind":"logcat","serial":"emulator-5554"},
  {"id":"gateway","kind":"journal"},
  {"id":"front","kind":"serial","path":"/dev/ttyACM0"},
  {"id":"legacy","kind":"dlt","host":"127.0.0.1","port":3490},
  {"id":"hpc","kind":"otlp","serviceName":"hpc"}
]
```

Automatic detection recognizes the ZARC bench frame, Android threadtime,
journal JSON, common Zephyr lines, syslog headers and JSON. For other JSON
formats, configure `mapping` with `message`, `severity` and `timestamp`
dotted field paths. For new text formats, configure up to 32 `rules` with
`prefix`, `format` and optional `severity`. Rules apply to otherwise
unrecognized text. Unrecognized timestamps remain unknown. Device uptime and
Android threadtime are not converted into invented UTC timestamps.

The ZARC P01 bench emits `ZARC-LOG/1` frames from the existing record-drain
path. Capture the selected ECU console into a file or serial source. The
numeric controller, epoch, tick, service, kind, code, value and per-class
sequence remain in the record metadata. Other ZARC applications can use
`zarc_native_log_format` with their own authorized record-drain sink.

## External collection

The loopback OTLP endpoint accepts JSON requests from local OpenTelemetry
producers. The normalized archive can also be consumed by file-tail collectors.
An OpenTelemetry Collector can forward OTLP/HTTP JSON to this endpoint when
its exporter is configured for JSON encoding and the resource service name is
registered. Check the exporter version and encoding support in your installation.

```sh
curl -H 'Content-Type: application/json' --data-binary @request.json http://127.0.0.1:4318/v1/logs
```

The `.otlp.ndjson` archive contains one export request per line. A local
forwarder can POST each line to a compatible OTLP/HTTP receiver. Do not send the
whole newline-delimited file as one JSON request.

## Boundaries

This collector is for a trusted local development host. Its loopback listeners
have no authentication and must not be exposed to a vehicle network. Raw logs
may contain secrets or personal data. Set `retainRaw:false` per source to omit
the original line, and apply an appropriate data policy before sharing.
The decoded body may still contain sensitive information.

The native producer is enabled in the P01 bench application. Other firmware
requires explicit instrumentation and an authorized export policy. The existing
record queues are bounded and may sample or drop records under pressure.
The collector cannot recover records never emitted by the ECU. This work does
not establish production security, complete system instrumentation, synchronized
ECU clocks or native emulator validation.


## Separate synthetic lab

# Synthetic observability lab — implementation increment 01

This is a standalone candidate reference demonstration, not a normative OAIF profile, adopted Studio perspective or actual runtime integration. It uses deterministic authored fixtures only. Platform names and formats describe fictional sources; no device access, source probing, native decoding or collection is performed.

From the Studio repository root, run `node --test examples/observability/model.test.mjs` to validate the headless model. The lab page is `examples/observability/index.html` under the existing development server. It presents catalog visibility, explicit unsupported information, scenario observations, filters, bounded retention and retained-prefix replay. Logical ticks do not represent wall time or independent clocks.

This increment does not change the existing measurement session, trusted host, SDK, OAIF release carrier or product entrypoint. Native provider integration, OAIF normative admission, full Studio workspace composition and CI/browser validation remain separate work. Nine headless tests are scoped to this candidate. They also run through the normal Studio suite via tests/synthetic-observability.test.mjs. The page supports export and read-only import of its exact synthetic fixture recordings. Imported recordings cannot become a running scenario; reset starts a new session. Unsupported synthetic records are refused. Browser execution and full repository regression verification remain outstanding.
