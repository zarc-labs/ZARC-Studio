# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Independent Python CSV/JSON exchange check; not a canonical admission service."""
import csv
import io
import json
import math
import re
import sys

MAX_BYTES = 16_000_000
HEADER = ['row', 'sequence', 'clockDomain', 'timeMs', 'source', 'quality', 'value', 'json']
FORMULA = re.compile(r'^[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*[=+\-@]')
NUMBER = re.compile(r'-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:e[+\-]?[0-9]+)?\Z')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_text(path):
    with open(path, 'rb') as stream:
        data = stream.read(MAX_BYTES + 1)
    require(len(data) <= MAX_BYTES, 'File exceeds byte limit')
    return data.decode('utf-8', errors='strict')


def unique_object(items):
    result = {}
    for key, value in items:
        require(key not in result, 'Duplicate JSON key')
        result[key] = value
    return result


def parse_json(value):
    def invalid_constant(_):
        raise ValueError('Nonfinite JSON constant')
    def finite_float(value):
        result = float(value)
        require(math.isfinite(result), 'Nonfinite JSON number')
        return result
    return json.loads(value, object_pairs_hook=unique_object, parse_constant=invalid_constant, parse_float=finite_float)


def same(left, right):
    if type(left) is bool or type(right) is bool:
        return type(left) is type(right) and left == right
    if isinstance(left, dict) and isinstance(right, dict):
        return left.keys() == right.keys() and all(same(left[k], right[k]) for k in left)
    if isinstance(left, list) and isinstance(right, list):
        return len(left) == len(right) and all(same(a, b) for a, b in zip(left, right))
    if type(left) is not type(right) and not (type(left) in (int, float) and type(right) in (int, float)):
        return False
    return left == right


def display_matches(cell, value):
    if value is None:
        return cell == ''
    if type(value) is bool:
        return cell == ('true' if value else 'false')
    if type(value) in (int, float):
        return NUMBER.fullmatch(cell) is not None and math.isfinite(float(cell)) and float(cell) == float(value)
    if isinstance(value, str):
        return cell == (("'" if FORMULA.match(value) else '') + value)
    return False


def verify_exchange(csv_text, reference):
    require(csv_text.endswith('\n'), 'Missing final newline')
    csv.field_size_limit(MAX_BYTES)
    reader = csv.reader(io.StringIO(csv_text, newline=''), strict=True)
    canonical = io.StringIO(newline='')
    writer = csv.writer(canonical, quoting=csv.QUOTE_ALL, lineterminator='\n')
    rows = []
    for row in reader:
        require(len(rows) < 10002 and len(row) == 8, 'Invalid row or column count')
        rows.append(row)
        writer.writerow(row)
    require(canonical.getvalue() == csv_text, 'Noncanonical CSV quoting or line endings')
    require(len(rows) >= 2 and rows[0] == HEADER and rows[1][:7] == ['metadata', '', '', '', '', '', ''], 'Invalid header or metadata row')
    metadata = parse_json(rows[1][7])
    require(isinstance(metadata, dict) and 'events' not in metadata and metadata.get('schema') == 'zarc-studio.measurement-recording/1', 'Invalid recording metadata')
    events = []
    for row in rows[2:]:
        event = parse_json(row[7])
        payload, timestamp = event['payload'], event['timestamp']
        signal = event['type'] == 'signal'
        values = ['event', event['sequence'], timestamp['clockDomain'], timestamp['timeMs'], payload['signalKey'] if signal else payload['sourceId'], payload['quality'], payload['value'] if signal else payload['label']]
        require(all(display_matches(cell, value) for cell, value in zip(row[:7], values)), 'Display column disagrees with JSON event')
        events.append(event)
    reconstructed = dict(metadata, events=events)
    require(same(reconstructed, reference), 'Reconstructed recording differs from JSON reference')
    return {'schema': 'zarc-studio.csv-reader-comparison/1', 'matched': True, 'events': len(events), 'interpretation': 'Independent Python CSV reader compared retained data with supplied JSON reference; not ASAM conformity or source authentication'}


def main(argv):
    require(len(argv) == 2, 'Usage: measurement-csv-verify.py record.csv reference.json')
    result = verify_exchange(read_text(argv[0]), parse_json(read_text(argv[1])))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except (OSError, ValueError, TypeError, KeyError, OverflowError, csv.Error, RecursionError) as error:
        print('CSV comparison refused: ' + str(error).replace('\n', ' '), file=sys.stderr)
        sys.exit(1)
