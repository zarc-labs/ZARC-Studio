// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {Clock, MAX_STEP_MS, runSteps} from '../core/clock.mjs';
import {CODES, expect} from '../core/errors.mjs';

export const MAX_SCENARIO_STEPS = 10000;
export const MAX_CAPTURE_FRAMES = 256;
export const MAX_SESSION_TICKS = 1000000;
const check = (condition, message, code = CODES.INVALID_INPUT) => expect(condition, code, message);
const copy = value => structuredClone(value);

/** Synchronous, headless coordinator. The provider owns models, never time.
 * Trusted in-process providers implement initialize(config, seed), reset(),
 * step(dtMs, input), snapshot(), close(); optional validateInput is preflight.
 * A provider execution failure invalidates the run until reset, not retried.
 */
export class SimulationEngine {
  #provider; #clock; #status = 'ready';
  constructor(provider, config, {seed = 1, stepMs = 100} = {}) {
    check(provider && ['initialize','reset','step','snapshot','close'].every(k => typeof provider[k] === 'function'), 'Incomplete simulation provider');
    check(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Seed must be uint32');
    check(Number.isInteger(stepMs) && stepMs >= 1 && stepMs <= MAX_STEP_MS, 'Invalid logical step');
    this.#provider = provider;
    this.#clock = new Clock({stepMs});
    provider.initialize(config, seed);
  }
  get status() { return this.#status; }
  #require(...states) { check(states.includes(this.#status), `Operation not admitted in ${this.#status}`, CODES.CONFLICT); }
  start() { this.#require('ready','stopped'); this.#status = 'running'; return this.snapshot(); }
  pause() { this.#require('running'); this.#status = 'paused'; return this.snapshot(); }
  resume() { this.#require('paused'); this.#status = 'running'; return this.snapshot(); }
  stop() { this.#require('running','paused'); this.#status = 'stopped'; return this.snapshot(); }
  reset() {
    this.#require('ready','paused','stopped','failed');
    try { this.#provider.reset(); this.#clock.reset(); this.#status = 'ready'; }
    catch (error) { this.#status = 'failed'; throw error; }
    return this.snapshot();
  }
  close() {
    if (this.#status === 'closed') return;
    try { this.#provider.close(); } finally { this.#status = 'closed'; }
  }
  #tick(input) {
    check(this.#clock.state.ticks < MAX_SESSION_TICKS, 'Session tick limit exceeded; reset required', CODES.LIMIT_EXCEEDED);
    // Admission failures do not advance time or invalidate a running session.
    // validateInput is called outside the try-catch so that validation errors
    // propagate without setting status to 'failed'.
    this.#provider.validateInput?.(input);
    try {
      this.#provider.step(this.#clock.stepMs, input);
      runSteps(this.#clock, null, 1);
      return this.snapshot();
    } catch (error) { this.#status = 'failed'; throw error; }
  }
  step(input = {}) { this.#require('running'); return this.#tick(input); }
  singleStep(input = {}) {
    this.#require('ready','paused');
    const prior = this.#status;
    this.#status = 'paused';
    try { return this.#tick(input); }
    // #tick sets status to 'failed' for any error inside its timed section,
    // which covers provider execution, the clock advance and the observation snapshot.
    // Admission (validateInput) errors propagate without touching status,
    // so we restore the prior state for any non-failed error here.
    catch (error) { if (this.#status !== 'failed') this.#status = prior; throw error; }
  }
  /** Checkpoints are optional provider capabilities, distinct from observations.
   * Both capture and restore are bounded by MAX_SCENARIO_STEPS.
   * Restore is admitted only outside running sessions and must be transactional. */
  checkpoint() {
    this.#require('ready','running','paused','stopped');
    check(typeof this.#provider.checkpoint==='function','Provider has no checkpoint capability',CODES.CONFLICT);
    check(this.#clock.ticks<=MAX_SCENARIO_STEPS,'Checkpoint tick limit exceeded; reset required',CODES.LIMIT_EXCEEDED);
    return copy({version:1,stepMs:this.#clock.stepMs,ticks:this.#clock.ticks,provider:this.#provider.checkpoint()});
  }
  restore(checkpoint) {
    this.#require('ready','paused','stopped');
    check(typeof this.#provider.restore==='function','Provider has no restore capability',CODES.CONFLICT);
    check(checkpoint&&Object.keys(checkpoint).length===4&&checkpoint.version===1&&checkpoint.stepMs===this.#clock.stepMs&&Number.isSafeInteger(checkpoint.ticks)&&checkpoint.ticks>=0&&checkpoint.ticks<=MAX_SCENARIO_STEPS&&Object.hasOwn(checkpoint,'provider'),'Invalid checkpoint');
    const clock=new Clock({stepMs:this.#clock.stepMs});
    if(checkpoint.ticks)runSteps(clock,null,checkpoint.ticks);
    this.#provider.restore(checkpoint.provider,checkpoint.ticks);
    this.#clock=clock;this.#status='paused';
    return this.snapshot();
  }
  snapshot() {
    this.#require('ready','running','paused','stopped');
    try {
      return {version:1, status:this.#status, clock:this.#clock.state, model:copy(this.#provider.snapshot())};
    } catch (error) {
      // A caller cannot safely continue a run whose provider cannot report
      // its state. Keep admission errors outside this failure boundary.
      this.#status = 'failed';
      throw error;
    }
  }
}

/** Replay begins at reset and retains only a bounded suffix of detached frames. */
export function replayScenario(engine, inputs, {captureLimit = 64, checkpoint} = {}) {
  check(Array.isArray(inputs) && inputs.length <= MAX_SCENARIO_STEPS, 'Invalid scenario length');
  check(Number.isInteger(captureLimit) && captureLimit >= 0 && captureLimit <= MAX_CAPTURE_FRAMES, 'Invalid capture limit');
  if (engine.status === 'running') engine.stop();
  if(checkpoint===undefined){engine.reset();engine.start();}else{engine.restore(checkpoint);engine.resume();}
  const frames = []; let dropped = 0;
  try {
    for (const input of inputs) {
      const frame = engine.step(input);
      if (!captureLimit) { dropped++; continue; }
      if (frames.length === captureLimit) { frames.shift(); dropped++; }
      frames.push(frame);
    }
  } finally { if (engine.status === 'running') engine.stop(); }
  return {version:1, frames, dropped, final:engine.snapshot()};
}
