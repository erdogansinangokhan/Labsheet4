"""
error_detection.py
------------------
Error detection algorithms used by Client 1 (sender) and Client 2 (receiver).

Assigned scenario (detection side):
    1. Parity Bit         (even parity over all bits of DATA)
    2. CRC-16             (CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF)
    3. Internet Checksum  (RFC 1071: 16-bit one's complement sum)

Every algorithm is implemented by hand (bit by bit / word by word) so that the
calculation steps can be printed on both the sender and the receiver side.
Each `*_steps` function returns (control_value, list_of_explanation_lines).
"""

# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #

def to_bits(data: bytes) -> str:
    """Binary representation of the data, 8 bits per byte."""
    return "".join(f"{b:08b}" for b in data)


def short(text: str, limit: int = 64) -> str:
    """Shorten long binary strings for console output."""
    return text if len(text) <= limit else text[:limit] + f"... ({len(text)} bits)"


# --------------------------------------------------------------------------- #
# 1) PARITY BIT (even parity)
# --------------------------------------------------------------------------- #

def parity_bit(data: bytes) -> str:
    """
    Even parity: the parity bit is chosen so that the total number of 1s
    (data bits + parity bit) is even.
        number of 1s is even -> parity bit = 0
        number of 1s is odd  -> parity bit = 1
    """
    ones = sum(bin(b).count("1") for b in data)
    return str(ones % 2)


def parity_steps(data: bytes):
    bits = to_bits(data)
    ones = bits.count("1")
    p = str(ones % 2)
    lines = [
        f"Binary data       : {short(bits)}",
        f"Number of 1s      : {ones} ({'even' if ones % 2 == 0 else 'odd'})",
        f"Even parity bit   : {p}  (total 1s incl. parity = {ones + int(p)}, even)",
    ]
    return p, lines


# --------------------------------------------------------------------------- #
# 2) CRC-16 / CCITT-FALSE
# --------------------------------------------------------------------------- #

CRC16_POLY = 0x1021      # x^16 + x^12 + x^5 + 1
CRC16_INIT = 0xFFFF


def crc16(data: bytes) -> str:
    """
    Bitwise CRC-16/CCITT-FALSE (MSB first, no reflection, no final XOR).
    For each byte: XOR it into the high byte of the register, then shift left
    8 times; whenever the bit shifted out is 1, XOR the generator polynomial.
    This is exactly binary long division by the generator polynomial.
    Check value: crc16(b"123456789") == "29B1".
    """
    crc = CRC16_INIT
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ CRC16_POLY) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return f"{crc:04X}"


def crc16_steps(data: bytes, max_rows: int = 4):
    lines = [
        "Generator polynomial : x^16 + x^12 + x^5 + 1  -> 0x1021 "
        "(1 0001 0000 0010 0001)",
        "Initial register     : 0xFFFF",
    ]
    crc = CRC16_INIT
    for i, byte in enumerate(data):
        crc ^= byte << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ CRC16_POLY) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
        if i < max_rows:
            ch = chr(byte) if 32 <= byte < 127 else "?"
            lines.append(
                f"  byte {i:2d} '{ch}' 0x{byte:02X} ({byte:08b}) -> register 0x{crc:04X}"
            )
    if len(data) > max_rows:
        lines.append(f"  ... {len(data) - max_rows} more bytes processed ...")
    lines.append(f"Final CRC-16 (remainder) : 0x{crc:04X}  ({crc:016b})")
    return f"{crc:04X}", lines


# --------------------------------------------------------------------------- #
# 3) INTERNET CHECKSUM (RFC 1071)
# --------------------------------------------------------------------------- #

def _words16(data: bytes):
    """Split data into 16-bit big-endian words (pad with 0x00 if odd length)."""
    if len(data) % 2:
        data += b"\x00"
    return [(data[i] << 8) | data[i + 1] for i in range(0, len(data), 2)]


def ones_complement_sum(words) -> int:
    total = 0
    for w in words:
        total += w
        total = (total & 0xFFFF) + (total >> 16)   # end-around carry
    return total


def internet_checksum(data: bytes) -> str:
    s = ones_complement_sum(_words16(data))
    return f"{(~s) & 0xFFFF:04X}"


def checksum_steps(data: bytes, max_rows: int = 4):
    words = _words16(data)
    lines = [f"Data split into {len(words)} 16-bit words"
             + (" (padded with 0x00)" if len(data) % 2 else "")]
    total = 0
    for i, w in enumerate(words):
        total += w
        carry = total >> 16
        total = (total & 0xFFFF) + carry
        if i < max_rows:
            lines.append(
                f"  word {i:2d} 0x{w:04X} -> running sum 0x{total:04X}"
                + ("  (carry wrapped around)" if carry else "")
            )
    if len(words) > max_rows:
        lines.append(f"  ... {len(words) - max_rows} more words added ...")
    cs = (~total) & 0xFFFF
    lines.append(f"One's complement sum : 0x{total:04X} ({total:016b})")
    lines.append(f"Checksum = ~sum      : 0x{cs:04X} ({cs:016b})")
    return f"{cs:04X}", lines


def checksum_verify(data: bytes, received_cs: str) -> int:
    """
    Receiver-side verification: sum(data words) + checksum must be 0xFFFF
    (all ones) if no error occurred.  Returns that sum.
    """
    words = _words16(data) + [int(received_cs, 16)]
    return ones_complement_sum(words)


# --------------------------------------------------------------------------- #
# Registry used by the clients
# --------------------------------------------------------------------------- #

METHODS = {
    # name in packet : (display name, fast function, step-by-step function)
    "PARITY":   ("Parity Bit (even)",        parity_bit,        parity_steps),
    "CRC16":    ("CRC-16 (CCITT-FALSE)",     crc16,             crc16_steps),
    "CHECKSUM": ("Internet Checksum",        internet_checksum, checksum_steps),
}


def compute_all(data: bytes) -> dict:
    return {name: fn(data) for name, (_, fn, _) in METHODS.items()}


def build_control_field(controls: dict) -> str:
    """{'PARITY':'1','CRC16':'87AF'} -> 'PARITY:1;CRC16:87AF;...'"""
    return ";".join(f"{k}:{v}" for k, v in controls.items())


def parse_control_field(field: str) -> dict:
    out = {}
    for part in field.split(";"):
        if ":" in part:
            k, v = part.split(":", 1)
            out[k.strip()] = v.strip()
    return out
