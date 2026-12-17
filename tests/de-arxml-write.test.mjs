/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded ARXML writer (closure wave W7, item S29-03): parse(export(profile))
// stability over the declared AUTOSAR r4.0 default-namespace CAN subset.
// Offline declared-metadata fixtures only; no schema conformance is claimed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseArxmlProfile,exportArxmlProfile} from '../lab/dbc-profile.mjs';

const arxmlFixture=`<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<AUTOSAR xmlns="http://autosar.org/schema/r4.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://autosar.org/schema/r4.0 AUTOSAR_4-2-2.xsd">
 <AR-PACKAGES>
  <AR-PACKAGE>
   <SHORT-NAME>Cluster</SHORT-NAME>
   <ELEMENTS>
    <CAN-CLUSTER>
     <SHORT-NAME>Body</SHORT-NAME>
      <CAN-FRAME-TRIGGERING>
       <SHORT-NAME>FT_Speed</SHORT-NAME>
       <FRAME-REF DEST="CAN-FRAME">/Frames/SpeedFrame</FRAME-REF>
       <CAN-ADDRESSING-MODE>STANDARD</CAN-ADDRESSING-MODE>
       <IDENTIFIER>0x100</IDENTIFIER>
      </CAN-FRAME-TRIGGERING>
    </CAN-CLUSTER>
   </ELEMENTS>
  </AR-PACKAGE>
  <AR-PACKAGE>
   <SHORT-NAME>Frames</SHORT-NAME>
   <ELEMENTS>
    <CAN-FRAME>
     <SHORT-NAME>SpeedFrame</SHORT-NAME>
     <FRAME-LENGTH>8</FRAME-LENGTH>
     <PDU-TO-FRAME-MAPPINGS>
      <PDU-TO-FRAME-MAPPING>
       <SHORT-NAME>Speed_Map</SHORT-NAME>
       <PACKING-BYTE-ORDER>MOST-SIGNIFICANT-BYTE-LAST</PACKING-BYTE-ORDER>
       <PDU-REF DEST="I-SIGNAL-I-PDU">/PDUs/Speed_PDU</PDU-REF>
       <START-POSITION>0</START-POSITION>
      </PDU-TO-FRAME-MAPPING>
     </PDU-TO-FRAME-MAPPINGS>
    </CAN-FRAME>
   </ELEMENTS>
  </AR-PACKAGE>
  <AR-PACKAGE>
   <SHORT-NAME>PDUs</SHORT-NAME>
   <ELEMENTS>
    <I-SIGNAL-I-PDU>
     <SHORT-NAME>Speed_PDU</SHORT-NAME>
     <LENGTH>8</LENGTH>
     <I-SIGNAL-TO-PDU-MAPPINGS>
      <I-SIGNAL-TO-I-PDU-MAPPING>
       <SHORT-NAME>Speed_Map</SHORT-NAME>
       <I-SIGNAL-REF DEST="I-SIGNAL">/Signals/EngineSpeed</I-SIGNAL-REF>
       <PACKING-BYTE-ORDER>MOST-SIGNIFICANT-BYTE-LAST</PACKING-BYTE-ORDER>
       <START-POSITION>0</START-POSITION>
       <TRANSFER-PROPERTY>PENDING</TRANSFER-PROPERTY>
      </I-SIGNAL-TO-I-PDU-MAPPING>
      <I-SIGNAL-TO-I-PDU-MAPPING>
       <SHORT-NAME>Temp_Map</SHORT-NAME>
       <I-SIGNAL-REF DEST="I-SIGNAL">/Signals/CoolantTemp</I-SIGNAL-REF>
       <PACKING-BYTE-ORDER>MOST-SIGNIFICANT-BYTE-LAST</PACKING-BYTE-ORDER>
       <START-POSITION>16</START-POSITION>
       <TRANSFER-PROPERTY>TRIGGERED</TRANSFER-PROPERTY>
      </I-SIGNAL-TO-I-PDU-MAPPING>
     </I-SIGNAL-TO-PDU-MAPPINGS>
    </I-SIGNAL-I-PDU>
   </ELEMENTS>
  </AR-PACKAGE>
  <AR-PACKAGE>
   <SHORT-NAME>Signals</SHORT-NAME>
   <ELEMENTS>
    <I-SIGNAL>
     <SHORT-NAME>EngineSpeed</SHORT-NAME>
     <LENGTH>16</LENGTH>
     <NETWORK-REPRESENTATION-PROPS>
      <SW-DATA-DEF-PROPS-VARIANTS>
       <SW-DATA-DEF-PROPS-CONDITIONAL>
        <BASE-TYPE-REF DEST="SW-BASE-TYPE">/BaseTypes/uint16</BASE-TYPE-REF>
       </SW-DATA-DEF-PROPS-CONDITIONAL>
      </SW-DATA-DEF-PROPS-VARIANTS>
     </NETWORK-REPRESENTATION-PROPS>
    </I-SIGNAL>
    <I-SIGNAL>
     <SHORT-NAME>CoolantTemp</SHORT-NAME>
     <LENGTH>8</LENGTH>
     <NETWORK-REPRESENTATION-PROPS>
      <SW-DATA-DEF-PROPS-VARIANTS>
       <SW-DATA-DEF-PROPS-CONDITIONAL>
        <BASE-TYPE-REF DEST="SW-BASE-TYPE">/BaseTypes/sint8</BASE-TYPE-REF>
       </SW-DATA-DEF-PROPS-CONDITIONAL>
      </SW-DATA-DEF-PROPS-VARIANTS>
     </NETWORK-REPRESENTATION-PROPS>
    </I-SIGNAL>
   </ELEMENTS>
  </AR-PACKAGE>
 </AR-PACKAGES>
</AUTOSAR>`;

const tracked=p=>JSON.stringify({
  rootNamespace:p.rootNamespace,
  signals:p.signals.map(s=>[s.name,s.lengthBits,s.baseTypeRef]),
  pdus:p.pdus.map(p=>[p.name,p.lengthBytes,p.mappings.map(m=>[m.signalName,m.startPositionBit,m.packing,m.transferProperty])]),
  frames:p.frames.map(f=>[f.name,f.lengthBytes,f.mappings.map(m=>[m.pduName,m.startPositionBit,m.packing])]),
  triggerings:p.triggerings.map(t=>[t.name,t.framePath,t.addressingMode,t.identifier])
});

test('bounded ARXML writer round-trips the declared CAN subset',()=>{
  const first=parseArxmlProfile(arxmlFixture);
  const written=exportArxmlProfile(first);
  assert.match(written,/^<\?xml version="1\.0" encoding="UTF-8"\?>\n/);
  assert.match(written,/<AUTOSAR xmlns="http:\/\/autosar\.org\/schema\/r4\.0">/);
  const second=parseArxmlProfile(written);
  assert.equal(tracked(second),tracked(first));
  // Idempotence: exporting the re-parsed profile yields identical bytes.
  assert.equal(exportArxmlProfile(second),written);
  // The writer never invents physical semantics or unsupported elements.
  assert.ok(!/MSB_FIRST|SECURED|COMPU-METHOD/.test(written));
});

test('bounded ARXML writer refuses profiles outside the declared subset',()=>{
  const profile=parseArxmlProfile(arxmlFixture);
  assert.throws(()=>exportArxmlProfile(null),/ARXML write/);
  assert.throws(()=>exportArxmlProfile({...profile,profile:'other/1'}),/ARXML write/);
  assert.throws(()=>exportArxmlProfile({...profile,rootNamespace:'urn:other'}),/ARXML write/);
  assert.throws(()=>exportArxmlProfile({...profile,signals:[]}),/ARXML write/);
  assert.throws(()=>exportArxmlProfile({...profile,pdus:[{name:'X',lengthBytes:0,mappings:[]}]}),/ARXML write/);
  // MSB-first packing is refused by the parser, so it never reaches the writer;
  // a hand-edited profile carrying it must still be refused.
  const msb=JSON.parse(JSON.stringify(profile));
  msb.pdus[0].mappings[0].packing='MOST-SIGNIFICANT-BYTE-FIRST';
  assert.throws(()=>exportArxmlProfile(msb),/ARXML write/);
  // Identifiers outside the addressing range and bad names are refused.
  const badId=JSON.parse(JSON.stringify(profile));
  badId.triggerings[0].identifier=0x20000000;
  assert.throws(()=>exportArxmlProfile(badId),/ARXML write/);
  const badName=JSON.parse(JSON.stringify(profile));
  badName.signals[0].name='9lives';
  assert.throws(()=>exportArxmlProfile(badName),/ARXML write/);
  // Unsupported transfer properties are refused.
  const badTransfer=JSON.parse(JSON.stringify(profile));
  badTransfer.pdus[0].mappings[0].transferProperty='NO-REPEATING';
  assert.throws(()=>exportArxmlProfile(badTransfer),/ARXML write/);
});

test('bounded ARXML writer output re-parses with no ignored elements',()=>{
  const written=exportArxmlProfile(parseArxmlProfile(arxmlFixture));
  const reparsed=parseArxmlProfile(written);
  // The writer emits only tracked-subset content plus structural tags:
  // <AR-PACKAGES>, 4x <AR-PACKAGE>, 4x package <SHORT-NAME>, 4x <ELEMENTS>.
  // No payload element outside the tracked subset is ever invented.
  assert.equal(reparsed.ignoredElementCount,13);
});