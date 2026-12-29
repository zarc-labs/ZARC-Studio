// SPDX-License-Identifier: Apache-2.0
// Example non-ZARC Zephyr body ECU. UART commands are supplied by the Linux gateway.
#include <zephyr/kernel.h>
#include <zephyr/device.h>
#include <zephyr/devicetree.h>
#include <zephyr/drivers/uart.h>
#include <zephyr/sys/printk.h>
#include <stdio.h>
#include <string.h>

static const struct device *const console = DEVICE_DT_GET(DT_CHOSEN(zephyr_console));
static int speed, door, fault;
static char command[32];
static size_t used;

static void apply_command(void)
{
    char action[12];
    int value;
    if (sscanf(command, "%11s %d", action, &value) != 2) {
        return;
    }
    if (strcmp(action, "SPEED") == 0 && value >= 0 && value <= 45) {
        speed = value;
    } else if (strcmp(action, "DOOR") == 0 && value >= 0 && value <= 1) {
        door = value;
    } else if (strcmp(action, "FAULT") == 0 && value >= 0 && value <= 1) {
        fault = value;
    } else {
        return;
    }
    printk("body command %s %d accepted\n", action, value);
}

int main(void)
{
    unsigned char ch;
    if (!device_is_ready(console)) {
        return 1;
    }
    printk("body boot Zephyr vendor example\n");
    while (true) {
        while (uart_poll_in(console, &ch) == 0) {
            if (ch == '\n' || ch == '\r') {
                if (used > 0) {
                    command[used] = '\0';
                    apply_command();
                    used = 0;
                }
            } else if (used < sizeof(command) - 1) {
                command[used++] = ch;
            } else {
                used = 0;
            }
        }
        /* The lamp output is a model, with selective body wake on door activity. */
        int lamp = !fault && (door || speed > 0);
        printk("{\"event\":\"body-state\",\"speed\":%d,\"door\":%d,\"fault\":%d,\"lamp\":%d,\"powerState\":\"%s\"}\n",
               speed, door, fault, lamp, door || speed > 0 ? "ACTIVE" : "SLEEP");
        k_msleep(250);
    }
}
