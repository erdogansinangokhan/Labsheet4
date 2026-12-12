"""
protocol.py
-----------
Shared packet format and TCP framing.

Packet (application message):
    SENSOR_ID|DATA|M1:CONTROL1;M2:CONTROL2;M3:CONTROL3
Example:
    SENSOR01|TEMP=28.5;HUM=65;AIR=42;PRES=1013.2|PARITY:1;CRC16:87AF;CHECKSUM:3A5F

Framing:
    TCP is a byte stream, it does not preserve message boundaries.
    Every message is therefore sent with a 4-byte big-endian LENGTH PREFIX:
        [ length (4 bytes) ][ packet bytes (length bytes) ]
    A length prefix (instead of a '\\n' terminator) is used because the
    bit-level corruptions on the Server may create any byte value, including
    0x0A ('\\n'), inside the DATA field. With a length prefix the receiver
    still separates the messages correctly.

Parsing:
    SENSOR_ID never contains '|' and the control field never contains '|',
    so the packet is split at the FIRST and the LAST '|'. Whatever lies in
    between is DATA, even if a corruption produced a '|' inside it.
"""

import select
import socket
import struct

DEFAULT_HOST = "127.0.0.1"
SENSOR_PORT = 5005      # Client 1  -> Server   (5000 is avoided: Wireshark decodes it as "IPA")
MONITOR_PORT = 5006     # Server    -> Client 2
ENCODING = "latin-1"    # 1 byte <-> 1 char, every byte value is representable


def wait_readable(sock: socket.socket) -> None:
    """
    Block until the socket is readable, waking up every 0.5 s.
    (On Windows a plain blocking accept()/recv() cannot be stopped with
    Ctrl+C; polling with select() keeps the programs interruptible.)
    """
    while True:
        readable, _, _ = select.select([sock], [], [], 0.5)
        if readable:
            return


def send_msg(sock: socket.socket, payload: bytes) -> None:
    sock.sendall(struct.pack("!I", len(payload)) + payload)


def _recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("connection closed by peer")
        buf += chunk
    return buf


def recv_msg(sock: socket.socket) -> bytes:
    wait_readable(sock)
    (length,) = struct.unpack("!I", _recv_exact(sock, 4))
    return _recv_exact(sock, length)


def build_packet(sensor_id: str, data: bytes, control_field: str) -> bytes:
    return sensor_id.encode(ENCODING) + b"|" + data + b"|" + control_field.encode(ENCODING)


def parse_packet(packet: bytes):
    first = packet.index(b"|")
    last = packet.rindex(b"|")
    sensor_id = packet[:first].decode(ENCODING)
    data = packet[first + 1:last]
    control_field = packet[last + 1:].decode(ENCODING)
    return sensor_id, data, control_field


def printable(data: bytes) -> str:
    """Readable form of DATA: non-printable bytes are shown as \\xNN."""
    return "".join(chr(b) if 32 <= b < 127 else f"\\x{b:02x}" for b in data)


def bit_diff_marker(original: bytes, corrupted: bytes) -> str:
    """Line of '^' under the characters that differ."""
    return "".join("^" if a != b else " " for a, b in zip(original, corrupted))
