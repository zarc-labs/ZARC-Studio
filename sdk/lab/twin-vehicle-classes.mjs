// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN §9 — Vehicle class catalog and authored synthetic baselines.
// All values are REPOSITORY-AUTHORED ILLUSTRATIVE data. No manufacturer data,
// no proprietary assets, no physical-accuracy claims. Baselines exist so every
// mission class can be instantiated, validated and consumed deterministically
// by the twin, the component model and the headless campaign.

import {PARAMETER_SCHEMA,COORDINATE_CONVENTION,createVehicleParameters,parameter,VEHICLE_CLASSES} from './twin-vehicle-parameters.mjs';
export {VEHICLE_CLASSES};

const L=(value,unit)=>parameter(value,unit,'authored');
const CLASSIFY='SYNTHETIC authored baseline; illustrative values only; physical accuracy NOT ASSERTED';

function base(){
 return {
  identification:{
   name:parameter('ZARC synthetic reference vehicle',null,'authored'),
   programNote:L(CLASSIFY,'count')
  },
  body:{
   doorCount:L(4,'count'),windowCount:L(4,'count'),seatCount:L(5,'count')
  },
  dimensions:{
   lengthM:L(4.6,'m'),widthM:L(1.85,'m'),heightM:L(1.47,'m')
  },
  mass:{
   curbMassKg:L(1450,'kg'),grossMassKg:L(2050,'kg'),payloadKg:L(600,'kg')
  },
  centerOfGravity:{
   xM:L(1.35,'m'),yM:L(0,'m'),zM:L(0.52,'m')
  },
  wheels:{
   wheelCount:L(4,'count'),axleCount:L(2,'count'),wheelbaseM:L(2.7,'m'),frontTrackM:L(1.58,'m'),rearTrackM:L(1.57,'m')
  },
  tire:{
   rimDiameterM:L(0.43,'m'),tireWidthM:L(0.225,'m'),tireAspectRatio:L(0.45,'ratio'),nominalFrictionMu:L(0.9,'ratio'),wheelMassKg:L(19,'kg')
  },
  suspension:{
   front:{type:parameter('macpherson',null,'authored'),springRateNPerM:L(25000,'N_per_m'),damperNsPerM:L(3000,'Ns_per_m'),antiRollBarNPerM:L(18000,'N_per_m_per_m')},
   rear:{type:parameter('torsion-beam',null,'authored'),springRateNPerM:L(28000,'N_per_m'),damperNsPerM:L(3400,'Ns_per_m'),antiRollBarNPerM:L(12000,'N_per_m_per_m')}
  },
  steering:{
   type:parameter('rack-and-pinion',null,'authored'),ratio:L(15,'ratio'),maxAngleDeg:L(38,'deg'),ackermann:parameter(true,null,'authored'),assist:parameter('electric',null,'authored')
  },
  drivetrain:{
   layout:parameter('fwd',null,'authored'),drivenWheelCount:L(2,'count')
  },
  powertrain:{
   primeMovers:parameter([{id:'ice-0',type:'ice',fuel:'petrol',displacementL:2.0,maxPowerKw:110,maxTorqueNm:240}],'count')
  },
  transmission:{
   type:parameter('manual',null,'authored'),forwardRatios:parameter([3.5,2.1,1.4,1.0,0.8,0.65],'ratio'),reverseRatio:L(3.3,'ratio'),finalDriveRatio:L(3.9,'ratio')
  },
  aerodynamics:{
   dragCoefficientCd:L(0.30,'ratio'),frontalAreaM2:L(2.4,'m'),cdA:parameter(Math.round(0.30*2.4*1e6)/1e6,'m','derived','dragCoefficientCd × frontalAreaM2')
  },
  sensors:parameter([
   {id:'cam-front',type:'camera-front',positionM:{xM:4.4,yM:0,zM:1.2},mounting:'body-mounted',fovDeg:120,fovProvenance:'authored',rangeM:150,rangeProvenance:'authored'},
   {id:'imu-0',type:'imu',positionM:{xM:1.35,yM:0,zM:0.4},mounting:'internal'},
   {id:'gnss-0',type:'gnss',positionM:{xM:1.35,yM:0,zM:1.45},mounting:'roof-mounted'}
  ],'count'),
  ecus:parameter([
   {id:'ecu-powertrain',name:'Powertrain controller',role:'powertrain',positionM:{xM:3.6,yM:0.4,zM:0.7}},
   {id:'ecu-body',name:'Body controller',role:'body',positionM:{xM:1.0,yM:-0.6,zM:1.0}},
   {id:'ecu-gateway',name:'Central gateway',role:'gateway',positionM:{xM:1.6,yM:0,zM:0.9}}
  ],'count'),
  network:parameter([
   {id:'bus-powertrain',type:'can-fd',bitrateMbps:5,bitrateProvenance:'authored',terminated:true,nodeCount:6,nodeCountProvenance:'authored'},
   {id:'bus-body',type:'can',bitrateMbps:0.5,bitrateProvenance:'authored',terminated:true,nodeCount:12,nodeCountProvenance:'authored'}
  ],'count'),
  software:parameter([
   {id:'sw-engine-control',name:'Engine control application',version:'1.0.0',targetEcu:'ecu-powertrain',deployment:'bare-metal'},
   {id:'sw-body-service',name:'Body comfort service',version:'1.0.0',targetEcu:'ecu-body',deployment:'bare-metal'}
  ],'count')
 };
}

function merge(target,patch){
 for(const [key,value] of Object.entries(patch)){
  if(value&&typeof value==='object'&&!Array.isArray(value)&&target[key]&&typeof target[key]==='object'&&!Array.isArray(target[key]))merge(target[key],value);
  else target[key]=value;
 }
 return target;
}

function evDrivetrain(overrides={}){
 return merge(base(),{
  powertrain:{primeMovers:parameter([{id:'motor-front',type:'electric',peakPowerKw:150,peakTorqueNm:310,maxSpeedRpm:16000,peakEfficiencyPct:96}],'count')},
  transmission:{type:parameter('single-speed',null,'authored'),forwardRatios:parameter([6.0],'ratio'),reverseRatio:null,finalDriveRatio:L(1.5,'ratio')},
  drivetrain:{layout:parameter('rwd',null,'authored'),drivenWheelCount:L(2,'count')},
  battery:{
   capacityKwh:L(58,'kWh'),nominalVoltageV:L(400,'V'),chemistry:parameter('li-ion-lfp',null,'authored'),massKg:L(320,'kg'),moduleCount:L(24,'count'),
   packLengthM:L(2.0,'m'),packWidthM:L(1.6,'m'),packHeightM:L(0.13,'m'),
   maxChargePowerKw:L(11,'kW'),maxDischargePowerKw:L(150,'kW'),chargingConnectors:parameter(['acs-type-2','ccs-type-2'],'count')
  },
  ecus:parameter([
   {id:'ecu-inverter',name:'Traction inverter controller',role:'powertrain',positionM:{xM:3.4,yM:0.3,zM:0.5}},
   {id:'ecu-bms',name:'Battery management system',role:'powertrain',positionM:{xM:1.6,yM:0,zM:0.35}},
   {id:'ecu-body',name:'Body controller',role:'body',positionM:{xM:1.0,yM:-0.6,zM:1.0}},
   {id:'ecu-gateway',name:'Central gateway',role:'gateway',positionM:{xM:1.6,yM:0,zM:0.9}}
  ],'count'),
  software:parameter([
   {id:'sw-motor-control',name:'Traction motor control',version:'2.1.0',targetEcu:'ecu-inverter',deployment:'bare-metal'},
   {id:'sw-bms-monitor',name:'Battery state monitoring',version:'2.1.0',targetEcu:'ecu-bms',deployment:'bare-metal'},
   {id:'sw-charge-service',name:'Charging service',version:'1.4.0',targetEcu:'ecu-gateway',deployment:'hypervisor-partition'}
  ],'count'),
  ...overrides
 });
}

const BUILDERS={
 'passenger-car':()=>merge(base(),{identification:{programNote:L(CLASSIFY+' · ICE passenger car','count')}}),
 'electric-vehicle':()=>merge(evDrivetrain(),{
  identification:{programNote:L(CLASSIFY+' · battery-electric passenger car','count')},
  aerodynamics:{dragCoefficientCd:L(0.23,'ratio'),frontalAreaM2:L(2.35,'m'),cdA:parameter(Math.round(0.23*2.35*1e6)/1e6,'m','derived','dragCoefficientCd × frontalAreaM2')}
 }),
 'hybrid-vehicle':()=>merge(base(),{
  identification:{programNote:L(CLASSIFY+' · series-parallel hybrid passenger car','count')},
  powertrain:{primeMovers:parameter([
   {id:'ice-0',type:'ice',fuel:'petrol',displacementL:1.5,maxPowerKw:70,maxTorqueNm:140},
   {id:'motor-0',type:'electric',peakPowerKw:50,peakTorqueNm:200,maxSpeedRpm:12000,peakEfficiencyPct:95}
  ],'count')},
  transmission:{type:parameter('cvt',null,'authored'),forwardRatios:parameter([3.5],'ratio'),reverseRatio:null,finalDriveRatio:L(4.1,'ratio')},
  battery:{capacityKwh:L(1.6,'kWh'),nominalVoltageV:L(200,'V'),chemistry:parameter('li-ion-nmc',null,'authored'),massKg:L(45,'kg'),moduleCount:L(8,'count'),packLengthM:L(1.1,'m'),packWidthM:L(0.8,'m'),packHeightM:L(0.3,'m'),maxChargePowerKw:L(3,'kW'),maxDischargePowerKw:L(50,'kW'),chargingConnectors:parameter([],'count')},
  ecus:parameter([
   {id:'ecu-hybrid',name:'Hybrid power controller',role:'powertrain',positionM:{xM:3.4,yM:0.2,zM:0.6}},
   {id:'ecu-bms',name:'Battery management system',role:'powertrain',positionM:{xM:1.8,yM:0.3,zM:0.45}},
   {id:'ecu-body',name:'Body controller',role:'body',positionM:{xM:1.0,yM:-0.6,zM:1.0}},
   {id:'ecu-gateway',name:'Central gateway',role:'gateway',positionM:{xM:1.6,yM:0,zM:0.9}}
  ],'count'),
  software:parameter([
   {id:'sw-hybrid-orchestration',name:'Hybrid torque orchestration',version:'1.2.0',targetEcu:'ecu-hybrid',deployment:'bare-metal'},
   {id:'sw-bms-monitor',name:'Battery state monitoring',version:'1.2.0',targetEcu:'ecu-bms',deployment:'bare-metal'}
  ],'count')
 }),
 'commercial-vehicle':()=>merge(base(),{
  identification:{programNote:L(CLASSIFY+' · light commercial vehicle (panel van)','count')},
  body:{doorCount:L(2,'count'),windowCount:L(2,'count'),seatCount:L(3,'count')},
  dimensions:{lengthM:L(5.0,'m'),widthM:L(1.92,'m'),heightM:L(1.97,'m')},
  mass:{curbMassKg:L(1900,'kg'),grossMassKg:L(2800,'kg'),payloadKg:L(900,'kg')},
  centerOfGravity:{xM:L(1.5,'m'),yM:L(0,'m'),zM:L(0.72,'m')},
  suspension:{rear:{type:parameter('leaf-spring',null,'authored'),springRateNPerM:L(45000,'N_per_m'),damperNsPerM:L(5000,'Ns_per_m'),antiRollBarNPerM:null}},
  drivetrain:{layout:parameter('rwd',null,'authored'),drivenWheelCount:L(2,'count')},
  powertrain:{primeMovers:parameter([{id:'ice-0',type:'ice',fuel:'diesel',displacementL:2.0,maxPowerKw:100,maxTorqueNm:320}],'count')},
  aerodynamics:{dragCoefficientCd:L(0.35,'ratio'),frontalAreaM2:L(3.6,'m'),cdA:parameter(Math.round(0.35*3.6*1e6)/1e6,'m','derived','dragCoefficientCd × frontalAreaM2')}
 }),
 'truck':()=>merge(base(),{
  identification:{programNote:L(CLASSIFY+' · rigid distribution truck','count')},
  body:{doorCount:L(2,'count'),windowCount:L(2,'count'),seatCount:L(2,'count')},
  dimensions:{lengthM:L(9.0,'m'),widthM:L(2.5,'m'),heightM:L(3.5,'m')},
  mass:{curbMassKg:L(7600,'kg'),grossMassKg:L(18000,'kg'),payloadKg:L(10000,'kg')},
  centerOfGravity:{xM:L(3.4,'m'),yM:L(0,'m'),zM:L(1.35,'m')},
  wheels:{wheelCount:L(6,'count'),axleCount:L(3,'count'),wheelbaseM:L(4.6,'m'),frontTrackM:L(2.05,'m'),rearTrackM:L(1.86,'m')},
  tire:{rimDiameterM:L(0.575,'m'),tireWidthM:L(0.295,'m'),tireAspectRatio:L(0.75,'ratio'),nominalFrictionMu:L(0.7,'ratio'),wheelMassKg:L(55,'kg')},
  suspension:{
   front:{type:parameter('leaf-spring',null,'authored'),springRateNPerM:L(300000,'N_per_m'),damperNsPerM:L(9000,'Ns_per_m'),antiRollBarNPerM:null},
   rear:{type:parameter('leaf-spring',null,'authored'),springRateNPerM:L(380000,'N_per_m'),damperNsPerM:L(12000,'Ns_per_m'),antiRollBarNPerM:null}
  },
  steering:{type:parameter('recirculating-ball',null,'authored'),ratio:L(24,'ratio'),maxAngleDeg:L(35,'deg'),ackermann:parameter(false,null,'authored'),assist:parameter('hydraulic',null,'authored')},
  drivetrain:{layout:parameter('rwd',null,'authored'),drivenWheelCount:L(4,'count')},
  powertrain:{primeMovers:parameter([{id:'ice-0',type:'ice',fuel:'diesel',displacementL:7.0,maxPowerKw:210,maxTorqueNm:1100}],'count')},
  transmission:{type:parameter('amt',null,'authored'),forwardRatios:parameter([12,8,5,3.5,2.5,1.8,1.2,1.0],'ratio'),reverseRatio:L(12,'ratio'),finalDriveRatio:L(4.4,'ratio')},
  aerodynamics:{dragCoefficientCd:L(0.7,'ratio'),frontalAreaM2:L(8.5,'m'),cdA:parameter(Math.round(0.7*8.5*1e6)/1e6,'m','derived','dragCoefficientCd × frontalAreaM2')},
  sensors:parameter([
   {id:'cam-front',type:'camera-front',positionM:{xM:8.6,yM:0,zM:2.4},mounting:'body-mounted',fovDeg:120,fovProvenance:'authored',rangeM:200,rangeProvenance:'authored'},
   {id:'radar-front',type:'radar-front',positionM:{xM:8.8,yM:0,zM:0.8},mounting:'bumper-mounted',rangeM:250,rangeProvenance:'authored'},
   {id:'gnss-imu-0',type:'gnss-imu',positionM:{xM:3.0,yM:0,zM:3.4},mounting:'roof-mounted'}
  ],'count'),
  ecus:parameter([
   {id:'ecu-powertrain',name:'Truck powertrain controller',role:'powertrain',positionM:{xM:6.5,yM:0.5,zM:0.8}},
   {id:'ecu-safety',name:'Safety domain controller',role:'domain-controller',positionM:{xM:4.0,yM:0,zM:1.6}},
   {id:'ecu-body',name:'Truck body controller',role:'body',positionM:{xM:7.5,yM:-0.8,zM:1.8}},
   {id:'ecu-gateway',name:'Central gateway',role:'gateway',positionM:{xM:5.0,yM:0,zM:1.5}}
  ],'count'),
  network:parameter([
   {id:'bus-powertrain',type:'can-fd',bitrateMbps:5,bitrateProvenance:'authored',terminated:true,nodeCount:8,nodeCountProvenance:'authored'},
   {id:'bus-safety',type:'ethernet-100base-t1',bitrateMbps:100,bitrateProvenance:'authored',terminated:true,nodeCount:6,nodeCountProvenance:'authored'},
   {id:'bus-body',type:'can',bitrateMbps:0.5,bitrateProvenance:'authored',terminated:true,nodeCount:10,nodeCountProvenance:'authored'}
  ],'count'),
  software:parameter([
   {id:'sw-engine-control',name:'Diesel engine control',version:'3.0.0',targetEcu:'ecu-powertrain',deployment:'bare-metal'},
   {id:'sw-aeb-sample',name:'Sample AEB controller (simulation-only)',version:'0.3.0',targetEcu:'ecu-safety',deployment:'hypervisor-partition'},
   {id:'sw-fleet-telemetry',name:'Fleet telemetry service',version:'1.1.0',targetEcu:'ecu-gateway',deployment:'container'}
  ],'count')
 }),
 'bus':()=>merge(base(),{
  identification:{programNote:L(CLASSIFY+' · mid-size city bus','count')},
  body:{doorCount:L(2,'count'),windowCount:L(10,'count'),seatCount:L(35,'count')},
  dimensions:{lengthM:L(10.5,'m'),widthM:L(2.55,'m'),heightM:L(3.2,'m')},
  mass:{curbMassKg:L(11500,'kg'),grossMassKg:L(19000,'kg'),payloadKg:L(2500,'kg')},
  centerOfGravity:{xM:L(4.6,'m'),yM:L(0,'m'),zM:L(1.25,'m')},
  wheels:{wheelCount:L(6,'count'),axleCount:L(2,'count'),wheelbaseM:L(5.0,'m'),frontTrackM:L(2.08,'m'),rearTrackM:L(1.86,'m')},
  tire:{rimDiameterM:L(0.575,'m'),tireWidthM:L(0.285,'m'),tireAspectRatio:L(0.7,'ratio'),nominalFrictionMu:L(0.7,'ratio'),wheelMassKg:L(50,'kg')},
  suspension:{
   front:{type:parameter('double-wishbone',null,'authored'),springRateNPerM:L(250000,'N_per_m'),damperNsPerM:L(8000,'Ns_per_m'),antiRollBarNPerM:L(60000,'N_per_m_per_m')},
   rear:{type:parameter('air-spring',null,'authored'),springRateNPerM:L(300000,'N_per_m'),damperNsPerM:L(10000,'Ns_per_m'),antiRollBarNPerM:null}
  },
  steering:{type:parameter('recirculating-ball',null,'authored'),ratio:L(20,'ratio'),maxAngleDeg:L(32,'deg'),ackermann:parameter(false,null,'authored'),assist:parameter('hydraulic',null,'authored')},
  drivetrain:{layout:parameter('rwd',null,'authored'),drivenWheelCount:L(4,'count')},
  powertrain:{primeMovers:parameter([{id:'ice-0',type:'ice',fuel:'diesel',displacementL:6.7,maxPowerKw:220,maxTorqueNm:1100}],'count')},
  transmission:{type:parameter('automatic',null,'authored'),forwardRatios:parameter([4.2,2.8,1.9,1.3,1.0,0.75],'ratio'),reverseRatio:L(3.8,'ratio'),finalDriveRatio:L(5.3,'ratio')},
  aerodynamics:{dragCoefficientCd:L(0.6,'ratio'),frontalAreaM2:L(8.0,'m'),cdA:parameter(Math.round(0.6*8.0*1e6)/1e6,'m','derived','dragCoefficientCd × frontalAreaM2')},
  ecus:parameter([
   {id:'ecu-powertrain',name:'Bus powertrain controller',role:'powertrain',positionM:{xM:9.0,yM:0.6,zM:0.7}},
   {id:'ecu-door',name:'Passenger door controller',role:'body',positionM:{xM:2.5,yM:-1.0,zM:1.4}},
   {id:'ecu-gateway',name:'Central gateway',role:'gateway',positionM:{xM:5.0,yM:0,zM:1.6}}
  ],'count'),
  software:parameter([
   {id:'sw-engine-control',name:'Diesel engine control',version:'2.4.0',targetEcu:'ecu-powertrain',deployment:'bare-metal'},
   {id:'sw-door-service',name:'Passenger door service',version:'1.0.0',targetEcu:'ecu-door',deployment:'bare-metal'}
  ],'count')
 }),
 'motorcycle':()=>merge(base(),{
  identification:{programNote:L(CLASSIFY+' · electric motorcycle (two wheels)','count')},
  body:{doorCount:L(0,'count'),windowCount:L(0,'count'),seatCount:L(2,'count')},
  dimensions:{lengthM:L(2.1,'m'),widthM:L(0.75,'m'),heightM:L(1.15,'m')},
  mass:{curbMassKg:L(210,'kg'),grossMassKg:L(390,'kg'),payloadKg:L(180,'kg')},
  centerOfGravity:{xM:L(0.75,'m'),yM:L(0,'m'),zM:L(0.55,'m')},
  wheels:{wheelCount:L(2,'count'),axleCount:L(1,'count'),wheelbaseM:L(1.45,'m'),frontTrackM:L(0.14,'m'),rearTrackM:L(0.16,'m')},
  tire:{rimDiameterM:L(0.43,'m'),tireWidthM:L(0.15,'m'),tireAspectRatio:L(0.6,'ratio'),nominalFrictionMu:L(1.0,'ratio'),wheelMassKg:L(6,'kg')},
  suspension:{
   front:{type:parameter('telescopic-fork',null,'authored'),springRateNPerM:L(22000,'N_per_m'),damperNsPerM:L(2200,'Ns_per_m'),antiRollBarNPerM:null},
   rear:{type:parameter('monoshock-swingarm',null,'authored'),springRateNPerM:L(24000,'N_per_m'),damperNsPerM:L(2600,'Ns_per_m'),antiRollBarNPerM:null}
  },
  steering:{type:parameter('fork',null,'authored'),ratio:L(10,'ratio'),maxAngleDeg:L(35,'deg'),ackermann:parameter(false,null,'authored'),assist:parameter('none',null,'authored')},
  drivetrain:{layout:parameter('single-track-rear',null,'authored'),drivenWheelCount:L(1,'count')},
  powertrain:{primeMovers:parameter([{id:'motor-rear',type:'electric',peakPowerKw:15,peakTorqueNm:80,maxSpeedRpm:10000,peakEfficiencyPct:94}],'count')},
  transmission:{type:parameter('single-speed',null,'authored'),forwardRatios:parameter([6.5],'ratio'),reverseRatio:null,finalDriveRatio:L(1.0,'ratio')},
  aerodynamics:{dragCoefficientCd:L(0.9,'ratio'),frontalAreaM2:L(0.65,'m'),cdA:parameter(Math.round(0.9*0.65*1e6)/1e6,'m','derived','dragCoefficientCd × frontalAreaM2')},
  battery:{capacityKwh:L(3.0,'kWh'),nominalVoltageV:L(100,'V'),chemistry:parameter('li-ion-nmc',null,'authored'),massKg:L(22,'kg'),moduleCount:L(12,'count'),packLengthM:L(0.5,'m'),packWidthM:L(0.3,'m'),packHeightM:L(0.25,'m'),maxChargePowerKw:L(1.5,'kW'),maxDischargePowerKw:L(20,'kW'),chargingConnectors:parameter(['acs-type-2'],'count')},
  sensors:parameter([
   {id:'cam-front',type:'camera-front',positionM:{xM:2.0,yM:0,zM:1.0},mounting:'body-mounted',fovDeg:120,fovProvenance:'authored',rangeM:60,rangeProvenance:'authored'},
   {id:'imu-0',type:'imu',positionM:{xM:0.75,yM:0,zM:0.5},mounting:'frame-mounted'},
   {id:'gnss-0',type:'gnss',positionM:{xM:0.75,yM:0,zM:1.1},mounting:'body-mounted'}
  ],'count'),
  ecus:parameter([
   {id:'ecu-motor',name:'Motor controller',role:'powertrain',positionM:{xM:1.2,yM:0.15,zM:0.45}},
   {id:'ecu-bms',name:'Battery management system',role:'powertrain',positionM:{xM:0.6,yM:-0.1,zM:0.5}},
   {id:'ecu-gateway',name:'Vehicle gateway',role:'gateway',positionM:{xM:0.9,yM:0,zM:0.7}}
  ],'count'),
  network:parameter([
   {id:'bus-power',type:'can-fd',bitrateMbps:5,bitrateProvenance:'authored',terminated:true,nodeCount:4,nodeCountProvenance:'authored'}
  ],'count'),
  software:parameter([
   {id:'sw-motor-control',name:'Motor control application',version:'1.0.0',targetEcu:'ecu-motor',deployment:'bare-metal'},
   {id:'sw-bms-monitor',name:'Battery state monitoring',version:'1.0.0',targetEcu:'ecu-bms',deployment:'bare-metal'}
  ],'count')
 }),
 'research-vehicle':()=>merge(base(),{
  identification:{programNote:L(CLASSIFY+' · instrumented research mule','count')},
  body:{doorCount:L(4,'count'),windowCount:L(4,'count'),seatCount:L(2,'count')},
  dimensions:{lengthM:L(4.9,'m'),widthM:L(1.9,'m'),heightM:L(1.7,'m')},
  mass:{curbMassKg:L(1750,'kg'),grossMassKg:L(2300,'kg'),payloadKg:L(350,'kg')},
  centerOfGravity:{xM:L(1.4,'m'),yM:L(0,'m'),zM:L(0.55,'m')},
  powertrain:{primeMovers:parameter([{id:'motor-front',type:'electric',peakPowerKw:120,peakTorqueNm:290,maxSpeedRpm:15000,peakEfficiencyPct:96}],'count')},
  transmission:{type:parameter('single-speed',null,'authored'),forwardRatios:parameter([6.0],'ratio'),reverseRatio:null,finalDriveRatio:L(1.5,'ratio')},
  drivetrain:{layout:parameter('awd',null,'authored'),drivenWheelCount:L(4,'count')},
  battery:{capacityKwh:L(40,'kWh'),nominalVoltageV:L(400,'V'),chemistry:parameter('li-ion-nmc',null,'authored'),massKg:L(240,'kg'),moduleCount:L(16,'count'),packLengthM:L(1.9,'m'),packWidthM:L(1.5,'m'),packHeightM:L(0.12,'m'),maxChargePowerKw:L(22,'kW'),maxDischargePowerKw:L(120,'kW'),chargingConnectors:parameter(['ccs-type-2','chademo'],'count')},
  aerodynamics:{dragCoefficientCd:L(0.28,'ratio'),frontalAreaM2:L(2.5,'m'),cdA:parameter(Math.round(0.28*2.5*1e6)/1e6,'m','derived','dragCoefficientCd × frontalAreaM2')},
  sensors:parameter([
   {id:'lidar-roof',type:'lidar-roof',positionM:{xM:1.6,yM:0,zM:1.85},mounting:'roof-mounted',rangeM:200,rangeProvenance:'authored'},
   {id:'lidar-fl',type:'lidar-corner',positionM:{xM:4.6,yM:0.8,zM:0.9},mounting:'bumper-mounted',rangeM:120,rangeProvenance:'authored'},
   {id:'lidar-fr',type:'lidar-corner',positionM:{xM:4.6,yM:-0.8,zM:0.9},mounting:'bumper-mounted',rangeM:120,rangeProvenance:'authored'},
   {id:'lidar-rl',type:'lidar-corner',positionM:{xM:0.2,yM:0.8,zM:0.9},mounting:'bumper-mounted',rangeM:120,rangeProvenance:'authored'},
   {id:'lidar-rr',type:'lidar-corner',positionM:{xM:0.2,yM:-0.8,zM:0.9},mounting:'bumper-mounted',rangeM:120,rangeProvenance:'authored'},
   {id:'radar-front',type:'radar-front',positionM:{xM:4.8,yM:0,zM:0.6},mounting:'bumper-mounted',rangeM:250,rangeProvenance:'authored'},
   {id:'cam-surround-0',type:'camera-surround',positionM:{xM:4.7,yM:0,zM:1.3},mounting:'body-mounted',fovDeg:180,fovProvenance:'authored',rangeM:60,rangeProvenance:'authored'},
   {id:'gnss-imu-0',type:'gnss-imu',positionM:{xM:1.6,yM:0,zM:1.7},mounting:'roof-mounted'},
   {id:'driver-monitor-0',type:'driver-monitoring',positionM:{xM:1.2,yM:0.35,zM:1.2},mounting:'internal'}
  ],'count'),
  ecus:parameter([
   {id:'ecu-central',name:'Central compute platform',role:'central-computer',positionM:{xM:1.6,yM:0,zM:0.8}},
   {id:'ecu-zonal-front',name:'Front zonal controller',role:'zonal-controller',positionM:{xM:4.2,yM:0,zM:0.7}},
   {id:'ecu-zonal-rear',name:'Rear zonal controller',role:'zonal-controller',positionM:{xM:0.6,yM:0,zM:0.7}},
   {id:'ecu-gateway',name:'Core gateway',role:'gateway',positionM:{xM:2.4,yM:0,zM:0.8}}
  ],'count'),
  network:parameter([
   {id:'bus-backbone',type:'ethernet-1000base-t1',bitrateMbps:1000,bitrateProvenance:'authored',terminated:true,nodeCount:8,nodeCountProvenance:'authored'},
   {id:'bus-chassis',type:'can-fd',bitrateMbps:5,bitrateProvenance:'authored',terminated:true,nodeCount:6,nodeCountProvenance:'authored'}
  ],'count'),
  software:parameter([
   {id:'sw-perception-stack',name:'Perception stack (sample)',version:'0.9.0',targetEcu:'ecu-central',deployment:'hypervisor-partition'},
   {id:'sw-logging-service',name:'Measurement logging service',version:'1.3.0',targetEcu:'ecu-central',deployment:'container'},
   {id:'sw-chassis-bridge',name:'Chassis signal bridge',version:'1.0.0',targetEcu:'ecu-zonal-front',deployment:'bare-metal'}
  ],'count')
 }),
 'autonomous-shuttle':()=>merge(base(),{
  identification:{programNote:L(CLASSIFY+' · low-speed autonomous shuttle','count')},
  body:{doorCount:L(2,'count'),windowCount:L(8,'count'),seatCount:L(12,'count')},
  dimensions:{lengthM:L(6.0,'m'),widthM:L(2.3,'m'),heightM:L(2.8,'m')},
  mass:{curbMassKg:L(4200,'kg'),grossMassKg:L(5600,'kg'),payloadKg:L(1400,'kg')},
  centerOfGravity:{xM:L(2.8,'m'),yM:L(0,'m'),zM:L(1.15,'m')},
  wheels:{wheelCount:L(4,'count'),axleCount:L(2,'count'),wheelbaseM:L(3.6,'m'),frontTrackM:L(1.9,'m'),rearTrackM:L(1.9,'m')},
  tire:{rimDiameterM:L(0.5,'m'),tireWidthM:L(0.235,'m'),tireAspectRatio:L(0.55,'ratio'),nominalFrictionMu:L(0.8,'ratio'),wheelMassKg:L(28,'kg')},
  suspension:{
   front:{type:parameter('double-wishbone',null,'authored'),springRateNPerM:L(90000,'N_per_m'),damperNsPerM:L(4500,'Ns_per_m'),antiRollBarNPerM:L(30000,'N_per_m_per_m')},
   rear:{type:parameter('double-wishbone',null,'authored'),springRateNPerM:L(95000,'N_per_m'),damperNsPerM:L(4800,'Ns_per_m'),antiRollBarNPerM:L(30000,'N_per_m_per_m')}
  },
  steering:{type:parameter('steer-by-wire',null,'authored'),ratio:L(12,'ratio'),maxAngleDeg:L(40,'deg'),ackermann:parameter(true,null,'authored'),assist:parameter('electric',null,'authored')},
  drivetrain:{layout:parameter('awd',null,'authored'),drivenWheelCount:L(4,'count')},
  powertrain:{primeMovers:parameter([
   {id:'motor-front',type:'electric',peakPowerKw:40,peakTorqueNm:120,maxSpeedRpm:8000,peakEfficiencyPct:95},
   {id:'motor-rear',type:'electric',peakPowerKw:40,peakTorqueNm:120,maxSpeedRpm:8000,peakEfficiencyPct:95}
  ],'count')},
  transmission:{type:parameter('single-speed',null,'authored'),forwardRatios:parameter([9.0],'ratio'),reverseRatio:null,finalDriveRatio:L(1.0,'ratio')},
  battery:{capacityKwh:L(45,'kWh'),nominalVoltageV:L(400,'V'),chemistry:parameter('li-ion-lfp',null,'authored'),massKg:L(280,'kg'),moduleCount:L(18,'count'),packLengthM:L(2.6,'m'),packWidthM:L(1.4,'m'),packHeightM:L(0.25,'m'),maxChargePowerKw:L(30,'kW'),maxDischargePowerKw:L(80,'kW'),chargingConnectors:parameter(['ccs-type-2'],'count')},
  aerodynamics:{dragCoefficientCd:L(0.5,'ratio'),frontalAreaM2:L(6.4,'m'),cdA:parameter(Math.round(0.5*6.4*1e6)/1e6,'m','derived','dragCoefficientCd × frontalAreaM2')},
  sensors:parameter([
   {id:'lidar-roof',type:'lidar-roof',positionM:{xM:3.0,yM:0,zM:2.9},mounting:'roof-mounted',rangeM:150,rangeProvenance:'authored'},
   {id:'cam-surround-0',type:'camera-surround',positionM:{xM:5.8,yM:0,zM:2.0},mounting:'body-mounted',fovDeg:180,fovProvenance:'authored',rangeM:50,rangeProvenance:'authored'},
   {id:'radar-front',type:'radar-front',positionM:{xM:5.9,yM:0,zM:0.8},mounting:'bumper-mounted',rangeM:120,rangeProvenance:'authored'},
   {id:'ultrasonic-0',type:'ultrasonic',positionM:{xM:5.95,yM:0.8,zM:0.5},mounting:'bumper-mounted',rangeM:5,rangeProvenance:'authored'},
   {id:'gnss-imu-0',type:'gnss-imu',positionM:{xM:3.0,yM:0,zM:2.7},mounting:'roof-mounted'}
  ],'count'),
  ecus:parameter([
   {id:'ecu-autonomy',name:'Autonomy compute platform',role:'central-computer',positionM:{xM:3.0,yM:0,zM:1.2}},
   {id:'ecu-zonal-left',name:'Left zonal controller',role:'zonal-controller',positionM:{xM:3.0,yM:0.9,zM:0.8}},
   {id:'ecu-zonal-right',name:'Right zonal controller',role:'zonal-controller',positionM:{xM:3.0,yM:-0.9,zM:0.8}},
   {id:'ecu-gateway',name:'Core gateway',role:'gateway',positionM:{xM:3.0,yM:0,zM:1.0}}
  ],'count'),
  network:parameter([
   {id:'bus-backbone',type:'ethernet-1000base-t1',bitrateMbps:1000,bitrateProvenance:'authored',terminated:true,nodeCount:10,nodeCountProvenance:'authored'},
   {id:'bus-body',type:'can-fd',bitrateMbps:5,bitrateProvenance:'authored',terminated:true,nodeCount:8,nodeCountProvenance:'authored'}
  ],'count'),
  software:parameter([
   {id:'sw-shuttle-stack',name:'Shuttle autonomy stack (sample)',version:'0.7.0',targetEcu:'ecu-autonomy',deployment:'hypervisor-partition'},
   {id:'sw-passenger-announce',name:'Passenger announcement service',version:'1.0.0',targetEcu:'ecu-zonal-left',deployment:'container'}
  ],'count')
 }),
 'custom-architecture':()=>merge(base(),{
  identification:{programNote:L(CLASSIFY+' · zonal skateboard-style custom architecture','count')},
  body:{doorCount:L(2,'count'),windowCount:L(4,'count'),seatCount:L(4,'count')},
  dimensions:{lengthM:L(4.2,'m'),widthM:L(1.9,'m'),heightM:L(1.5,'m')},
  mass:{curbMassKg:L(1600,'kg'),grossMassKg:L(2100,'kg'),payloadKg:L(500,'kg')},
  centerOfGravity:{xM:L(2.1,'m'),yM:L(0,'m'),zM:L(0.45,'m')},
  drivetrain:{layout:parameter('awd',null,'authored'),drivenWheelCount:L(4,'count')},
  powertrain:{primeMovers:parameter([
   {id:'motor-front',type:'electric',peakPowerKw:90,peakTorqueNm:220,maxSpeedRpm:14000,peakEfficiencyPct:96},
   {id:'motor-rear',type:'electric',peakPowerKw:90,peakTorqueNm:220,maxSpeedRpm:14000,peakEfficiencyPct:96}
  ],'count')},
  transmission:{type:parameter('single-speed',null,'authored'),forwardRatios:parameter([8.0],'ratio'),reverseRatio:null,finalDriveRatio:L(1.0,'ratio')},
  battery:{capacityKwh:L(70,'kWh'),nominalVoltageV:L(800,'V'),chemistry:parameter('li-ion-nmc',null,'authored'),massKg:L(380,'kg'),moduleCount:L(28,'count'),packLengthM:L(2.4,'m'),packWidthM:L(1.7,'m'),packHeightM:L(0.11,'m'),maxChargePowerKw:L(150,'kW'),maxDischargePowerKw:L(180,'kW'),chargingConnectors:parameter(['ccs-type-2'],'count')},
  aerodynamics:{dragCoefficientCd:L(0.21,'ratio'),frontalAreaM2:L(2.3,'m'),cdA:parameter(Math.round(0.21*2.3*1e6)/1e6,'m','derived','dragCoefficientCd × frontalAreaM2')},
  sensors:parameter([
   {id:'lidar-roof',type:'lidar-roof',positionM:{xM:2.1,yM:0,zM:1.6},mounting:'roof-mounted',rangeM:200,rangeProvenance:'authored'},
   {id:'radar-front',type:'radar-front',positionM:{xM:4.1,yM:0,zM:0.6},mounting:'bumper-mounted',rangeM:250,rangeProvenance:'authored'},
   {id:'gnss-imu-0',type:'gnss-imu',positionM:{xM:2.1,yM:0,zM:1.4},mounting:'roof-mounted'}
  ],'count'),
  ecus:parameter([
   {id:'ecu-vehicle-compute',name:'Vehicle supercomputer',role:'central-computer',positionM:{xM:2.1,yM:0,zM:0.6}},
   {id:'ecu-zonal-front',name:'Front zonal controller',role:'zonal-controller',positionM:{xM:3.8,yM:0,zM:0.5}},
   {id:'ecu-zonal-rear',name:'Rear zonal controller',role:'zonal-controller',positionM:{xM:0.4,yM:0,zM:0.5}},
   {id:'ecu-gateway',name:'Core gateway',role:'gateway',positionM:{xM:2.1,yM:0.4,zM:0.6}}
  ],'count'),
  network:parameter([
   {id:'bus-backbone-a',type:'ethernet-1000base-t1',bitrateMbps:1000,bitrateProvenance:'authored',terminated:true,nodeCount:8,nodeCountProvenance:'authored'},
   {id:'bus-backbone-b',type:'ethernet-100base-t1',bitrateMbps:100,bitrateProvenance:'authored',terminated:true,nodeCount:6,nodeCountProvenance:'authored'}
  ],'count'),
  software:parameter([
   {id:'sw-drive-os',name:'Drive orchestration (sample)',version:'0.5.0',targetEcu:'ecu-vehicle-compute',deployment:'hypervisor-partition'},
   {id:'sw-zone-manager',name:'Zone manager service',version:'0.5.0',targetEcu:'ecu-zonal-front',deployment:'container'}
  ],'count')
 })
};

export const CLASS_BASELINE_BUILDERS=Object.freeze(Object.keys(BUILDERS));

export function classBaseline(vehicleClass){
 if(!VEHICLE_CLASSES.includes(vehicleClass))throw new Error('Unsupported vehicle class: '+String(vehicleClass));
 const builder=BUILDERS[vehicleClass];
 const parameters=builder();
 parameters.identification.vehicleClass=parameter(vehicleClass,null,'authored');
 return createVehicleParameters({
  schema:PARAMETER_SCHEMA,
  datasetId:'zarc:baseline:'+vehicleClass,
  revision:'synthetic-baseline-1',
  origin:'authored',
  coordinateConvention:COORDINATE_CONVENTION,
  parameters
 });
}

export function classBaselines(){
 return Object.freeze(VEHICLE_CLASSES.map(classBaseline));
}