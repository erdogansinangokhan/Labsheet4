"""
test_algorithms.py
------------------
Self-tests for the error detection / injection code (no network needed).

    python test_algorithms.py

1. Checks the algorithms against known reference values.
2. Shows that with No Error every method says DATA OK.
3. Runs a Monte-Carlo experiment (default 10 000 trials per corruption type)
   on the same sensor data and prints the detection rate of every method.
"""

import binascii
import random
import sys

from error_detection import (crc16, internet_checksum, parity_bit, checksum_verify,
                             compute_all, METHODS)
from error_injection import INJECTIONS

DATA = b"TEMP=28.5;HUM=65;AIR=42;PRES=1013.2"


def reference_checks():
    print("1) Reference value checks")
    # CRC-16/CCITT-FALSE standard check value
    assert crc16(b"123456789") == "29B1", crc16(b"123456789")
    # Compare with Python's built-in implementation of the same CRC
    for _ in range(1000):
        d = bytes(random.randrange(256) for _ in range(random.randint(1, 60)))
        assert int(crc16(d), 16) == binascii.crc_hqx(d, 0xFFFF)
    print("   CRC-16 check value 0x29B1 and 1000 random comparisons with binascii.crc_hqx : OK")
    # RFC 1071 example words 0001 f203 f4f5 f6f7 -> sum ddf2, checksum 220d
    assert internet_checksum(bytes.fromhex("0001f203f4f5f6f7")) == "220D"
    print("   Internet checksum RFC 1071 example (0x220D)                                 : OK")
    for _ in range(1000):
        d = bytes(random.randrange(256) for _ in range(random.randint(1, 60)))
        assert checksum_verify(d, internet_checksum(d)) == 0xFFFF
    print("   sum(data)+checksum == 0xFFFF for 1000 random messages                       : OK")
    assert parity_bit(b"\x07") == "1" and parity_bit(b"\x03") == "0"
    print("   Parity bit of 0b111 = 1, of 0b11 = 0                                        : OK")


def experiment(trials: int):
    print(f"\n2) Detection experiment on DATA = {DATA.decode()}  ({trials} trials each)")
    sent = compute_all(DATA)
    print(f"   Control info sent by Client 1: {sent}")
    rng = random.Random(2026)
    header = f"   {'Injection':<34}" + "".join(f"{METHODS[m][0]:>24}" for m in METHODS)
    print(header)
    print("   " + "-" * (len(header) - 3))
    configs = [
        ("No Error", "none", {}),
        ("Character Substitution", "sub", {}),
        ("Multiple Bit Flips (random 2-5)", "multi", {}),
        ("Multiple Bit Flips (exactly 2)", "multi", {"flips": 2}),
        ("Multiple Bit Flips (exactly 3)", "multi", {"flips": 3}),
        ("Multiple Bit Flips (exactly 4)", "multi", {"flips": 4}),
        ("Burst Error (random 5-16 bits)", "burst", {}),
        ("Burst Error (24 bits)", "burst", {"burst_len": 24}),
    ]
    results = []
    for label, key, kw in configs:
        fn = INJECTIONS[key][1]
        detected = {m: 0 for m in METHODS}
        for _ in range(trials):
            corrupted, _d, _b = fn(DATA, rng, **kw)
            recv = compute_all(corrupted)
            for m in METHODS:
                if recv[m] != sent[m]:
                    detected[m] += 1
        rates = {m: 100.0 * detected[m] / trials for m in METHODS}
        results.append((label, rates))
        print(f"   {label:<34}" + "".join(f"{rates[m]:>23.2f}%" for m in METHODS))
    return results


if __name__ == "__main__":
    trials = int(sys.argv[1]) if len(sys.argv) > 1 else 10000
    reference_checks()
    sent = compute_all(DATA)
    assert compute_all(DATA) == sent
    experiment(trials)
    print("\nAll self-tests passed.")
