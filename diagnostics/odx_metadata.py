"""Bounded, offline ODX/PDX DTC metadata review; no diagnostic execution.

SPDX-License-Identifier: Apache-2.0
SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""
import argparse
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import stat
import xml.etree.ElementTree as ET
import zipfile

MAX_XML = 1_000_000
MAX_PACKAGE = 4_000_000
MAX_MEMBERS = 64
MAX_NODES = 20_000
MAX_DEPTH = 64
MAX_DTCS = 512


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def field(node, name, optional=False):
    matches = node.findall(name)
    if optional and not matches:
        return None
    require(len(matches) == 1, 'Missing or duplicate DTC field: ' + name)
    value = ''.join(matches[0].itertext()).strip()
    require(0 < len(value) <= 256, 'Invalid DTC field length: ' + name)
    return value


def read_odx(data):
    require(type(data) is bytes and 0 < len(data) <= MAX_XML, 'Invalid XML size')
    source = data.decode('utf-8-sig', errors='strict')
    require('\x00' not in source and not re.search(r'<!\s*(DOCTYPE|ENTITY)', source, re.I),
            'DTD and entity declarations are unsupported')
    depth = count = 0
    rows = []
    identities = set()
    version = None
    for event, node in ET.iterparse(io.StringIO(source), events=('start', 'end')):
        if event == 'start':
            depth += 1
            count += 1
            require(depth <= MAX_DEPTH and count <= MAX_NODES, 'XML structure limit')
            if depth == 1:
                require(node.tag == 'ODX' and node.get('MODEL-VERSION') == '2.2.0',
                        'Only non-namespaced ODX 2.2.0 metadata is supported')
                version = node.get('MODEL-VERSION')
            continue
        if node.tag == 'DTC':
            require(len(rows) < MAX_DTCS, 'DTC population limit')
            identity = node.get('ID')
            require(isinstance(identity, str) and 0 < len(identity) <= 256
                    and identity not in identities, 'Missing or duplicate DTC identity')
            identities.add(identity)
            code = field(node, 'TROUBLE-CODE')
            require(re.fullmatch(r'[0-9]{1,8}', code) is not None
                    and int(code) <= 0xffffff, 'Unsupported trouble-code encoding')
            rows.append({'id': identity, 'shortName': field(node, 'SHORT-NAME'),
                         'troubleCode': int(code),
                         'displayCode': field(node, 'DISPLAY-TROUBLE-CODE', optional=True),
                         'description': field(node, 'TEXT', optional=True)})
        depth -= 1
    require(version is not None, 'Empty XML')
    return {'version': version, 'sha256': digest(data), 'dtcs': rows}


def read_pdx(data):
    require(type(data) is bytes and 0 < len(data) <= MAX_PACKAGE, 'Invalid package size')
    documents, omitted, seen = [], [], set()
    total = 0
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        members = archive.infolist()
        require(0 < len(members) <= MAX_MEMBERS, 'Package member limit')
        for entry in members:
            name = entry.filename
            path = PurePosixPath(name)
            require(0 < len(name) <= 256 and '\\' not in name and ':' not in name
                    and not path.is_absolute() and '..' not in path.parts
                    and str(path) == name and name not in seen,
                    'Unsupported or duplicate package member name')
            seen.add(name)
            kind = stat.S_IFMT(entry.external_attr >> 16)
            require(not entry.is_dir() and kind in (0, stat.S_IFREG)
                    and not entry.flag_bits & 1
                    and entry.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED),
                    'Unsupported package member type')
            total += entry.file_size
            require(entry.file_size <= MAX_XML and total <= MAX_PACKAGE,
                    'Package expanded size limit')
            if path.suffix.lower() not in ('.odx', '.odx-d'):
                omitted.append(name)
                continue
            with archive.open(entry) as stream:
                content = stream.read(MAX_XML + 1)
            require(len(content) == entry.file_size and len(content) <= MAX_XML,
                    'Invalid expanded member length')
            documents.append({'member': name, **read_odx(content)})
            require(sum(len(d['dtcs']) for d in documents) <= MAX_DTCS,
                    'Package DTC population limit')
    require(documents, 'No supported ODX metadata member')
    return {'documents': documents, 'omittedMembers': omitted}


def inspect_metadata(data, format_name):
    require(format_name in ('odx', 'pdx'), 'Unsupported input format')
    result = ({'documents': [{'member': None, **read_odx(data)}], 'omittedMembers': []}
              if format_name == 'odx' else read_pdx(data))
    return {'schema': 'zarc-studio.odx-metadata/1', 'origin': 'LOCAL_IMPORTED_UNVERIFIED',
            'format': format_name, 'sha256': digest(data), **result,
            'scope': 'DTC_METADATA_ONLY', 'conformance': 'NOT ASSERTED',
            'writeAuthority': False, 'acceptance': 'NOT RUN'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('format', choices=('odx', 'pdx'))
    parser.add_argument('file', type=Path)
    args = parser.parse_args()
    maximum = MAX_XML if args.format == 'odx' else MAX_PACKAGE
    try:
        require(args.file.is_file(), 'Input must be a regular file')
        with args.file.open('rb') as stream:
            data = stream.read(maximum + 1)
        result = inspect_metadata(data, args.format)
    except (ValueError, OSError, ET.ParseError, zipfile.BadZipFile, RuntimeError) as error:
        parser.exit(2, f'Metadata refused: {error}\n')
    print(json.dumps(result, ensure_ascii=True, sort_keys=True))


if __name__ == '__main__':
    main()
