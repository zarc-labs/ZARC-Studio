/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Fixed host scenario: actual candidate runtime APIs, no physical ECU claim. */
#include "zarc/guest_lifecycle.h"
#include "zarc/someip_service.h"
#include <inttypes.h>
#include <stdio.h>
#define CHECK(x) do { if (!(x)) { fprintf(stderr, "native oracle failed at %d\n", __LINE__); return 1; } } while (0)

static void frame(const struct zarc_guest_set *g, const struct zarc_someip *s,
                  unsigned sequence, bool available) {
    printf("%s{\"sequence\":%u,\"controller_epoch\":%" PRIu32
           ",\"guest_epoch\":%" PRIu32 ",\"session\":%s,\"snapshot\":%s,"
           "\"availability_mask\":%" PRIu32 ",\"service_available\":%s,"
           "\"restarts\":%" PRIu32 ",\"service_expiries\":%" PRIu32 "}",
           sequence ? "," : "", sequence, g->nodes[0].epoch, g->nodes[1].epoch,
           g->session ? "true" : "false", g->snapshot ? "true" : "false",
           zarc_guest_available(g), available ? "true" : "false", g->restarts,
           s->expired_services);
}
int main(void) {
    struct zarc_guest_set guests = {0};
    struct zarc_someip service = {0};
    const struct zarc_someip_config config = { .max_ttl_ms = 1000u };
    bool available = false;
    CHECK(zarc_guest_window(&guests, 100u) == ZARC_OK);
    CHECK(zarc_guest_declare(&guests, 1u, 1u, ZARC_AVAIL_STARTUP | ZARC_AVAIL_RESET, true) == ZARC_OK);
    CHECK(zarc_guest_declare(&guests, 2u, 2u, ZARC_AVAIL_COMMUNICATION, false) == ZARC_OK);
    CHECK(zarc_guest_start(&guests, 1u, 1u) == ZARC_OK);
    CHECK(zarc_guest_start(&guests, 2u, 1u) == ZARC_OK);
    CHECK(zarc_guest_session(&guests) == ZARC_OK);
    CHECK(zarc_guest_snapshot(&guests) == ZARC_OK);
    CHECK(zarc_someip_init(&service, &config) == ZARC_OK);
    CHECK(zarc_someip_offer(&service, 0x1234u, 1u, 1u, 0u, 100u, 10u) == ZARC_OK);
    CHECK(zarc_someip_subscribe(&service, 2u, 0x1234u, 1u, 1u, 200u, 20u) == ZARC_OK);
    CHECK(zarc_someip_subscription_status(&service, 2u, 0x1234u, 1u, 30u, &available) == ZARC_OK && available);
    printf("{\"schema\":\"zarc-studio.native-service/1\",\"frames\":[");
    frame(&guests, &service, 0u, available);
    CHECK(zarc_guest_restart(&guests, 2u, 2u) == ZARC_OK);
    CHECK(!guests.session && !guests.snapshot && guests.nodes[0].epoch == 1u);
    CHECK(zarc_someip_poll(&service, 110u) == ZARC_OK);
    CHECK(zarc_someip_subscription_status(&service, 2u, 0x1234u, 1u, 110u, &available) == ZARC_OK && !available);
    frame(&guests, &service, 1u, available);
    CHECK(zarc_guest_session(&guests) == ZARC_OK);
    CHECK(zarc_guest_snapshot(&guests) == ZARC_OK);
    CHECK(zarc_someip_offer(&service, 0x1234u, 1u, 1u, 0u, 100u, 120u) == ZARC_OK);
    CHECK(zarc_someip_subscription_status(&service, 2u, 0x1234u, 1u, 130u, &available) == ZARC_OK && available);
    frame(&guests, &service, 2u, available);
    puts("],\"acceptance\":\"NOT RUN\"}");
    return ferror(stdout) ? 2 : 0;
}
