# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Read bounded offline XML metadata. Never resolve external references or execute models."""
import json
import math
import re
import sys
import xml.etree.ElementTree as ET

MAX_BYTES = 1024 * 1024
MAX_ELEMENTS = 10000
MAX_DEPTH = 48

def inspect_xml(data):
    if not isinstance(data, bytes) or len(data) > MAX_BYTES:
        raise ValueError("expected bounded XML bytes")
    try:
        text = data.decode("utf-8-sig", errors="strict")
    except UnicodeError as exc:
        raise ValueError("UTF-8 XML required") from exc
    if "\x00" in text or "<!DOCTYPE" in text.upper() or "<!ENTITY" in text.upper():
        raise ValueError("DTD, entities and NUL are refused")
    # Reject alternate encoding declarations rather than allowing parser-dependent interpretation.
    declaration = re.match(r"\s*<\?xml\s+([^?]*)\?>", text)
    if declaration:
        encoding = re.search(r"\bencoding\s*=\s*(['\"])(.*?)\1", declaration.group(1), re.I)
        if encoding and encoding.group(2).lower() not in ("utf-8", "utf8"):
            raise ValueError("UTF-8 XML required")
    try:
        root = ET.fromstring(text)
    except ET.ParseError as exc:
        raise ValueError("invalid XML") from exc

    def split(tag):
        if tag.startswith("{"):
            ns, name = tag[1:].split("}", 1)
            return ns, name
        return "", tag

    def bounded(value):
        if value is not None and (not isinstance(value, str) or not value or len(value) > 256 or any(ord(c) < 32 for c in value)):
            raise ValueError("invalid metadata value")
        return value

    ns, name = split(root.tag)
    stack = [(root, 1)]
    count = 0
    while stack:
        node, depth = stack.pop()
        count += 1
        if count > MAX_ELEMENTS or depth > MAX_DEPTH:
            raise ValueError("XML element or depth budget exceeded")
        if len(node.attrib) > 64:
            raise ValueError("XML attribute budget exceeded")
        # No inclusion or loading of external documents.
        if split(node.tag)[0] == "http://www.w3.org/2001/XInclude":
            raise ValueError("XInclude is unsupported")
        stack.extend((child, depth + 1) for child in node)

    def direct(local):
        matches = [child for child in root if split(child.tag) == (ns, local)]
        if len(matches) != 1:
            raise ValueError("missing or duplicate metadata element: " + local)
        return matches[0]

    def version_pair(header):
        major, minor = header.get("revMajor"), header.get("revMinor")
        if not (major and minor and major.isascii() and minor.isascii() and major.isdecimal() and minor.isdecimal() and len(major) <= 3 and len(minor) <= 3):
            raise ValueError("invalid declared revision")
        return major + "." + minor

    if name == "fmiModelDescription" and not ns:
        fmt = "FMI model description"
        version = root.get("fmiVersion")
        if version not in ("2.0", "3.0"):
            raise ValueError("unsupported FMI version")
        model = bounded(root.get("modelName"))
        if model is None:
            raise ValueError("missing model name")
        details = {"modelName": model}
    elif name == "OpenDRIVE" and not ns:
        fmt = "ASAM OpenDRIVE"
        version = version_pair(direct("header"))
        details = {}
    elif name == "OpenSCENARIO" and not ns:
        fmt = "ASAM OpenSCENARIO XML"
        version = version_pair(direct("FileHeader"))
        details = {}
    elif name == "REQ-IF" and ns == "http://www.omg.org/spec/ReqIF/20110401/reqif.xsd":
        fmt = "ReqIF"
        # The namespace identifies the format family, not a fully validated edition.
        version = None
        details = {}
    elif name == "AUTOSAR" and ns == "http://autosar.org/schema/r4.0":
        fmt = "AUTOSAR ARXML"
        version = None
        details = {}
    elif name == "ODX" and not ns:
        fmt = "ASAM ODX"
        version = bounded(root.get("MODEL-VERSION"))
        if version is None:
            raise ValueError("missing declared ODX model version")
        details = {}
    elif name == "FIBEX" and ns == "http://www.asam.net/xml/fbx":
        fmt = "FIBEX"
        version = bounded(root.get("VERSION"))
        details = {}
    else:
        raise ValueError("unsupported XML root or namespace")

    return {
        "profile": "zarc-studio.xml-metadata/1",
        "format": fmt,
        "declaredVersion": version,
        "root": name,
        "namespace": ns,
        "elementCount": count,
        "metadata": details,
        "completeness": "metadata-only",
        "schemaValidated": False,
        "sourcePreserved": False,
        "externalReferencesResolved": False,
    }

def project_xml(data):
    """Project selected engineering content; never execute or resolve models."""
    info = inspect_xml(data)
    root = ET.fromstring(data.decode("utf-8-sig"))
    ns = info["namespace"]
    def tag(name):
        return "{" + ns + "}" + name if ns else name
    def one(parent, name):
        matches = parent.findall(tag(name))
        if len(matches) != 1:
            raise ValueError("missing or duplicate " + name)
        return matches[0]
    def text(value, limit=256, optional=False):
        if value is None and optional:
            return None
        if not isinstance(value, str) or not value or len(value) > limit or any(ord(c) < 32 and c not in "\t\n\r" for c in value):
            raise ValueError("invalid content string")
        return value
    def unique(seen, value):
        if value in seen:
            raise ValueError("duplicate content identity")
        seen.add(value)
        return value
    def ref(parent, group, name):
        return text(one(one(parent, group), name).text)
    def num(value):
        try:
            number = float(value)
        except (ValueError, TypeError) as exc:
            raise ValueError("invalid geometry number") from exc
        if not math.isfinite(number) or abs(number) > 1e9:
            raise ValueError("geometry number outside supported bounds")
        return number
    fmt = info["format"]
    if fmt == "FMI model description":
        version = info["declaredVersion"]
        types = {"Real", "Integer", "Boolean", "String", "Enumeration"} if version == "2.0" else {"Float32", "Float64", "Int8", "UInt8", "Int16", "UInt16", "Int32", "UInt32", "Int64", "UInt64", "Boolean", "String", "Enumeration"}
        variables, seen = [], set()
        for item in one(root, "ModelVariables"):
            if version == "2.0":
                if item.tag != "ScalarVariable" or len(item) != 1:
                    raise ValueError("only FMI 2 scalar variable types admitted")
                node = item[0]
            else:
                node = item
            if node.tag not in types or len(node):
                raise ValueError("unsupported FMI variable type, array or nested definition")
            name = unique(seen, text(item.get("name")))
            vr = item.get("valueReference", "")
            if not re.fullmatch(r"[0-9]{1,10}", vr) or int(vr) > 4294967295:
                raise ValueError("invalid FMI value reference")
            variables.append({"name": name, "valueReference": int(vr), "type": node.tag,
                              "unit": text(node.get("unit"), optional=True),
                              "declaredType": text(node.get("declaredType"), optional=True),
                              "startLexical": text(node.get("start"), 4096, True),
                              "causality": text(item.get("causality"), optional=True),
                              "variability": text(item.get("variability"), optional=True)})
        content = {"modelName": info["metadata"]["modelName"], "variables": variables}
        omitted = ["model execution and archives", "unit/type inheritance", "defaults and all other variable attributes", "model structure, alias semantics and dependencies"]
    elif fmt == "ASAM OpenDRIVE":
        if info["declaredVersion"] not in ("1.6", "1.7", "1.8"):
            raise ValueError("unsupported OpenDRIVE content revision")
        roads, seen = [], set()
        for road in root.findall("road"):
            ident = unique(seen, text(road.get("id")))
            length = num(road.get("length"))
            if length <= 0:
                raise ValueError("nonpositive road length")
            segments, end = [], 0.0
            for geom in one(road, "planView"):
                if geom.tag != "geometry" or len(geom) != 1 or geom[0].tag != "line" or geom[0].attrib or len(geom[0]):
                    raise ValueError("only straight reference-line segments admitted")
                segment = {k: num(geom.get(k)) for k in ("s", "x", "y", "hdg", "length")}
                if segment["length"] <= 0 or not math.isclose(segment["s"], end, rel_tol=0, abs_tol=1e-6):
                    raise ValueError("noncontiguous reference-line distances")
                end = segment["s"] + segment["length"]
                segments.append(segment)
            if not segments or not math.isclose(end, length, rel_tol=0, abs_tol=1e-6):
                raise ValueError("reference-line length mismatch")
            roads.append({"id": ident, "length": length, "segments": segments})
        if not roads:
            raise ValueError("no roads admitted")
        content = {"roads": roads}
        omitted = ["lane topology and elevations", "road links and junctions", "signals, objects and all other road data", "coordinate continuity and georeference validation"]
    elif fmt == "ReqIF":
        core = one(one(root, "CORE-CONTENT"), "REQ-IF-CONTENT")
        datatypes, types, objects, seen = {}, {}, [], set()
        for dtype in one(core, "DATATYPES"):
            if dtype.tag != tag("DATATYPE-DEFINITION-STRING"):
                continue
            ident = unique(seen, text(dtype.get("IDENTIFIER")))
            bound = dtype.get("MAX-LENGTH", "")
            if not re.fullmatch(r"[0-9]{1,9}", bound) or int(bound) < 1:
                raise ValueError("invalid string datatype bound")
            datatypes[ident] = int(bound)
        for kind in one(core, "SPEC-TYPES"):
            if kind.tag != tag("SPEC-OBJECT-TYPE"):
                continue
            ident = unique(seen, text(kind.get("IDENTIFIER")))
            definitions = {}
            for definition in one(kind, "SPEC-ATTRIBUTES"):
                if definition.tag != tag("ATTRIBUTE-DEFINITION-STRING"):
                    continue
                key = unique(seen, text(definition.get("IDENTIFIER")))
                dtype = ref(definition, "TYPE", "DATATYPE-DEFINITION-STRING-REF")
                if dtype not in datatypes:
                    raise ValueError("unknown string datatype")
                definitions[key] = datatypes[dtype]
            types[ident] = definitions
        for obj in one(core, "SPEC-OBJECTS"):
            if obj.tag != tag("SPEC-OBJECT"):
                raise ValueError("unsupported specification object")
            ident = unique(seen, text(obj.get("IDENTIFIER")))
            kind = ref(obj, "TYPE", "SPEC-OBJECT-TYPE-REF")
            if kind not in types:
                raise ValueError("unknown specification object type")
            values, keys = [], set()
            for value in one(obj, "VALUES"):
                if value.tag != tag("ATTRIBUTE-VALUE-STRING"):
                    raise ValueError("only string attribute values admitted")
                key = unique(keys, ref(value, "DEFINITION", "ATTRIBUTE-DEFINITION-STRING-REF"))
                raw = value.get("THE-VALUE")
                if key not in types[kind] or raw is None or len(raw) > min(types[kind][key], 4096):
                    raise ValueError("unknown attribute or value exceeds declared bound")
                values.append({"definitionId": key, "value": raw})
            objects.append({"id": ident, "typeId": kind, "longName": text(obj.get("LONG-NAME"), optional=True), "values": values})
        content = {"objects": objects}
        omitted = ["specification hierarchies and relations", "datatype and type definitions beyond validated string references", "non-string attributes, rich text and attachments", "header and all other source fields"]
    else:
        raise ValueError("content projection not admitted for this format")
    return {"profile": "zarc-studio.xml-content/1", "format": fmt, "declaredVersion": info["declaredVersion"],
            "content": content, "completeness": "partial", "omitted": omitted, "schemaValidated": False,
            "sourcePreserved": False, "externalReferencesResolved": False}

def main():
    try:
        result = (project_xml if sys.argv[1:] == ["--content"] else inspect_xml)(sys.stdin.buffer.read(MAX_BYTES + 1))
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    print(json.dumps(result, sort_keys=True))
    return 0

if __name__ == "__main__":
    sys.exit(main())
