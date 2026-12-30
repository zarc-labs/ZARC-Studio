/* SPDX-License-Identifier: Apache-2.0 */
/* Host-only campaign: upstream IPC admission plus actual host guest processes.
 * The upstream IPC session is an admission model, not a hardware mailbox. */
#include "provider.hpp"
#include "zarc/ipc_session.h"
#include <iostream>
using namespace zarc;
#define CHECK(x) do { if (!(x)) { std::cerr << "IPC campaign failed at " << __LINE__ << '\n'; return 1; } } while (0)
int main(int argc, char **argv) {
    if (argc != 2) return 2;
    struct zarc_ipc_link link{};
    struct zarc_ipc_session session{};
    CHECK(zarc_ipc_publish(&link, 1, ZARC_IPC_MAILBOX, 2, 1, 2, true) == ZARC_OK);
    CHECK(zarc_ipc_open(&session, &link, 1, 1) == ZARC_OK);
    QemuGuest a({argv[1]}, std::chrono::seconds(10)), b({argv[1]}, std::chrono::seconds(10));
    CHECK(a.configure(1,1) && b.configure(2,2) && a.initialize() && b.initialize());
    CHECK(a.step(10) && b.step(10));
    const auto peer_epoch = a.link_epoch(), consumer_epoch = b.link_epoch();
    CHECK(zarc_ipc_submit(&session, 101, 1) == ZARC_OK);
    CHECK(zarc_ipc_submit(&session, 102, 1) == ZARC_OK);
    const auto full = zarc_ipc_submit(&session, 103, 1);
    CHECK(full == ZARC_FULL && session.depth == 2);
    const Message first{10,1,1,2,42,1};
    std::uint32_t value = 0;
    CHECK(b.receive(first) && b.observe_transformed(first,value));
    CHECK(zarc_ipc_complete(&session, 101) == ZARC_OK);
    const auto first_value = value;
    CHECK(first_value == 10752u);
    CHECK(a.reset() && a.link_epoch() != peer_epoch && b.link_epoch() == consumer_epoch);
    CHECK(zarc_ipc_restart(&session, 2) == ZARC_OK && session.depth == 0);
    const auto stale = zarc_ipc_submit(&session, 102, 1);
    CHECK(stale == ZARC_EXPIRED);
    CHECK(zarc_ipc_complete(&session, 102) == ZARC_UNKNOWN);
    CHECK(zarc_ipc_submit(&session, 103, 2) == ZARC_UNAVAILABLE);
    CHECK(zarc_ipc_reopen(&session) == ZARC_OK);
    CHECK(a.step(20) && b.step(20));
    CHECK(zarc_ipc_submit(&session, 103, 2) == ZARC_OK);
    // The consumer process retains its own protocol epoch across peer restart.
    const Message second{20,2,1,2,17,1};
    CHECK(b.receive(second) && b.observe_transformed(second,value));
    CHECK(value == 4352u);
    CHECK(zarc_ipc_complete(&session, 103) == ZARC_OK);
    CHECK(a.shutdown() && !a.link_available() && b.link_available());
    CHECK(b.shutdown() && !b.link_available());
    zarc_ipc_close(&session);
    std::cout << "{\"schema\":\"zarc-studio.native-ipc/1\",\"scope\":\"host-processes-with-upstream-ipc-admission\","
              << "\"firstValue\":" << first_value << ",\"recoveredValue\":" << value
              << ",\"queueLimit\":" << session.limit << ",\"fullRefused\":true,\"staleRefused\":true,"
              << "\"submitted\":" << session.submitted << ",\"acknowledged\":" << session.acknowledged
              << ",\"restarts\":" << session.restarts << ",\"rejected\":" << session.rejected
              << ",\"peerEpochChanged\":true,\"consumerEpochPreserved\":true,\"acceptance\":\"NOT RUN\"}\n";
    return std::cout.good() ? 0 : 2;
}
