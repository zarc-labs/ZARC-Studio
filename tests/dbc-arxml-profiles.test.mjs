/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Selected DBC/ARXML interoperability: little-endian DBC decoding over the
// admitted parser subset, and the strict AUTOSAR r4.0 ARXML CAN profile reader.
// Offline declared-metadata fixtures only; no physical semantics are claimed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDbcProfile,parseArxmlProfile} from '../lab/dbc-profile.mjs';
import {decodeDbcMessage} from '../lab/network-observations.mjs';

const dbcProfile=`VERSION ""
NS_ :
BS_:
BU_: ECU_A ECU_B
BO_ 100 SpeedMsg: 3 ECU_A
 SG_ EngineSpeed : 0|16@1+ (0.25,0) [0|16000] "rpm" ECU_B
 SG_ Coolant : 16|8@1- (1,-40) [-40|215] "C" ECU_B
`;

const arxmlFixture=`<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<AUTOSAR xmlns="http://autosar.org/schema/r4.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://autosar.org/schema/r4.0 AUTOSAR_4-2-2.xsd">
 <AR-PACKAGES>
  <AR-PACKAGE>
   <SHORT-NAME>Cluster</SHORT-NAME>
   <ELEMENTS>
    <CAN-CLUSTER>
     <SHORT-NAME>Body</SHORT-NAME>
     <PHYSICAL-CHANNELS>
      <CAN-PHYSICAL-CHANNEL>
       <SHORT-NAME>Channel</SHORT-NAME>
       <FRAME-TRIGGERINGS>
        <CAN-FRAME-TRIGGERING>
         <SHORT-NAME>FT_Speed</SHORT-NAME>
         <FRAME-PORT-REFS>
          <FRAME-PORT-REF DEST="FRAME-PORT">/ECUs/ECU_A/Conn/Out</FRAME-PORT-REF>
         </FRAME-PORT-REFS>
         <FRAME-REF DEST="CAN-FRAME">/Frames/SpeedFrame</FRAME-REF>
         <PDU-TRIGGERINGS>
          <PDU-TRIGGERING>
           <SHORT-NAME>PT_Speed</SHORT-NAME>
           <I-PDU-REF DEST="I-SIGNAL-I-PDU">/PDUs/Speed_PDU</I-PDU-REF>
          </PDU-TRIGGERING>
         </PDU-TRIGGERINGS>
         <CAN-ADDRESSING-MODE>STANDARD</CAN-ADDRESSING-MODE>
         <IDENTIFIER>0x100</IDENTIFIER>
        </CAN-FRAME-TRIGGERING>
       </FRAME-TRIGGERINGS>
      </CAN-PHYSICAL-CHANNEL>
     </PHYSICAL-CHANNELS>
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
     <I-PDU-TIMING-SPECIFICATIONS>
      <I-PDU-TIMING>
       <MINIMUM-DELAY>0.02</MINIMUM-DELAY>
      </I-PDU-TIMING>
     </I-PDU-TIMING-SPECIFICATIONS>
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
     <UNUSED-BIT-PATTERN>0</UNUSED-BIT-PATTERN>
    </I-SIGNAL-I-PDU>
   </ELEMENTS>
  </AR-PACKAGE>
  <AR-PACKAGE>
   <SHORT-NAME>Signals</SHORT-NAME>
   <ELEMENTS>
    <I-SIGNAL>
     <SHORT-NAME>EngineSpeed</SHORT-NAME>
     <DATA-TYPE-POLICY>LEGACY</DATA-TYPE-POLICY>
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

test('DBC decoding admits only the parser subset and never infers physical semantics',()=>{
 const result=decodeDbcMessage(dbcProfile,100,[0x10,0x27,0xff]);
 assert.equal(result.schema,'zarc-studio.dbc-message-decoding/1');
 assert.deepEqual(result.signals.map(s=>[s.name,s.raw,s.value,s.unit]),[['EngineSpeed',10000,2500,'rpm'],['Coolant',-1,-41,'C']]);
 assert.deepEqual(result.signals.map(s=>[s.min,s.max]),[[0,16000],[-40,215]]);
 result.signals[0].value=999;
 assert.equal(decodeDbcMessage(dbcProfile,100,[0x10,0x27,0xff]).signals[0].value,2500);
 for(const bytes of [[0x10,0x27],[0x10,0x27,0xff,0x01],[0x10,0x27,256],[0x10,0x27,-1],[0x10,0x27,1.5],new Uint8Array([1,2,3]),'abc',[]])assert.throws(()=>decodeDbcMessage(dbcProfile,100,bytes));
 for(const id of [999,-1,1.5,'100',null,0x20000000])assert.throws(()=>decodeDbcMessage(dbcProfile,id,[1,2,3]));
 const motorola=dbcProfile.replace('@1+','@0+');
 assert.throws(()=>decodeDbcMessage(motorola,100,[1,2,3]));
 assert.throws(()=>decodeDbcMessage('not a profile',100,[1,2,3]));
 assert.equal(parseDbcProfile(dbcProfile).messages[0].signals.length,2);
});

test('DBC byte-order flag maps @1 to Intel/little-endian and rejects @0/Motorola',()=>{
 // Standard Vector/CANdb++ text convention: @0 = Motorola (big-endian),
 // @1 = Intel (little-endian). Locks parse -> layout end-to-end against the
 // inverted MD-D1-01 "adjacent finding" (see estate-waves/ag4-adjudication.md).
 const orderDbc=`VERSION ""
NS_ :
BS_:
BU_: ECU_A ECU_B
BO_ 200 OrderMsg: 4 ECU_A
 SG_ IntelSig : 0|16@1+ (1,0) [0|65535] "" ECU_B
`;
 const signal=parseDbcProfile(orderDbc).messages[0].signals[0];
 assert.equal(signal.byteOrder,'intel');
 const decoded=decodeDbcMessage(orderDbc,200,[0x34,0x12,0x00,0x00]);
 assert.equal(decoded.signals[0].raw,0x1234);   // bytes 34 12 -> little-endian
 assert.notEqual(decoded.signals[0].raw,0x3412); // a flipped flag would yield this
 assert.throws(()=>parseDbcProfile(orderDbc.replace('@1+','@0+')),/Motorola byte order unsupported/);
});

test('ARXML subset extracts the declared CAN metadata and counts ignored elements',()=>{
 const before=arxmlFixture;
 const profile=parseArxmlProfile(arxmlFixture);
 assert.equal(arxmlFixture,before);
 assert.equal(profile.profile,'zarc-studio.arxml-can-profile/1');
 assert.equal(profile.rootNamespace,'http://autosar.org/schema/r4.0');
 assert.deepEqual(profile.signals.map(s=>[s.name,s.lengthBits,s.baseTypeRef]),[['EngineSpeed',16,'/BaseTypes/uint16'],['CoolantTemp',8,'/BaseTypes/sint8']]);
 assert.equal(profile.pdus[0].name,'Speed_PDU');
 assert.equal(profile.pdus[0].lengthBytes,8);
 assert.deepEqual(profile.pdus[0].mappings.map(m=>[m.signalName,m.startPositionBit,m.transferProperty]),[['EngineSpeed',0,'PENDING'],['CoolantTemp',16,'TRIGGERED']]);
 assert.equal(profile.frames[0].name,'SpeedFrame');
 assert.deepEqual([profile.frames[0].mappings[0].pduName,profile.frames[0].mappings[0].extracted],['Speed_PDU',true]);
 assert.deepEqual([profile.triggerings[0].frameName,profile.triggerings[0].addressingMode,profile.triggerings[0].identifier],['SpeedFrame','STANDARD',256]);
 assert.ok(profile.ignoredElementCount>0);
 assert.equal(profile.limitations.length,4);
});

test('ARXML subset refuses unsupported structures, unresolved references and bad layouts',()=>{
 const swap=(from,to)=>{assert.ok(arxmlFixture.includes(from));return arxmlFixture.replace(from,to);};
 for(const bad of [
  swap('xmlns="http://autosar.org/schema/r4.0"','xmlns="http://autosar.org/schema/r3.0"'),
  swap('<SHORT-NAME>Speed_PDU</SHORT-NAME>','<SHORT-NAME>Other_PDU</SHORT-NAME>'),
  swap('<START-POSITION>16</START-POSITION>','<START-POSITION>8</START-POSITION>'),
  swap('<IDENTIFIER>0x100</IDENTIFIER>','<IDENTIFIER>0x20000000</IDENTIFIER>'),
  arxmlFixture.replace('</CAN-FRAME-TRIGGERING>',`</CAN-FRAME-TRIGGERING>
        <CAN-FRAME-TRIGGERING>
         <SHORT-NAME>FT_Dup</SHORT-NAME>
         <FRAME-REF DEST="CAN-FRAME">/Frames/SpeedFrame</FRAME-REF>
         <CAN-ADDRESSING-MODE>STANDARD</CAN-ADDRESSING-MODE>
         <IDENTIFIER>256</IDENTIFIER>
        </CAN-FRAME-TRIGGERING>`),
  swap('<TRANSFER-PROPERTY>PENDING</TRANSFER-PROPERTY>','<TRANSFER-PROPERTY>TRIGGERED_ON_CHANGE</TRANSFER-PROPERTY>'),
  swap('<PACKING-BYTE-ORDER>MOST-SIGNIFICANT-BYTE-LAST</PACKING-BYTE-ORDER>\n       <PDU-REF','<PACKING-BYTE-ORDER>MOST-SIGNIFICANT-BYTE-FIRST</PACKING-BYTE-ORDER>\n       <PDU-REF'),
  swap('</AUTOSAR>','</AUTOSAR>\n<EXTRA>1</EXTRA>'),
  swap('</AUTOSAR>',''),
  swap('<FRAME-REF DEST="CAN-FRAME">/Frames/SpeedFrame</FRAME-REF>','<FRAME-REF DEST="CAN-FRAME">/Frames/Missing</FRAME-REF>'),
  swap('<I-SIGNAL-REF DEST="I-SIGNAL">/Signals/CoolantTemp</I-SIGNAL-REF>','<I-SIGNAL-REF DEST="I-SIGNAL">/Signals/Missing</I-SIGNAL-REF>'),
  arxmlFixture.replace(' <AR-PACKAGES>',' <!-- comment -->\n <AR-PACKAGES>'),
  arxmlFixture.replace('<SHORT-NAME>Channel</SHORT-NAME>','<SHORT-NAME>Channel</SHORT-NAME>\n       <SELF-CLOSED/>'),
  arxmlFixture.replace('<LENGTH>8</LENGTH>','<LENGTH>8'),
  arxmlFixture.replace('<AUTOSAR xmlns','<AUTOSAR PREFIX:xmlns'),
  '\ufeff'+arxmlFixture
 ])assert.throws(()=>parseArxmlProfile(bad));
});

test('ARXML subset records N-PDU references without extracting them',()=>{
 const withNpdu=arxmlFixture.replace('<CAN-FRAME>\n     <SHORT-NAME>SpeedFrame</SHORT-NAME>','<CAN-FRAME>\n     <SHORT-NAME>DiagFrame</SHORT-NAME>').replace('<PDU-REF DEST="I-SIGNAL-I-PDU">/PDUs/Speed_PDU</PDU-REF>','<PDU-REF DEST="N-PDU">/PDUs/Diag_NPDU</PDU-REF>').replace('<FRAME-REF DEST="CAN-FRAME">/Frames/SpeedFrame</FRAME-REF>','<FRAME-REF DEST="CAN-FRAME">/Frames/DiagFrame</FRAME-REF>').replace('</ELEMENTS>\n  </AR-PACKAGE>\n </AR-PACKAGES>','  <N-PDU>\n   <SHORT-NAME>Diag_NPDU</SHORT-NAME>\n   <LENGTH>8</LENGTH>\n  </N-PDU>\n </ELEMENTS>\n  </AR-PACKAGE>\n </AR-PACKAGES>');
 const profile=parseArxmlProfile(withNpdu);
 const mapping=profile.frames[0].mappings[0];
 assert.equal(mapping.pduDest,'N-PDU');
 assert.equal(mapping.extracted,false);
 assert.equal(mapping.pduName,null);
});