/* SPDX-License-Identifier: Apache-2.0 */
/* Fixed two-ECU virtual CAN FD -> SOME/IP/UDP translation fixture. */
#include <zephyr/kernel.h>
#include <zephyr/device.h>
#include <zephyr/drivers/can.h>
#include <zephyr/net/socket.h>
#include <zephyr/sys/printk.h>
#include "target_config.h"
#include "zarc/core.h"
#include <string.h>

CAN_MSGQ_DEFINE(rx, 16);
static const uint32_t base_ip = 0xc000020au;
static const uint8_t header[16] = {0x12,0x34,0,1,0,0,0,28,0,1,0,1,1,1,0,0};
static struct zarc_link gateway_link;
static bool complete;
static void done(void) {
    if (!complete) { complete = true; printk("\nZARC-GW COMPLETE %u\n", (unsigned)SELF); }
}
static int udp_open(void) {
    int fd = zsock_socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    struct sockaddr_in a = {0};
    a.sin_family = AF_INET; a.sin_port = htons(4243);
    a.sin_addr.s_addr = htonl(base_ip + SELF);
    if (fd < 0 || zsock_bind(fd, (struct sockaddr *)&a, sizeof a) < 0) return -1;
    return fd;
}
static bool send_packet(int fd, const uint8_t *wire) {
    uint8_t packet[16 + ZARC_WIRE_SIZE];
    struct sockaddr_in peer = {0};
    memcpy(packet, header, 16); memcpy(packet + 16, wire, ZARC_WIRE_SIZE);
    peer.sin_family = AF_INET; peer.sin_port = htons(4243);
    peer.sin_addr.s_addr = htonl(base_ip + 1u - SELF);
    return zsock_sendto(fd, packet, sizeof packet, 0, (struct sockaddr *)&peer, sizeof peer) == sizeof packet;
}
static bool admit(const uint8_t *wire, struct zarc_request *r) {
    bool repeat = false;
    return zarc_decode(wire, ZARC_WIRE_SIZE, r) == ZARC_OK &&
        r->session == 1 && r->id == 2 && r->principal == 1 &&
        r->value <= 100 && zarc_admit(&gateway_link, r, 1, true, 0, &repeat) == ZARC_OK;
}
int main(void) {
    const struct device *bus = DEVICE_DT_GET(DT_CHOSEN(zephyr_canbus));
    struct can_filter filter = {.id=0x320, .mask=0x7ff};
    int fd;
    if (!device_is_ready(bus) || can_set_mode(bus, CAN_MODE_FD) ||
        can_add_rx_filter_msgq(bus, &rx, &filter) < 0 || can_start(bus) ||
        (fd = udp_open()) < 0) {
        printk("\nZARC-GW FAILED %u\n", (unsigned)SELF); return 1;
    }
    zarc_link_open(&gateway_link, 1);
    printk("\nZARC-GW READY %u\n", (unsigned)SELF);
    struct zarc_request request = {.major=1,.method=1,.value=GW_VALUE,
        .session=1,.id=2,.valid_until_ms=1000,.principal=1};
    uint8_t wire[ZARC_WIRE_SIZE];
    if (zarc_encode(&request, wire, sizeof wire) != ZARC_OK) return 2;
    bool sent = false;
    int64_t next = 0;
    for (;;) {
        if (SELF == 0 && k_uptime_get() >= next) {
            struct can_frame frame = {.id=0x320,.flags=CAN_FRAME_FDF,
                .dlc=can_bytes_to_dlc(ZARC_WIRE_SIZE)};
            memcpy(frame.data, wire, sizeof wire);
            if (!can_send(bus, &frame, K_MSEC(100), NULL, NULL) && !sent) {
                sent = true; printk("\nZARC-GW CAN_SEND %u\n", (unsigned)GW_VALUE);
            }
            next = k_uptime_get() + 1000;
        }
        struct can_frame frame;
        while (k_msgq_get(&rx, &frame, K_NO_WAIT) == 0) {
            struct zarc_request decoded;
            if (SELF == 1 && !complete && frame.id == 0x320 &&
                can_dlc_to_bytes(frame.dlc) == ZARC_WIRE_SIZE && admit(frame.data, &decoded)) {
                printk("\nZARC-GW CAN_RECEIVE %u\n", (unsigned)decoded.value);
                if (send_packet(fd, frame.data)) {
                    printk("\nZARC-GW SOMEIP_SEND %u\n", (unsigned)decoded.value); done();
                }
            }
        }
        struct zsock_pollfd pollfd = {.fd=fd,.events=ZSOCK_POLLIN};
        if (zsock_poll(&pollfd, 1, 20) > 0 && (pollfd.revents & ZSOCK_POLLIN)) {
            uint8_t packet[17 + ZARC_WIRE_SIZE];
            struct sockaddr_in peer = {0}; socklen_t len = sizeof peer;
            int n = zsock_recvfrom(fd, packet, sizeof packet, 0, (struct sockaddr *)&peer, &len);
            struct zarc_request decoded;
            if (SELF == 0 && !complete && n == 16 + ZARC_WIRE_SIZE &&
                ntohl(peer.sin_addr.s_addr) == base_ip + 1 && ntohs(peer.sin_port) == 4243 &&
                !memcmp(packet, header, 16) && !memcmp(packet + 16, wire, ZARC_WIRE_SIZE) &&
                admit(packet + 16, &decoded)) {
                printk("\nZARC-GW SOMEIP_RECEIVE %u\n", (unsigned)decoded.value); done();
            }
        }
        k_sleep(K_MSEC(1));
    }
}
