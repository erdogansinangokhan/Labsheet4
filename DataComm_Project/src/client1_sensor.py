"""
Client 1 - IoT Sensor Node
==========================
* Generates sensor data (temperature, humidity, air quality, pressure)
  randomly or from user input.
* Computes the control information of the 3 assigned error detection
  methods: Parity Bit, CRC-16, Internet Checksum.
* Sends   SENSOR_ID|DATA|PARITY:x;CRC16:xxxx;CHECKSUM:xxxx   to the Server
  over TCP (port 5005 by default).

Run (start the Server and Client 2 first):
    python client1_sensor.py
    python client1_sensor.py --host 192.168.1.10          # server on another PC
    python client1_sensor.py --auto 4 --data "TEMP=28.5;HUM=65;AIR=42;PRES=1013.2"
"""

import argparse
import random
import socket
import time

from error_detection import METHODS, build_control_field
from protocol import DEFAULT_HOST, SENSOR_PORT, build_packet, send_msg, ENCODING

LINE = "=" * 72


def generate_sensor_data() -> str:
    temp = round(random.uniform(15.0, 40.0), 1)
    hum = random.randint(20, 90)
    air = random.randint(0, 150)          # air quality index
    pres = round(random.uniform(990.0, 1030.0), 1)
    return f"TEMP={temp};HUM={hum};AIR={air};PRES={pres}"


def prepare_and_send(sock, sensor_id: str, text: str, seq: int) -> None:
    data = text.encode(ENCODING)
    print(f"\n{LINE}\n[CLIENT 1] Packet #{seq}\n{LINE}")
    print(f"Sensor ID   : {sensor_id}")
    print(f"Sensor data : {text}  ({len(data)} bytes)")

    controls = {}
    for name, (title, _fast, steps) in METHODS.items():
        value, lines = steps(data)
        controls[name] = value
        print(f"\n--- {title} (sender side) ---")
        for ln in lines:
            print("   " + ln)

    control_field = build_control_field(controls)
    packet = build_packet(sensor_id, data, control_field)
    send_msg(sock, packet)
    print(f"\nSent packet : {packet.decode(ENCODING)}")
    print(f"Packet size : {len(packet)} bytes (+4 byte length prefix)")


def main():
    ap = argparse.ArgumentParser(description="Client 1 - IoT Sensor Node")
    ap.add_argument("--host", default=DEFAULT_HOST, help="Server IP address")
    ap.add_argument("--port", type=int, default=SENSOR_PORT)
    ap.add_argument("--id", default="SENSOR01", help="Sensor ID")
    ap.add_argument("--auto", type=int, default=0,
                    help="non-interactive: send the same data N times and exit")
    ap.add_argument("--data", default="", help="fixed sensor data for --auto mode")
    ap.add_argument("--interval", type=float, default=1.0,
                    help="seconds between packets in --auto mode")
    args = ap.parse_args()

    print(f"[CLIENT 1] Connecting to Server {args.host}:{args.port} ...")
    sock = socket.create_connection((args.host, args.port))
    local = sock.getsockname()
    print(f"[CLIENT 1] Connected. Local address {local[0]}:{local[1]} "
          f"-> Server {args.host}:{args.port}")

    seq = 0
    last = ""
    try:
        if args.auto:
            text = args.data or generate_sensor_data()
            for _ in range(args.auto):
                seq += 1
                prepare_and_send(sock, args.id, text, seq)
                time.sleep(args.interval)
            return

        while True:
            print("\n[CLIENT 1] Menu")
            print("  1) Generate random sensor data and send")
            print("  2) Enter sensor data manually and send")
            print("  3) Resend the LAST data (test another corruption on the same data)")
            print("  4) Quit")
            choice = input("Select: ").strip()
            if choice == "1":
                last = generate_sensor_data()
            elif choice == "2":
                last = input("Data (e.g. TEMP=28.5;HUM=65;AIR=42): ").strip()
                if not last or "|" in last:
                    print("Invalid data ('|' is a reserved delimiter).")
                    continue
            elif choice == "3":
                if not last:
                    print("No data sent yet.")
                    continue
            elif choice == "4":
                break
            else:
                continue
            seq += 1
            prepare_and_send(sock, args.id, last, seq)
    finally:
        sock.close()
        print("[CLIENT 1] Connection closed.")


if __name__ == "__main__":
    main()
