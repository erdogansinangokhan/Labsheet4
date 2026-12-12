"""
Server - IoT Gateway (Gateway and Data Corruptor)
=================================================
* Listens on port 5005 for Client 1 (sensor) and on port 5006 for
  Client 2 (monitoring center).
* Receives packets from Client 1, parses them and applies ONE of the
  assigned error injection methods to the DATA field only:
      0) No Error   1) Character Substitution   2) Multiple Bit Flips   3) Burst Error
* The control information computed by Client 1 is NOT modified.
* Logs every operation to the screen and to server_log.txt and forwards the
  (possibly corrupted) packet to Client 2.

Run (start this first, then Client 2, then Client 1):
    python server_gateway.py                    # asks which error to apply per packet
    python server_gateway.py --mode cycle       # none -> sub -> multi -> burst -> ...
    (stop with Ctrl+C)
    python server_gateway.py --mode multi --flips 2
    python server_gateway.py --mode burst --burst-len 12
"""

import argparse
import datetime
import random
import socket

from error_injection import INJECTIONS
from protocol import (MONITOR_PORT, SENSOR_PORT, bit_diff_marker,
                      build_packet, parse_packet, printable, recv_msg, send_msg,
                      wait_readable)

LINE = "=" * 72
MENU_KEYS = {"0": "none", "1": "sub", "2": "multi", "3": "burst"}
CYCLE = ["none", "sub", "multi", "burst"]


def log(text: str, logfile) -> None:
    print(text)
    logfile.write(text + "\n")
    logfile.flush()


def listen(port: int, bind: str) -> socket.socket:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        s.bind((bind, port))
    except OSError as e:
        raise SystemExit(f"[SERVER] Cannot listen on port {port}: {e}\n"
                         f"         Is another server_gateway.py already running? Close it and retry.")
    s.listen(1)
    return s


def choose_mode(args, counter: int) -> str:
    if args.mode == "cycle":
        return CYCLE[(counter - 1) % len(CYCLE)]
    if args.mode != "ask":
        return args.mode
    print("\n[SERVER] Select the error to inject into this packet:")
    print("  0) No Error (error-free forwarding)")
    print("  1) Character Substitution")
    print("  2) Multiple Bit Flips")
    print("  3) Burst Error")
    while True:
        c = input("Select [0-3]: ").strip()
        if c in MENU_KEYS:
            return MENU_KEYS[c]


def main():
    ap = argparse.ArgumentParser(description="Server - IoT Gateway / Data Corruptor")
    ap.add_argument("--bind", default="0.0.0.0", help="interface to listen on")
    ap.add_argument("--sensor-port", type=int, default=SENSOR_PORT)
    ap.add_argument("--monitor-port", type=int, default=MONITOR_PORT)
    ap.add_argument("--mode", default="ask",
                    choices=["ask", "cycle"] + list(INJECTIONS.keys()))
    ap.add_argument("--flips", type=int, default=0,
                    help="bits to flip for Multiple Bit Flips (0 = random 2..5)")
    ap.add_argument("--burst-len", type=int, default=0,
                    help="burst length in bits (0 = random 5..16)")
    ap.add_argument("--seed", type=int, default=None, help="random seed (reproducible tests)")
    ap.add_argument("--log", default="server_log.txt")
    args = ap.parse_args()

    rng = random.Random(args.seed)
    logfile = open(args.log, "a", encoding="utf-8")

    mon_srv = listen(args.monitor_port, args.bind)
    sen_srv = listen(args.sensor_port, args.bind)
    log(f"\n[SERVER] Started {datetime.datetime.now():%Y-%m-%d %H:%M:%S}", logfile)
    mon = None
    counter = 0
    try:
        log(f"[SERVER] Waiting for Client 2 (monitor) on port {args.monitor_port} ...", logfile)
        wait_readable(mon_srv)
        mon, mon_addr = mon_srv.accept()
        log(f"[SERVER] Client 2 connected from {mon_addr[0]}:{mon_addr[1]}", logfile)

        while True:
            log(f"[SERVER] Waiting for Client 1 (sensor) on port {args.sensor_port} ...", logfile)
            wait_readable(sen_srv)
            sen, sen_addr = sen_srv.accept()
            log(f"[SERVER] Client 1 connected from {sen_addr[0]}:{sen_addr[1]}", logfile)
            try:
                while True:
                    packet = recv_msg(sen)
                    counter += 1
                    sensor_id, data, control_field = parse_packet(packet)
                    log(f"\n{LINE}\n[SERVER] Packet #{counter} received from "
                        f"{sen_addr[0]}:{sen_addr[1]}\n{LINE}", logfile)
                    log(f"Sensor ID            : {sensor_id}", logfile)
                    log(f"Original DATA        : {printable(data)}", logfile)
                    log(f"Control info (C1)    : {control_field}  (NOT modified)", logfile)

                    mode = choose_mode(args, counter)
                    title, fn = INJECTIONS[mode]
                    corrupted, desc, _bits = fn(data, rng, flips=args.flips,
                                                burst_len=args.burst_len)

                    log(f"Error type           : {title}", logfile)
                    log(f"Operation            : {desc}", logfile)
                    log(f"Corrupted DATA       : {printable(corrupted)}", logfile)
                    if corrupted != data:
                        log(f"                       {bit_diff_marker(data, corrupted)}", logfile)

                    out = build_packet(sensor_id, corrupted, control_field)
                    send_msg(mon, out)
                    log(f"Forwarded to Client 2: {sensor_id}|{printable(corrupted)}|{control_field}",
                        logfile)
            except ConnectionError:
                log("[SERVER] Client 1 disconnected.", logfile)
                sen.close()
    except KeyboardInterrupt:
        log("\n[SERVER] Shutting down.", logfile)
    finally:
        if mon:
            mon.close()
        mon_srv.close()
        sen_srv.close()
        logfile.close()


if __name__ == "__main__":
    main()
