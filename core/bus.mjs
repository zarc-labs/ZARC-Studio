import {CODES,describe,expect} from './errors.mjs';

/* Ordered, bounded notification. Delivery is breadth-first from the queue, so
   a handler that publishes cannot starve the handlers that were already
   waiting. A bounded queue makes backpressure visible instead of unbounded:
   a full bus reports drops rather than growing without limit. */
/** Default maximum queued messages before publishes are dropped. */
export const MAX_QUEUE=1024,
/** Default maximum messages drained per {@link Bus#drain} call. */
MAX_DRAIN=256,
/** Default maximum retained error records. */
MAX_ERRORS=1024;
/**
 * Ordered, bounded notification bus. Delivery is breadth-first from the queue,
 * so a handler that publishes cannot starve handlers already waiting. A bounded
 * queue makes backpressure visible: a full bus reports drops rather than
 * growing without limit.
 */
export class Bus{
 #draining=false;
 #errorCount=0;
 #errorLimit;
 constructor({queueLimit=MAX_QUEUE,errorLimit=MAX_ERRORS}={}){
  expect(Number.isInteger(queueLimit)&&queueLimit>0,CODES.INVALID_INPUT,'queueLimit must be a positive integer');
  expect(Number.isInteger(errorLimit)&&errorLimit>0&&errorLimit<=MAX_ERRORS,CODES.INVALID_INPUT,'errorLimit must be 1-'+MAX_ERRORS);
  this.queueLimit=queueLimit;this.#errorLimit=errorLimit;this.reset();
 }
 /** Reset all state: handlers, queue and counters. Must not be called during dispatch. */
 reset(){
  expect(!this.#draining,CODES.CONFLICT,'Cannot reset the bus during dispatch');
  this.handlers=new Map();this.queue=[];this.delivered=0;this.dropped=0;this.errors=[];this.#errorCount=0;return this;
 }
 /**
  * Subscribe a handler to a topic.
  * @param {string} topic — non-empty topic name.
  * @param {Function} handler — called with (payload, topic) on drain.
  * @returns {Function} unsubscribe function; returns false on double-unsubscribe.
  */
 subscribe(topic,handler){
  expect(typeof topic==='string'&&topic.length>0,CODES.INVALID_INPUT,'Topic must be a non-empty string');
  expect(typeof handler==='function',CODES.INVALID_INPUT,'Handler must be a function');
  const set=this.handlers.get(topic)||new Set();set.add(handler);this.handlers.set(topic,set);
  /* Report whether this call actually detached the handler, so a double
     unsubscribe is visible rather than reported as a second removal. */
  return()=>{const current=this.handlers.get(topic);if(!current)return false;const removed=current.delete(handler);if(!current.size)this.handlers.delete(topic);return removed};
 }
 /**
  * Enqueue a message for delivery. Returns false and increments `dropped`
  * when the queue is full.
  * @param {string} topic
  * @param {unknown} payload
  * @returns {boolean} true when the message was enqueued.
  */
 publish(topic,payload){
  expect(typeof topic==='string'&&topic.length>0,CODES.INVALID_INPUT,'Topic must be a non-empty string');
  if(this.queue.length>=this.queueLimit){this.dropped+=1;return false}
  this.queue.push({topic,payload});return true;
 }
 /* Drain at most maxDrain messages. A handler that throws is isolated: the
    failure is recorded and the remaining subscribers and messages still run.
    Reentrant drains and resets are rejected to preserve message ordering
    and the outer drain budget. Retain the newest bounded failure records
    while reporting the cumulative failure count until reset. */
 /**
  * Deliver at most `maxDrain` queued messages. A handler that throws is
  * isolated; the failure is recorded and remaining subscribers still run.
  * @param {number} [maxDrain=MAX_DRAIN] — positive integer drain budget.
  * @returns {number} the number of messages processed.
  */
 drain(maxDrain=MAX_DRAIN){
  expect(Number.isInteger(maxDrain)&&maxDrain>0,CODES.INVALID_INPUT,'maxDrain must be a positive integer');
  expect(!this.#draining,CODES.CONFLICT,'Cannot drain the bus during dispatch');
  let processed=0;this.#draining=true;
  try{
   while(this.queue.length&&processed<maxDrain){
    const message=this.queue.shift();processed+=1;this.delivered+=1;
    for(const handler of [...(this.handlers.get(message.topic)||[])]){
     try{handler(message.payload,message.topic)}catch(error){
      this.#errorCount+=1;
      if(this.errors.length>=this.#errorLimit)this.errors.shift();
      this.errors.push({topic:message.topic,reason:describe(error)});
     }
    }
   }
   return processed;
  }finally{this.#draining=false}
 }
 /** Number of messages still queued for delivery. */
 get pending(){return this.queue.length}
 /** Number of error records that were evicted to stay within the error limit. */
 get discardedErrors(){return this.#errorCount-this.errors.length}
 /** Aggregate state: delivered, dropped, pending, cumulative error count and sorted topic list. */
 get state(){return{delivered:this.delivered,dropped:this.dropped,pending:this.queue.length,errors:this.#errorCount,topics:[...this.handlers.keys()].sort()}}
}
