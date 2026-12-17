/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-05: worker-thread execution of admitted offline simulation
   analysis. The worker runs the reviewed reference-model sweep in an isolated
   thread and posts the result back; the parent compares it against the
   main-thread result. No network, no hardware, no physical claims. */
import {parentPort,workerData} from 'node:worker_threads';
import {runParameterSweep} from '../lab/simulation-sweep.mjs';

try {
 const {project,seed,hardware,inputs,axes,vehicleModel}=workerData??{};
 const result=runParameterSweep({project,seed,hardware,inputs,axes,vehicleModel});
 parentPort.postMessage({ok:true,result});
} catch (error) {
 parentPort.postMessage({ok:false,error:String(error?.message??error)});
}