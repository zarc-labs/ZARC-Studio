// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {availability} from './domain.mjs';

// Selected uncalibrated SI point-mass + kinematic bicycle. No tire relaxation,
// suspension, powertrain or measured vehicle envelope. Integrates a constant
// force over each 100 ms grant; drag and grip use start/peak speed explicitly.
export const SI_MODEL='si-motion/1';
export const G=9.80665;
export const DT=.1;
export const WHEELBASE=2.7;
export const MAX_STEERING=.42;
const ROLLING=.012, AIR_DENSITY=1.225, MAX_SPEED=15;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finite=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
export const SI_LIMITS=Object.freeze({wheelbaseM:WHEELBASE,maxSpeedMps:MAX_SPEED,maxSteeringRad:MAX_STEERING,
  rollingCoefficient:ROLLING,airDensityKgM3:AIR_DENSITY,stepMs:100});
export class SIMotionProvider {
  constructor(){this.reset();}
  reset(){this.state={timeMs:0,speed:0,acceleration:0,steering:0,brake:0,position:0,heading:0,energy:0,x:0,y:0,yawRate:0};return structuredClone(this.state);}
  step(p,input){
    const {throttle,brake,steering,friction=1}=input;
    const s=this.state, a=availability(p), {mass,drag,traction}=p.parameters;
    if(!finite(throttle,0,1)||!finite(brake,0,1)||!finite(steering,-1,1)||!finite(friction,.1,1)||
       !finite(s.speed,0,MAX_SPEED)||!finite(mass,100,50000)||!finite(drag,0,2)||!finite(traction,0,15))
      throw Error('Input outside SI reference motion domain');
    // No implicit drive when braking. The selected effective drag area is the
    // declared project drag parameter in m², not a measured Cd or CdA.
    const b=a.brake?brake:0, t=a.drive&&b===0?throttle:0;
    const grip=friction*G, resistance=ROLLING*G+.5*AIR_DENSITY*drag*s.speed*s.speed/mass;
    const drive=Math.min(t*traction,grip,Math.max(0,(MAX_SPEED-s.speed)/DT+resistance));
    const braking=Math.min(b*7,grip);
    const tire=drive-braking, acceleration=tire-resistance;
    const movingDt=acceleration<0&&s.speed+acceleration*DT<0?-s.speed/acceleration:DT;
    const speed=Math.max(0,s.speed+acceleration*movingDt);
    if(!finite(speed,0,MAX_SPEED+1e-10))throw Error('SI reference speed limit exceeded');
    const boundedSpeed=Math.min(speed,MAX_SPEED);
    const distance=(s.speed+boundedSpeed)*movingDt/2;
    // Conservative combined-grip allocation for the kinematic approximation:
    // reduce curvature, not measured slip, using the remaining lateral budget.
    const requested=a.steer?steering*MAX_STEERING:0;
    const peak=Math.max(s.speed,boundedSpeed);
    const lateralBudget=Math.sqrt(Math.max(0,grip*grip-tire*tire));
    const curvatureLimit=peak>0?lateralBudget/(peak*peak):Infinity;
    const curvature=clamp(Math.tan(requested)/WHEELBASE,-curvatureLimit,curvatureLimit);
    const delta=distance*curvature, heading=s.heading+delta;
    const x=s.x+(Math.abs(delta)<1e-8?distance*Math.cos(s.heading+delta/2):(Math.sin(heading)-Math.sin(s.heading))/curvature);
    const y=s.y+(Math.abs(delta)<1e-8?distance*Math.sin(s.heading+delta/2):(Math.cos(s.heading)-Math.cos(heading))/curvature);
    const next={timeMs:s.timeMs+100,speed:boundedSpeed,acceleration:(boundedSpeed-s.speed)/DT,
      steering:Math.atan(curvature*WHEELBASE)/MAX_STEERING,brake:b,position:s.position+distance,heading,
      energy:s.energy+mass*drive*distance/3600000,x,y,yawRate:delta/DT};
    if(!Object.values(next).every(Number.isFinite))throw Error('Nonfinite SI reference state');
    this.state=next;return structuredClone(next);
  }
}
