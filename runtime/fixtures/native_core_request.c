/* SPDX-License-Identifier: MIT */
/* Fixed offline harness for the actual upstream portable ZARC C library.
 * Reused from ZARC Studio PR #20, commit 88be83e8c8292955caa80e7f6da93e8d60bfbb88. */
#include "zarc/core.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define CHECK(x) do { if (!(x)) { fprintf(stderr,"native scenario check failed: %d\n",__LINE__); return 1; } } while (0)
static void state(const char *event, const struct zarc_runtime *rt) {
    printf("{\"event\":\"%s\",\"ready\":%s,\"services\":[%d,%d]}\n",
        event,zarc_ready(rt)?"true":"false",(int)rt->services[0].state,(int)rt->services[1].state);
}
int main(int argc, char **argv) {
    char *end;
    if (argc != 2 || !*argv[1]) return 2;
    long value = strtol(argv[1], &end, 10);
    if (*end || value < 0 || value > 100) return 2;
    struct zarc_runtime rt = {0};
    const struct zarc_service svc[] = {
        {.resources=1,.mandatory=true,.hardware_ready=true},
        {.dependencies=1,.resources=2,.mandatory=true,.hardware_ready=true}
    };
    CHECK(zarc_compose(&rt,svc,2)==ZARC_OK);
    state("composed",&rt);
    CHECK(zarc_start(&rt)==ZARC_OK);
    CHECK(zarc_ready(&rt) && zarc_owns(&rt,0,0) && zarc_owns(&rt,1,1));
    state("started",&rt);
    struct zarc_request tx = {.major=1,.method=1,.value=(uint8_t)value,
        .session=1,.id=1,.valid_until_ms=100,.principal=7}, rx={0};
    uint8_t wire[ZARC_WIRE_SIZE];
    struct zarc_link link={0};
    bool repeat=false;
    zarc_link_open(&link,1);
    CHECK(zarc_encode(&tx,wire,sizeof wire)==ZARC_OK);
    CHECK(zarc_decode(wire,sizeof wire,&rx)==ZARC_OK);
    enum zarc_result result=zarc_admit(&link,&rx,7,true,10,&repeat);
    CHECK(result==ZARC_OK && !repeat && rx.value==value);
    printf("{\"event\":\"request-admitted\",\"value\":%u,\"result\":%d,\"request_id\":%u,\"repeat\":%s}\n",
        (unsigned)rx.value,(int)result,(unsigned)rx.id,repeat?"true":"false");
    result=zarc_admit(&link,&rx,7,true,11,&repeat);
    CHECK(result==ZARC_OK && repeat);
    printf("{\"event\":\"request-repeated\",\"repeat\":%s,\"result\":%d}\n",repeat?"true":"false",(int)result);
    struct zarc_queue queue={0};
    struct zarc_event ev={.epoch=1,.sequence=1,.timestamp_ms=12,.code=42}, observed={0};
    CHECK(zarc_push(&queue,&ev)==ZARC_OK && zarc_pop(&queue,&observed)==ZARC_OK);
    CHECK(observed.code==ev.code && observed.sequence==ev.sequence && observed.epoch==ev.epoch && observed.timestamp_ms==ev.timestamp_ms);
    printf("{\"event\":\"queue-delivery\",\"code\":%u,\"sequence\":%u,\"epoch\":%u,\"timestamp_ms\":%u}\n",
        (unsigned)observed.code,(unsigned)observed.sequence,(unsigned)observed.epoch,(unsigned)observed.timestamp_ms);
    zarc_fault(&rt,0);
    CHECK(!zarc_ready(&rt) && rt.services[0].state==ZARC_FAULT && rt.services[1].state==ZARC_FAULT);
    state("faulted",&rt);
    zarc_stop(&rt);
    CHECK(rt.services[0].state==ZARC_STOPPED && rt.services[1].state==ZARC_STOPPED);
    state("stopped",&rt);
    zarc_link_close(&link);
    return 0;
}
