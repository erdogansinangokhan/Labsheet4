"""
error_injection.py
------------------
Controlled data corruption methods applied by the Server (IoT Gateway)
to the DATA field only.

Assigned scenario (injection side):
    0. No Error              (error-free forwarding, used to verify the system)
    1. Character Substitution
    2. Multiple Bit Flips
    3. Burst Error

Every function receives the original DATA (bytes) and returns
    (corrupted_bytes, description_string, list_of_changed_bit_positions)
"""

import random

# Characters used for substitution. The packet delimiters '|' ';' '=' and the
# newline are excluded so that the packet structure itself is never destroyed.
SUBSTITUTION_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,-+_#@*"


def _flip_bits(data: bytes, positions):
    """Flip the given bit positions (0 = MSB of byte 0)."""
    buf = bytearray(data)
    for pos in positions:
        byte_i, bit_i = divmod(pos, 8)
        buf[byte_i] ^= 0x80 >> bit_i
    return bytes(buf)


def _changed_bits(a: bytes, b: bytes):
    """Bit positions that differ between two equally long byte strings."""
    out = []
    for i, (x, y) in enumerate(zip(a, b)):
        diff = x ^ y
        for bit in range(8):
            if diff & (0x80 >> bit):
                out.append(i * 8 + bit)
    return out


# --------------------------------------------------------------------------- #
# 0) No error
# --------------------------------------------------------------------------- #

def no_error(data: bytes, rng: random.Random, **_):
    return data, "No Error - data forwarded unchanged", []


# --------------------------------------------------------------------------- #
# 1) Character substitution
# --------------------------------------------------------------------------- #

def character_substitution(data: bytes, rng: random.Random, **_):
    """Replace one random character with a different random character."""
    idx = rng.randrange(len(data))
    old = chr(data[idx])
    new = rng.choice([c for c in SUBSTITUTION_ALPHABET if c != old])
    corrupted = data[:idx] + new.encode() + data[idx + 1:]
    changed = _changed_bits(data, corrupted)
    desc = (f"Character Substitution at index {idx}: '{old}' -> '{new}' "
            f"(0x{ord(old):02X} {ord(old):08b} -> 0x{ord(new):02X} {ord(new):08b}, "
            f"{len(changed)} bit(s) differ)")
    return corrupted, desc, changed


# --------------------------------------------------------------------------- #
# 2) Multiple bit flips
# --------------------------------------------------------------------------- #

def multiple_bit_flips(data: bytes, rng: random.Random, flips: int = 0, **_):
    """
    Flip `flips` bits at different random positions of the data.
    If flips == 0 a random count between 2 and 5 is chosen.
    """
    total_bits = len(data) * 8
    k = flips if flips > 0 else rng.randint(2, 5)
    k = min(k, total_bits)
    positions = sorted(rng.sample(range(total_bits), k))
    corrupted = _flip_bits(data, positions)
    desc = (f"Multiple Bit Flips: {k} bits flipped at positions {positions} "
            f"(bytes {sorted({p // 8 for p in positions})})")
    return corrupted, desc, positions


# --------------------------------------------------------------------------- #
# 3) Burst error
# --------------------------------------------------------------------------- #

def burst_error(data: bytes, rng: random.Random, burst_len: int = 0, **_):
    """
    Corrupt a contiguous block of `burst_len` bits.
    By definition of a burst of length L, the first and the last bit of the
    block are always wrong; the bits in between are corrupted randomly.
    If burst_len == 0 a random length between 5 and 16 bits is chosen.
    """
    total_bits = len(data) * 8
    L = burst_len if burst_len > 0 else rng.randint(5, 16)
    L = max(2, min(L, total_bits))
    start = rng.randrange(0, total_bits - L + 1)
    end = start + L - 1
    positions = [start, end] + [p for p in range(start + 1, end) if rng.random() < 0.5]
    positions = sorted(positions)
    corrupted = _flip_bits(data, positions)
    desc = (f"Burst Error: burst length {L} bits, bits {start}..{end} "
            f"(bytes {start // 8}..{end // 8}), {len(positions)} bit(s) inside the burst flipped")
    return corrupted, desc, positions


# --------------------------------------------------------------------------- #
# Registry used by the server
# --------------------------------------------------------------------------- #

INJECTIONS = {
    "none":  ("No Error",               no_error),
    "sub":   ("Character Substitution", character_substitution),
    "multi": ("Multiple Bit Flips",     multiple_bit_flips),
    "burst": ("Burst Error",            burst_error),
}
