# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import io
from pathlib import Path
import sys
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from diagnostics.odx_metadata import inspect_metadata, read_odx, read_pdx, MAX_XML

XML = b'<ODX MODEL-VERSION="2.2.0"><DTC ID="example"><SHORT-NAME>Example</SHORT-NAME><TROUBLE-CODE>123</TROUBLE-CODE><TEXT>Fixture</TEXT></DTC></ODX>'


def package(members):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
        for name, value in members:
            archive.writestr(name, value)
    return stream.getvalue()


class MetadataTests(unittest.TestCase):
    def test_selected_odx_metadata(self):
        result = inspect_metadata(XML, 'odx')
        self.assertEqual(result['documents'][0]['dtcs'][0]['troubleCode'], 123)
        self.assertIsNone(result['documents'][0]['dtcs'][0]['displayCode'])
        self.assertEqual(result['origin'], 'LOCAL_IMPORTED_UNVERIFIED')
        self.assertEqual(result['acceptance'], 'NOT RUN')
        self.assertFalse(result['writeAuthority'])
        self.assertEqual(len(result['sha256']), 64)

    def test_pdx_in_memory_members_and_omissions(self):
        data = package([('catalog.odx-d', XML), ('index.xml', b'<index/>')])
        result = inspect_metadata(data, 'pdx')
        self.assertEqual(result['omittedMembers'], ['index.xml'])
        self.assertEqual(result['documents'][0]['member'], 'catalog.odx-d')
        self.assertEqual(result, inspect_metadata(data, 'pdx'))

    def test_unsupported_xml_and_invalid_structure(self):
        for value in (b'<!DOCTYPE ODX [<!ENTITY x "x">]>' + XML,
                      XML.replace(b'2.2.0', b'2.0.0'),
                      XML.replace(b'123', b'0x7b'),
                      XML.replace(b'123', b'99999999'),
                      XML.replace(b'<SHORT-NAME>Example</SHORT-NAME>', b''),
                      XML.replace(b'</ODX>', b'') , b' ' * (MAX_XML + 1)):
            with self.subTest(value=value[:50]):
                with self.assertRaises((ValueError, __import__('xml.etree.ElementTree', fromlist=['ParseError']).ParseError)):
                    read_odx(value)

    def test_package_refuses_unsafe_names_and_expansion(self):
        for members in ([('../x.odx-d', XML)], [('/x.odx-d', XML)],
                        [('only.txt', b'none')], [('a.odx-d', b' ' * (MAX_XML + 1))]):
            with self.subTest(name=members[0][0]):
                with self.assertRaises(ValueError):
                    read_pdx(package(members))


if __name__ == '__main__':
    unittest.main()
