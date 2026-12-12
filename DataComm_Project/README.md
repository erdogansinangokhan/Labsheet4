# Data Communications Project – IoT Error Detection with Wireshark

**Scenario:**
Error injection: Character Substitution, Multiple Bit Flips, Burst Error (+ No Error)
Error detection: Parity Bit (even), CRC-16 (CCITT-FALSE, poly 0x1021), Internet Checksum (RFC 1071)

## Folder structure

| Path | Content |
|---|---|
| `src/client1_sensor.py` | Client 1 – IoT sensor node (sender) |
| `src/server_gateway.py` | Server – IoT gateway / data corruptor |
| `src/client2_monitor.py` | Client 2 – monitoring center (receiver) |
| `src/error_detection.py` | Parity, CRC-16, Internet Checksum (with step-by-step output) |
| `src/error_injection.py` | No Error, Character Substitution, Multiple Bit Flips, Burst Error |
| `src/protocol.py` | Ports, length-prefix framing, packet build/parse |
| `src/test_algorithms.py` | Reference tests + 10 000-trial detection experiment |
| `capture/iot_capture.pcapng` | Wireshark capture of the test run |
| `run_output/` | Console outputs and logs of the test run |
| `report/Project_Report.docx` / `.pdf` | Project report |
| `report/figures/` | Figures used in the report |
| `BASLAT_DEMO.bat` | Windows: opens the 3 programs in the right order |

## Requirements

Python 3.8+ (standard library only, no `pip install` needed) and Wireshark.

## Running

Start in this order, each in its own terminal (or double-click `BASLAT_DEMO.bat` on Windows):

```
cd src
python server_gateway.py        # 1) Server: ports 5005 (sensor) and 5006 (monitor)
python client2_monitor.py       # 2) Client 2
python client1_sensor.py        # 3) Client 1: menu -> 1 random data, 2 manual, 3 resend last
```

The Server asks for every packet which error to inject (0 No Error, 1 Character Substitution,
2 Multiple Bit Flips, 3 Burst Error). Useful options:

```
python server_gateway.py --mode cycle --flips 2 --burst-len 12 --seed 6   # reproduce the report run
python server_gateway.py --flips 3          # Multiple Bit Flips always flips 3 bits
python client1_sensor.py --host 192.168.1.10  # programs on different computers
python test_algorithms.py 10000             # offline tests + experiment
```

## Wireshark

* Same computer: capture on **Adapter for loopback traffic capture** (Npcap loopback on Windows, `lo` on Linux).
* Filter: `tcp.port == 5005 || tcp.port == 5006`; data only: `tcp.len > 0`; handshakes: `tcp.flags.syn == 1`.
* Port 5000 is intentionally **not** used: Wireshark decodes it as the "IPA" protocol and shows "Malformed Packet".
* Each message = 4-byte length prefix + `SENSOR_ID|DATA|PARITY:x;CRC16:xxxx;CHECKSUM:xxxx`.
