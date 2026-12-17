/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Actual upstream QEMU guest provider: fixed two-guest logical grant scenario. */
#include "provider.hpp"
#include <iostream>
using namespace zarc;
#define CHECK(x) do { if (!(x)) { std::cerr << "native pair oracle failed at " << __LINE__ << '\n'; return 1; } } while (0)
int main(int argc,char** argv) {
    if (argc != 3) return 2;
    const auto command=QemuGuest::cortex_m3(argv[1],argv[2]);
    QemuGuest a(command,std::chrono::seconds(10)),b(command,std::chrono::seconds(10));
    CHECK(a.configure(1,1) && b.configure(2,2));
    CHECK(a.initialize() && b.initialize());
    const auto a_epoch=a.link_epoch(),b_epoch=b.link_epoch();
    CHECK(a.step(10) && b.step(10));
    const Message retained{10,1,1,2,42,1};
    std::uint32_t value=0;
    CHECK(b.receive(retained) && b.observe_transformed(retained,value) && value==10752u);
    std::cout << std::boolalpha << "{\"schema\":\"zarc-studio.native-qemu-pair/1\",\"frames\":[";
    const auto frame=[&](unsigned sequence) {
        if(sequence) std::cout << ',';
        std::cout << "{\"sequence\":" << sequence << ",\"a_epoch\":" << a.link_epoch()
                  << ",\"b_epoch\":" << b.link_epoch() << ",\"a_available\":" << a.link_available()
                  << ",\"b_available\":" << b.link_available() << ",\"b_observed_value\":" << value << '}';
    };
    frame(0);
    CHECK(a.reset() && a.link_epoch()!=a_epoch && b.link_epoch()==b_epoch);
    CHECK(b.observe_transformed(retained,value) && value==10752u);
    frame(1);
    CHECK(a.step(1) && b.step(20));
    CHECK(a.shutdown() && !a.link_available() && b.link_available());
    CHECK(b.step(30));
    frame(2);
    CHECK(b.shutdown() && !b.link_available());
    std::cout << "],\"acceptance\":\"NOT RUN\"}\n";
    return std::cout.good()?0:2;
}
