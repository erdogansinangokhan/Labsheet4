"""
Client 2 - IoT Monitoring Center
================================
* Connects to the Server (port 5006 by default) and receives packets.
* Extracts the sensor data and the control information sent by Client 1.
* Recalculates Parity Bit, CRC-16 and Internet Checksum on the RECEIVED data
  and compares each one with the transmitted control information.
* Prints DATA OK / DATA CORRUPTED for every method side by side and appends
  the result to results_log.csv.

Run (after the Server, before Client 1):
    python client2_monitor.py
    python client2_monitor.py --host 192.168.1.10
"""

import argparse
import csv
import datetime
import os
import socket

from error_detection import METHODS, checksum_verify, parse_control_field
from protocol import DEFAULT_HOST, MONITOR_PORT, parse_packet, printable, recv_msg

LINE = "=" * 72


def main():
    ap = argparse.ArgumentParser(description="Client 2 - IoT Monitoring Center")
    ap.add_argument("--host", default=DEFAULT_HOST, help="Server IP address")
    ap.add_argument("--port", type=int, default=MONITOR_PORT)
    ap.add_argument("--csv", default="results_log.csv")
    args = ap.parse_args()

    new_file = not os.path.exists(args.csv)
    csvf = open(args.csv, "a", newline="", encoding="utf-8")
    writer = csv.writer(csvf)
    if new_file:
        writer.writerow(["time", "packet", "sensor_id", "received_data"]
                        + [f"{m}_sent" for m in METHODS]
                        + [f"{m}_calc" for m in METHODS]
                        + [f"{m}_status" for m in METHODS])

    print(f"[CLIENT 2] Connecting to Server {args.host}:{args.port} ...")
    sock = socket.create_connection((args.host, args.port))
    local = sock.getsockname()
    print(f"[CLIENT 2] Connected. Local address {local[0]}:{local[1]}. Waiting for data ...")

    n = 0
    try:
        while True:
            packet = recv_msg(sock)
            n += 1
            sensor_id, data, control_field = parse_packet(packet)
            sent = parse_control_field(control_field)

            print(f"\n{LINE}\n[CLIENT 2] Packet #{n}\n{LINE}")
            print(f"Sensor ID     : {sensor_id}")
            print(f"Received Data : {printable(data)}")
            print(f"Control info  : {control_field}")

            calc, status = {}, {}
            for name, (title, _fast, steps) in METHODS.items():
                value, lines = steps(data)
                calc[name] = value
                ok = sent.get(name, "").upper() == value.upper()
                status[name] = "DATA OK" if ok else "DATA CORRUPTED"
                print(f"\n--- {title} (receiver side) ---")
                for ln in lines:
                    print("   " + ln)
                print(f"   Received control : {sent.get(name)}   Recalculated : {value}"
                      f"   -> {'MATCH' if ok else 'MISMATCH'}")
                if name == "CHECKSUM" and name in sent:
                    s = checksum_verify(data, sent[name])
                    print(f"   Verification sum(data)+checksum = 0x{s:04X} "
                          f"({'0xFFFF -> valid' if s == 0xFFFF else 'not 0xFFFF -> error'})")

            w = max(len(METHODS[m][0]) for m in METHODS) + 2
            print(f"\n+{'-' * (w + 2)}+{'-' * 10}+{'-' * 14}+{'-' * 18}+")
            print(f"| {'Error Detection Method':<{w}} | {'Sent':<8} | {'Recalculated':<12} | {'Status':<16} |")
            print(f"+{'-' * (w + 2)}+{'-' * 10}+{'-' * 14}+{'-' * 18}+")
            for name in METHODS:
                print(f"| {METHODS[name][0]:<{w}} | {sent.get(name, '-'):<8} | "
                      f"{calc[name]:<12} | {status[name]:<16} |")
            print(f"+{'-' * (w + 2)}+{'-' * 10}+{'-' * 14}+{'-' * 18}+")
            overall = all(v == "DATA OK" for v in status.values())
            print("RESULT: " + ("ALL METHODS -> DATA OK" if overall
                                else "ERROR DETECTED by at least one method"))

            writer.writerow([datetime.datetime.now().isoformat(timespec="seconds"), n,
                             sensor_id, printable(data)]
                            + [sent.get(m, "") for m in METHODS]
                            + [calc[m] for m in METHODS]
                            + [status[m] for m in METHODS])
            csvf.flush()
    except ConnectionError:
        print("\n[CLIENT 2] Server closed the connection.")
    except KeyboardInterrupt:
        pass
    finally:
        sock.close()
        csvf.close()


if __name__ == "__main__":
    main()
