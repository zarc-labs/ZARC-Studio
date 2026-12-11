"""Read bounded offline XML metadata. Never resolve external references or execute models."""
import json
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
    import re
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

def main():
    try:
        result = inspect_xml(sys.stdin.buffer.read(MAX_BYTES + 1))
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    print(json.dumps(result, sort_keys=True))
    return 0

if __name__ == "__main__":
    sys.exit(main())
