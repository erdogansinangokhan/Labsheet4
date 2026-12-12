// Generates Project_Report.docx  (node build_report.js)
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell,
  AlignmentType, HeadingLevel, WidthType, ShadingType, BorderStyle, LevelFormat,
  PageNumber, Footer, Header, PageBreak, Tab, TabStopType, TabStopPosition,
} = require('docx');

const TOC_FILE = path.join(__dirname, 'toc_pages.json');
const TOC_PAGES = fs.existsSync(TOC_FILE) ? JSON.parse(fs.readFileSync(TOC_FILE)) : {};
const TOC = [];

const FIG = path.join(__dirname, 'figures');
const FONT = 'Calibri';
const MONO = 'Consolas';
const CONTENT_W = 9026; // A4 width 11906 - 2 * 1440

// ---------------------------------------------------------------- helpers
function runs(text, base = {}) {
  // **bold** and `code` inline markup
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    const t = m[0];
    if (t.startsWith('**')) out.push(new TextRun({ text: t.slice(2, -2), bold: true, ...base }));
    else out.push(new TextRun({ text: t.slice(1, -1), font: MONO, size: 20, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
  return out;
}
const P = (text, opts = {}) => new Paragraph({ children: runs(text), spacing: { after: 120, line: 276 }, alignment: AlignmentType.JUSTIFIED, ...opts });
const H1 = (t) => { TOC.push([1, t]); return new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)], pageBreakBefore: true }); };
const H2 = (t) => { TOC.push([2, t]); return new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] }); };
const H3 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(t)] });
const B = (t, level = 0) => new Paragraph({ numbering: { reference: 'bullets', level }, children: runs(t), spacing: { after: 60, line: 264 } });
const N = (t) => new Paragraph({ numbering: { reference: 'numbers', level: 0 }, children: runs(t), spacing: { after: 60, line: 264 } });

function code(lines) {
  return lines.split('\n').map((ln, i, arr) => new Paragraph({
    children: [new TextRun({ text: ln.length ? ln : ' ', font: MONO, size: 17 })],
    shading: { type: ShadingType.CLEAR, fill: 'F3F3F3', color: 'auto' },
    spacing: { before: i === 0 ? 60 : 0, after: i === arr.length - 1 ? 160 : 0, line: 240 },
    indent: { left: 120, right: 120 },
    keepLines: true, keepNext: i !== arr.length - 1,
  }));
}

const border = { style: BorderStyle.SINGLE, size: 4, color: '9E9E9E' };
const borders = { top: border, bottom: border, left: border, right: border };
let tableNo = 0;
function table(caption, headers, rows, widths, opts = {}) {
  if (!opts.noNumber) tableNo++;
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (txt, i, head, fill, keep) => new TableCell({
    borders, width: { size: widths[i], type: WidthType.DXA },
    shading: head ? { type: ShadingType.CLEAR, fill: '1F4E79', color: 'auto' } : (fill ? { type: ShadingType.CLEAR, fill, color: 'auto' } : undefined),
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new Paragraph({ keepNext: keep, keepLines: true, children: runs(String(txt), head ? { bold: true, color: 'FFFFFF', size: 19 } : { size: 19 }), spacing: { after: 0 } })],
  });
  const colorFor = (txt) => {
    if (!opts.colorStatus) return undefined;
    if (/missed/.test(txt)) return 'FFE8A3';
    if (/DATA CORRUPTED/.test(txt)) return 'E3F2E1';
    return undefined;
  };
  return [
    new Paragraph({ children: opts.noNumber ? [new TextRun({ text: caption, italics: true, size: 19 })] : [new TextRun({ text: `Table ${tableNo}. `, bold: true }), new TextRun(caption)], spacing: { before: 120, after: 80 }, keepNext: true }),
    new Table({
      width: { size: total, type: WidthType.DXA }, columnWidths: widths,
      rows: [
        new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, i, true, undefined, true)) }),
        ...rows.map((r, ri) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false, colorFor(String(c)), ri < rows.length - 1)) })),
      ],
    }),
    new Paragraph({ children: [], spacing: { after: 120 } }),
  ];
}

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), data: b };
}
let figNo = 0;
const figRefs = {};
function figure(name, caption, maxWidthIn = 6.27) {
  figNo++;
  figRefs[name] = figNo;
  const { w, h, data } = pngSize(path.join(FIG, name + '.png'));
  let widthPx = Math.min(maxWidthIn * 96, w / 2);   // images are rendered at 2x
  let heightPx = widthPx * h / w;
  const maxH = 8.3 * 96;
  if (heightPx > maxH) { heightPx = maxH; widthPx = heightPx * w / h; }
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 },
      children: [new ImageRun({ type: 'png', data, transformation: { width: Math.round(widthPx), height: Math.round(heightPx) },
        altText: { title: caption, description: caption, name } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
      children: [new TextRun({ text: `Figure ${figNo}. `, bold: true, size: 19 }), ...runs(caption, { size: 19, italics: true })] }),
  ];
}

// ---------------------------------------------------------------- content
const children = [];
const add = (...xs) => xs.flat().forEach(x => children.push(x));

// Title page
add(
  new Paragraph({ children: [], spacing: { before: 1800 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'DATA COMMUNICATIONS', bold: true, size: 36, color: '1F4E79' })], spacing: { after: 120 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'PROJECT REPORT', bold: true, size: 32, color: '1F4E79' })], spacing: { after: 480 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Data Transmission, Error Detection, and Packet Analysis', size: 28 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'with Wireshark in IoT Sensor Networks', size: 28 })], spacing: { after: 360 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Python Socket Programming  •  TCP  •  Error Detection  •  Wireshark', size: 22, color: '555555' })], spacing: { after: 900 } }),
  ...table('Group information (fill in before submission).', ['Field', 'Value'], [
    ['Group number', '____'],
    ['Group members (Name Surname – Student ID)', '1. ______________________'],
    ['', '2. ______________________'],
    ['', '3. ______________________'],
    ['Course / Instructor', 'Data Communications / ______________________'],
    ['Assigned error injection methods', 'Character Substitution, Multiple Bit Flips, Burst Error'],
    ['Assigned error detection methods', 'Parity Bit, CRC (CRC-16), Internet Checksum'],
    ['Submission date', 'December 13, 2026'],
  ], [3400, 5626], { noNumber: true }),
);

// Contents
add(
  new Paragraph({ children: [new PageBreak()] }),
  new Paragraph({ children: [new TextRun({ text: 'Contents', bold: true, size: 30, color: '1F4E79' })], spacing: { after: 200 } }),
  { toc: true },
);

// 1
add(
  H1('1. Project Objective and Assigned Scenario'),
  H2('1.1 Objective'),
  P('The objective of this project is to transmit data produced by sensors in an Internet of Things (IoT) environment over a network, to detect corruptions that may occur during transmission, and to analyse the resulting network traffic. A three-component system (Client 1, Server and Client 2) was developed with Python socket programming over TCP. Client 1 plays the role of a sensor node, the Server plays the role of a gateway that deliberately corrupts the data in a controlled way, and Client 2 plays the role of a monitoring centre that checks the integrity of the received data. The complete communication was captured and analysed with Wireshark (tshark).'),
  H2('1.2 Assigned Scenario'),
  P('The scenario assigned to our group consists of the following three error injection methods (implemented on the Server) and three error detection algorithms (implemented on both Client 1 and Client 2). As required, an additional **No Error** mode is provided to verify that the system works correctly when the data is not corrupted.'),
  ...table('Methods of the assigned scenario.', ['#', 'Error injection (Server)', 'Error detection (Client 1 and Client 2)'], [
    ['1', 'Character Substitution', 'Parity Bit (even parity)'],
    ['2', 'Multiple Bit Flips', 'CRC – CRC-16/CCITT-FALSE (polynomial 0x1021)'],
    ['3', 'Burst Error', 'Internet Checksum (RFC 1071, 16-bit one\'s complement)'],
    ['+', 'No Error (error-free forwarding)', '–'],
  ], [600, 3800, 4626]),
  H2('1.3 IoT Sensor Networks'),
  P('An IoT sensor network consists of many small, resource-constrained nodes that periodically measure physical quantities such as temperature, humidity, air quality and pressure, and send them through a gateway to a central system. The links in such networks (wireless channels, long cables, noisy industrial environments) are prone to bit errors, and a single wrong value – for example a temperature of 68.5 °C instead of 28.5 °C – may trigger a wrong decision such as an alarm or an actuator command. Therefore the receiver must be able to decide whether the data it received is the data that was sent. Error detection codes add a small amount of redundant control information to every message for this purpose. In this project the sensor data has the form `TEMP=28.5;HUM=65;AIR=42;PRES=1013.2`; a physical sensor is not used, the values are generated randomly or entered by the user.'),
);

// 2
add(
  H1('2. System Architecture'),
  P('The system consists of three independent Python programs that communicate over two separate TCP connections. Figure 1 shows the components, the connections and the packet format.'),
  ...figure('fig_architecture', 'System architecture: Client 1 → Server → Client 2 over two TCP connections.'),
  H2('2.1 Components and Responsibilities'),
  ...table('Components of the system.', ['Component', 'File', 'Socket role / port', 'Responsibilities'], [
    ['Client 1 – IoT Sensor Node', 'client1_sensor.py', 'TCP client, connects to Server port 5005', 'Generates sensor data (random or manual), calculates Parity, CRC-16 and Internet Checksum, builds the packet and sends it to the Server.'],
    ['Server – IoT Gateway', 'server_gateway.py', 'TCP server, listens on 5005 (sensor) and 5006 (monitor)', 'Receives and parses the packet, applies No Error / Character Substitution / Multiple Bit Flips / Burst Error to the DATA field only, logs the operation, forwards the packet with the ORIGINAL control information to Client 2.'],
    ['Client 2 – Monitoring Center', 'client2_monitor.py', 'TCP client, connects to Server port 5006', 'Parses the packet, recalculates the three control values on the received data, compares them with the received ones and prints DATA OK / DATA CORRUPTED for every method.'],
  ], [1900, 1750, 2000, 3376]),
  H2('2.2 Packet Format'),
  P('All control information of the three methods is sent combined in a single packet (the “combined” format of the assignment). Therefore the Server applies one and the same corruption to the data that is checked by all three methods, which guarantees a fair comparison.'),
  ...code('Format : SENSOR_ID|DATA|PARITY:<bit>;CRC16:<4 hex>;CHECKSUM:<4 hex>\nExample: SENSOR01|TEMP=28.5;HUM=65;AIR=42;PRES=1013.2|PARITY:0;CRC16:D9A8;CHECKSUM:8BCD'),
  H2('2.3 Framing'),
  P('TCP is a byte-stream protocol and does not preserve message boundaries, so an application-level framing method is necessary. Every message is preceded by a **4-byte big-endian length prefix**. A length prefix was preferred to a newline terminator because the bit-level corruptions (Multiple Bit Flips, Burst Error) can create any byte value inside DATA, including 0x0A (`\\n`) or 0x7C (`|`). With a length prefix the receiver always reads exactly one complete message. For the same reason, the packet is split at the **first** and the **last** `|` character: SENSOR_ID and the control field never contain `|`, so everything in between is DATA even if a corruption produced a `|` inside it.'),
  H2('2.4 Ports and Start Order'),
  P('Port 5005 is used between Client 1 and the Server and port 5006 between the Server and Client 2. Port 5000 (the port in the example filters of the assignment) was deliberately avoided: Wireshark associates TCP port 5000 with the “IPA” protocol and displays our packets on that port as “Malformed Packet: RSL”, which would make the analysis confusing. The programs are started in the order **Server → Client 2 → Client 1**. Because the Server binds to 0.0.0.0, the three programs can also run on different computers by giving the Server IP address with the `--host` option.'),
);

// 3
add(
  H1('3. Implementation'),
  H2('3.1 Project Files'),
  ...table('Source files.', ['File', 'Content'], [
    ['protocol.py', 'Shared constants (ports), length-prefix framing (send_msg / recv_msg), packet build/parse helpers.'],
    ['error_detection.py', 'Parity Bit, CRC-16 and Internet Checksum – fast versions and step-by-step versions that print the calculation.'],
    ['error_injection.py', 'No Error, Character Substitution, Multiple Bit Flips and Burst Error.'],
    ['client1_sensor.py', 'Client 1 – sensor node (interactive menu or --auto mode).'],
    ['server_gateway.py', 'Server – gateway and data corruptor (asks the error type for every packet, or --mode cycle/none/sub/multi/burst).'],
    ['client2_monitor.py', 'Client 2 – monitoring center, comparison table, results_log.csv.'],
    ['test_algorithms.py', 'Reference tests of the algorithms and a 10 000-trial detection experiment (no network).'],
  ], [2400, 6626]),
  H2('3.2 Framing Code'),
  ...code(`def send_msg(sock, payload: bytes):          # 4-byte length + data
    sock.sendall(struct.pack("!I", len(payload)) + payload)

def recv_msg(sock) -> bytes:
    wait_readable(sock)                      # select(): Ctrl+C works on Windows
    (length,) = struct.unpack("!I", _recv_exact(sock, 4))
    return _recv_exact(sock, length)         # read exactly 'length' bytes`),
  H2('3.3 Client 1 – Sensor Node'),
  P('Client 1 opens a TCP connection to the Server and offers a menu: generate random sensor data, enter data manually, **resend the last data** (so that different corruption methods can be tested on exactly the same sensor data, as required) or quit. For every packet it runs the step-by-step version of each detection algorithm, prints the calculation, builds the packet and sends it. Figure 2 shows the sender-side calculations for the data `TEMP=28.5;HUM=65;AIR=42;PRES=1013.2`.'),
  ...code(`controls = {}
for name, (title, _fast, steps) in METHODS.items():   # PARITY, CRC16, CHECKSUM
    value, lines = steps(data)                         # value + explanation
    controls[name] = value
packet = build_packet(sensor_id, data, build_control_field(controls))
send_msg(sock, packet)`),
  ...figure('fig_client1', 'Client 1 output: sender-side calculation of Parity, CRC-16 and Internet Checksum and the transmitted packet.'),
  H2('3.4 Server – Gateway and Data Corruptor'),
  P('The Server first waits for Client 2 on port 5006 and then for Client 1 on port 5005. For every packet received from Client 1 it separates SENSOR_ID, DATA and the control field, applies the selected corruption **only to DATA**, prints/logs the operation (error type, position, original and corrupted bytes) and forwards the packet to Client 2 with the **unchanged** control information. In the default `ask` mode the operator chooses the error type for every packet (0 = No Error, 1 = Character Substitution, 2 = Multiple Bit Flips, 3 = Burst Error). For the recorded test run the Server was started with `--mode cycle --flips 2 --burst-len 12 --seed 6`, which applies the four modes in turn; the seed makes the run reproducible.'),
  ...code(`mode = choose_mode(args, counter)            # none / sub / multi / burst
title, fn = INJECTIONS[mode]
corrupted, desc, _ = fn(data, rng, flips=args.flips, burst_len=args.burst_len)
log(f"Error type : {title}"); log(f"Operation : {desc}")
send_msg(mon, build_packet(sensor_id, corrupted, control_field))  # same control info`),
  ...figure('fig_server', 'Server output for the four test packets: original data, applied error, corrupted data (changed characters marked with ^).'),
  H2('3.5 Client 2 – Monitoring Center'),
  P('Client 2 receives the packet, recalculates every control value on the **received** data and compares it with the value that was calculated by Client 1. For the Internet Checksum it additionally performs the classical receiver verification: the one\'s complement sum of all data words plus the received checksum must be 0xFFFF. The results are printed separately for each method in a table and appended to `results_log.csv`. Figure 4 shows the receiver-side calculation for the Character Substitution packet.'),
  ...code(`for name, (title, _fast, steps) in METHODS.items():
    value, lines = steps(data)               # recalculate on received data
    ok = sent[name].upper() == value.upper()
    status[name] = "DATA OK" if ok else "DATA CORRUPTED"`),
  ...figure('fig_client2_detail', 'Client 2 output for packet #2 (Character Substitution): receiver-side calculations and comparison table.'),
  H2('3.6 Running the System'),
  ...code(`# Terminal 1                 # Terminal 2                 # Terminal 3
python server_gateway.py     python client2_monitor.py    python client1_sensor.py

# Options
python server_gateway.py --mode cycle --flips 2 --burst-len 12 --seed 6
python client1_sensor.py --host 192.168.1.10    # Server on another computer
python test_algorithms.py 10000                  # offline tests + experiment`),
);

// 4
add(
  H1('4. Error Injection and Error Detection Methods'),
  H2('4.1 Error Injection Methods (Server)'),
  P('All injection functions operate on the DATA bytes, never on SENSOR_ID or the control information. Bit positions are counted from 0 at the most significant bit of the first DATA byte.'),
  H3('4.1.1 Character Substitution'),
  P('A random position is chosen and the character at that position is replaced by a different character from the alphabet `A–Z 0–9 . , - + _ # @ *`. The delimiters `|`, `;`, `=` and the newline are excluded so that the packet structure stays intact. The number of changed bits depends on the two characters. In the recorded run the character at index 5 was replaced: `\'2\'` (0x32 = 0011 0010) → `\'6\'` (0x36 = 0011 0110), i.e. exactly **1 bit** changed and the temperature value became 68.5 instead of 28.5 – a realistic and dangerous error.'),
  H3('4.1.2 Multiple Bit Flips'),
  P('k different bit positions are selected randomly (k is given with `--flips`, or chosen randomly between 2 and 5) and each bit is inverted (0→1, 1→0). In the recorded run k = 2 bits were flipped at positions 18 and 133: byte 2 `\'M\'` (0x4D) became `\'m\'` (0x6D) and byte 16 `\';\'` (0x3B) became `\'?\'` (0x3F). Choosing an even number of flips intentionally demonstrates the weakness of the parity bit.'),
  H3('4.1.3 Burst Error'),
  P('A burst of length L is a block of L consecutive bits whose first and last bits are wrong; the bits in between may or may not be wrong. The implementation chooses a random start position, always flips the first and the last bit of the block and flips each inner bit with probability 0.5 (L is given with `--burst-len`, or chosen randomly between 5 and 16). In the recorded run a 12-bit burst covered bits 0–11 (bytes 0–1) and 7 bits inside the burst were flipped: `TE` became the non-printable bytes 0x93 0xD5.'),
  ...code(`def burst_error(data, rng, burst_len=0):
    L = burst_len or rng.randint(5, 16)
    start = rng.randrange(0, len(data) * 8 - L + 1)
    end = start + L - 1
    positions = [start, end] + [p for p in range(start + 1, end)
                                if rng.random() < 0.5]
    return _flip_bits(data, positions), ...`),

  H2('4.2 Error Detection Methods'),
  H3('4.2.1 Parity Bit (Even Parity)'),
  P('**Sender:** the DATA is converted to its binary representation and the number of 1-bits is counted. The parity bit is chosen so that the total number of 1s (data + parity) is even: parity = (number of 1s) mod 2. For `TEMP=28.5;HUM=65;AIR=42;PRES=1013.2` (35 bytes, 280 bits) there are 124 ones, so the parity bit is **0**.'),
  P('**Receiver:** the number of 1s in the received DATA is counted again and the recalculated parity is compared with the received one. In packet #2 the substitution `\'2\'→\'6\'` added one 1-bit: 125 ones (odd) → recalculated parity 1 ≠ 0 → **DATA CORRUPTED**. In packet #3 two bits were flipped (`\'M\'→\'m\'` added a 1, `\';\'→\'?\'` added a 1): 126 ones, recalculated parity 0 = 0 → the parity bit reports **DATA OK although the data is corrupted**.'),
  P('**Property:** a single parity bit detects every error that changes an **odd** number of bits and misses every error that changes an **even** number of bits.'),
  H3('4.2.2 CRC-16 (CRC-16/CCITT-FALSE)'),
  P('**Principle:** the message bits are interpreted as the coefficients of a polynomial M(x). The sender divides M(x)·x^16 by the generator polynomial G(x) = x^16 + x^12 + x^5 + 1 (binary 1 0001 0000 0010 0001, 0x1021) using modulo-2 arithmetic (XOR, no carries) and transmits the 16-bit remainder as the CRC. The CCITT-FALSE variant starts with the register value 0xFFFF, processes bits MSB first and applies no final XOR. The implementation is the bit-wise shift-register form of the long division:'),
  ...code(`crc = 0xFFFF
for byte in data:
    crc ^= byte << 8                 # next 8 message bits into the register
    for _ in range(8):
        if crc & 0x8000:             # leading bit 1 -> XOR the generator
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF
        else:
            crc = (crc << 1) & 0xFFFF`),
  P('**Sender (worked example):** register 0xFFFF; byte `\'T\'` (0x54) → 0xFB81; `\'E\'` (0x45) → 0xC715; `\'M\'` (0x4D) → 0x25C2; `\'P\'` (0x50) → 0xEC32; … after all 35 bytes the remainder is **0xD9A8**. The correctness of the implementation was verified with the standard check value (CRC of “123456789” = 0x29B1) and with 1000 random messages compared against Python\'s `binascii.crc_hqx`.'),
  P('**Receiver:** the CRC is recalculated over the received DATA and compared with the received CRC. Packet #2: 0xFDD4 ≠ 0xD9A8, packet #3: 0x2827 ≠ 0xD9A8, packet #4: 0xC619 ≠ 0xD9A8 → **DATA CORRUPTED** in all three cases.'),
  P('**Property:** because G(x) has more than one term and contains the factor (x + 1), CRC-16 detects all single-bit errors, all double-bit errors (for messages of practical length), all errors with an odd number of bits and **all burst errors of length ≤ 16**. Longer bursts are detected with probability 1 − 2^-16 ≈ 99.998 %.'),
  H3('4.2.3 Internet Checksum (RFC 1071)'),
  P('**Sender:** the DATA is divided into 16-bit words (big-endian; a 0x00 byte is appended if the length is odd). The words are added with one\'s complement arithmetic, i.e. every carry out of bit 15 is added back to the least significant bit (end-around carry). The checksum is the one\'s complement (bit-wise inversion) of the sum. For our 35-byte data: 18 words (padded); 0x5445 + 0x4D50 = 0xA195; + 0x3D32 = 0xDEC7; + 0x382E = 0x116F5 → carry wrapped → 0x16F6; … final sum **0x7432**, checksum = ~0x7432 = **0x8BCD**.'),
  ...code(`total = 0
for w in words16(data):
    total += w
    total = (total & 0xFFFF) + (total >> 16)       # end-around carry
checksum = (~total) & 0xFFFF`),
  P('**Receiver:** two equivalent checks are performed: (1) the checksum is recalculated and compared with the received one, and (2) the one\'s complement sum of all data words **plus** the received checksum is computed; it is 0xFFFF if no error occurred. In packet #2 the recalculated checksum is 0x8BC9 ≠ 0x8BCD and the verification sum is 0x0004 ≠ 0xFFFF → **DATA CORRUPTED**. The implementation was verified with the example of RFC 1071 (checksum 0x220D).'),
  P('**Property:** the Internet Checksum detects all single-bit errors and all bursts of up to 15 bits. It cannot detect errors that leave the 16-bit sum unchanged, for example two flips in the **same bit column of two different 16-bit words**, one 0→1 and the other 1→0, or the reordering of 16-bit words, because addition is commutative.'),
);

// 5
add(
  H1('5. Wireshark Analysis'),
  H2('5.1 Capture Setup'),
  P('All three programs ran on the same computer, so the traffic was captured on the **loopback interface** (Linux: `lo`; Windows: “Adapter for loopback traffic capture”). The capture was saved as `iot_capture.pcapng` (28 frames) and is included in the submission; it opens directly in Wireshark. The figures in this section were produced with **tshark**, the command-line analyser of Wireshark that uses the same dissectors and the same capture file. Useful display filters:'),
  ...table('Display filters used in the analysis.', ['Filter', 'Purpose'], [
    ['tcp.port == 5005 || tcp.port == 5006', 'Only the project traffic (both connections).'],
    ['tcp.port == 5005', 'Connection #1: Client 1 ↔ Server.'],
    ['tcp.port == 5006', 'Connection #2: Server ↔ Client 2.'],
    ['tcp.flags.syn == 1', 'Connection set-up packets (SYN and SYN-ACK).'],
    ['tcp.len > 0', 'Only segments that carry application data.'],
    ['tcp.flags.fin == 1', 'Connection termination packets.'],
  ], [3600, 5426]),
  H2('5.2 The Two TCP Connections and the Three-Way Handshake'),
  P('Two independent TCP connections are visible (Figure 5). Connection #2 (Client 2 ↔ Server, client port 39280 → server port 5006) is opened first, because Client 2 is started before Client 1; connection #1 (Client 1 ↔ Server, client port 52382 → server port 5005) is opened one second later. Source and destination IP addresses are 127.0.0.1 for all packets because of the loopback interface; the client ports 39280 and 52382 are ephemeral ports chosen by the operating system, the server ports 5005 and 5006 are fixed by the application.'),
  ...figure('fig_handshake', 'Frames 1–6: the TCP three-way handshakes of connection #2 (frames 1–3) and connection #1 (frames 4–6).'),
  P('Each connection is set up with the three-way handshake: (1) the client sends **SYN** with its initial sequence number (ISN); (2) the server answers **SYN-ACK** with its own ISN and acknowledges the client ISN + 1; (3) the client sends **ACK** acknowledging the server ISN + 1. Wireshark shows relative sequence numbers (starting at 0); the raw values are listed in Table 5. The SYN segments have a 40-byte TCP header because they carry the options MSS = 65495, SACK permitted, Timestamps and Window Scale (×1024).'),
  ...table('Handshake of connection #1 (Client 1 ↔ Server) with raw sequence numbers.', ['Frame', 'Direction', 'Flags', 'Raw Seq', 'Raw Ack', 'Meaning'], [
    ['4', '52382 → 5005', 'SYN', '381726594', '0', 'Client 1 chooses ISN = 381726594'],
    ['5', '5005 → 52382', 'SYN, ACK', '3967593072', '381726595', 'Server ISN = 3967593072, acknowledges ISN+1'],
    ['6', '52382 → 5005', 'ACK', '381726595', '3967593073', 'Client acknowledges server ISN+1 – connection ESTABLISHED'],
  ], [800, 1500, 1100, 1350, 1350, 2926]),
  H2('5.3 TCP Packet Structure'),
  P('Figure 6 shows the TCP header of frame 11 (packet #2 from Client 1 to the Server). The fields required by the assignment are explained in Table 6.'),
  ...figure('fig_tcp_header', 'TCP header fields of frame 11 (Client 1 → Server, packet #2).'),
  ...table('TCP header fields of frame 11.', ['Field', 'Value in frame 11', 'Explanation'], [
    ['Source Port', '52382', 'Ephemeral port of Client 1 (sending process).'],
    ['Destination Port', '5005', 'Port on which the Server listens for the sensor.'],
    ['Sequence Number', '83 (relative)', 'Number of the first payload byte in this segment; bytes 1–82 were sent in frame 7, so this segment starts at byte 83.'],
    ['Acknowledgment Number', '1 (relative)', 'Next byte expected from the Server; the Server has sent no data on this connection, so it stays 1.'],
    ['Header Length', '32 bytes', '20-byte fixed header + 12 bytes of options (NOP, NOP, Timestamps).'],
    ['Flags', '0x018 = PSH, ACK', 'ACK: the acknowledgment field is valid. PSH: deliver the data to the application immediately.'],
    ['Window', '64 × 1024 = 65536', 'Receive window (flow control) after window scaling.'],
    ['Checksum', '0xfe7a', 'TCP checksum over pseudo-header, header and payload (not verified on loopback because of checksum offloading).'],
    ['Payload Length', '82 bytes', '4-byte length prefix + 78-byte application packet. Frame length 148 = 14 (Ethernet) + 20 (IPv4) + 32 (TCP) + 82.'],
  ], [1900, 2000, 5126]),
  H2('5.4 Data Packets and the ACK Mechanism'),
  P('Figure 7 shows the complete capture. Every application message is one TCP segment with 82 bytes of payload and the flags PSH, ACK (yellow). For each data segment the receiver immediately returns a pure ACK whose acknowledgment number is the sequence number of the next expected byte: after frame 7 (Seq = 1, Len = 82) the Server answers with Ack = 83 (frame 8); after frame 11 (Seq = 83) with Ack = 165; then 247 and 329. This cumulative acknowledgment, together with retransmission of unacknowledged segments after a timeout, is how TCP provides reliable, in-order delivery. Raw numbers confirm the arithmetic: frame 7 has raw Seq 381726595 and frame 8 acknowledges 381726677 = 381726595 + 82. At the end each connection is closed with the FIN, ACK / FIN, ACK / ACK exchange (red).'),
  ...figure('fig_packet_list', 'All 28 captured frames: handshakes (green), data segments (yellow), connection termination (red).'),
  H2('5.5 Transmitted versus Corrupted Data'),
  P('By locating the same message on both connections, the data that left Client 1 can be compared with the data that left the Server (Figure 8). For packet #1 (No Error) both payloads are identical. For packets #2, #3 and #4 only the bytes inside the DATA field differ, exactly at the positions reported by the Server log; SENSOR_ID and the control information `PARITY:0;CRC16:D9A8;CHECKSUM:8BCD` are byte-for-byte identical, which proves that the Server did not modify the control information.'),
  ...figure('fig_payload_compare', 'TCP payloads of the four messages before (Client 1 → Server) and after the Server (Server → Client 2); changed bytes are highlighted.'),
  P('Figure 9 shows the raw bytes of frames 11 and 13. The Ethernet, IPv4 and TCP headers occupy offsets 0x00–0x41, the length prefix 0x42–0x45 (00 00 00 4E = 78) and the application packet starts at 0x46. The only payload difference is at offset 0x54: 0x32 (`2`) became 0x36 (`6`). The header bytes that differ (ports, sequence numbers, IP identification, checksums, timestamps) differ simply because the two frames belong to two different TCP connections.'),
  ...figure('fig_hex_compare', 'Hex/ASCII view of frame 11 (original) and frame 13 (corrupted by Character Substitution).'),
  P('**Corruption is in the application layer, not in the TCP header.** The Server corrupts the data inside the application, before it hands the bytes to its own TCP socket. The Server\'s TCP stack then builds a completely normal new segment and computes a valid TCP checksum over the corrupted payload. For TCP the segment is therefore perfectly correct and it is delivered and acknowledged normally (frames 13–14). This is exactly why application-level error detection is needed: TCP\'s checksum only protects a segment on one hop between two TCP endpoints, it cannot detect a corruption that happens inside an intermediate node such as a gateway. Only the end-to-end control information calculated by Client 1 reveals the corruption – the results of Client 2 for frames 13, 17 and 21 are shown in Figure 10.'),
);

// 6
add(
  H1('6. Test Results'),
  H2('6.1 Live Test on the Same Sensor Data'),
  P('All tests used the same sensor data `TEMP=28.5;HUM=65;AIR=42;PRES=1013.2` (control info sent by Client 1: PARITY 0, CRC16 D9A8, CHECKSUM 8BCD). Client 1 sent it four times and the Server applied No Error, Character Substitution, Multiple Bit Flips (2 bits) and Burst Error (12 bits) in turn.'),
  ...table('Results of the live test (green: error detected, yellow: corrupted data wrongly accepted as correct).', ['Test', 'Corruption applied by the Server', 'Parity Bit', 'CRC-16', 'Internet Checksum'], [
    ['1. No Error', 'none', 'DATA OK (0 = 0)', 'DATA OK (D9A8)', 'DATA OK (8BCD)'],
    ['2. Character Substitution', 'index 5: \'2\'→\'6\' (1 bit)', 'DATA CORRUPTED (1 ≠ 0)', 'DATA CORRUPTED (FDD4)', 'DATA CORRUPTED (8BC9)'],
    ['3. Multiple Bit Flips', 'bits 18 and 133 (2 bits)', 'DATA OK (0 = 0) – missed', 'DATA CORRUPTED (2827)', 'DATA CORRUPTED (67CD)'],
    ['4. Burst Error', 'bits 0–11, 7 bits flipped', 'DATA CORRUPTED (1 ≠ 0)', 'DATA CORRUPTED (C619)', 'DATA CORRUPTED (4C3D)'],
  ], [1700, 2100, 1800, 1700, 1726], { colorStatus: true }),
  P('Test 1 shows that all three algorithms are implemented correctly on both sides: without corruption every method reports **DATA OK**. In test 3 the parity bit accepted corrupted data, because two bits were flipped and the number of 1s stayed even.'),
  ...figure('fig_client2_tables', 'Client 2 result tables of the four tests.'),
  H2('6.2 Statistical Evaluation (10 000 Trials per Case)'),
  P('A single run only shows one random example. To evaluate the methods more reliably, `test_algorithms.py` applied each corruption 10 000 times to the same sensor data with the same injection functions as the Server and counted how often each method detected the error.'),
  ...table('Detection rate of each method (10 000 trials per row).', ['Corruption', 'Parity Bit', 'CRC-16', 'Internet Checksum'], [
    ['No Error (false alarms)', '0.00 %', '0.00 %', '0.00 %'],
    ['Character Substitution', '51.69 %', '100.00 %', '100.00 %'],
    ['Multiple Bit Flips (random 2–5)', '50.18 %', '100.00 %', '99.03 %'],
    ['Multiple Bit Flips (exactly 2)', '0.00 %', '100.00 %', '97.60 %'],
    ['Multiple Bit Flips (exactly 3)', '100.00 %', '100.00 %', '99.66 %'],
    ['Multiple Bit Flips (exactly 4)', '0.00 %', '100.00 %', '99.68 %'],
    ['Burst Error (random 5–16 bits)', '50.19 %', '100.00 %', '100.00 %'],
    ['Burst Error (24 bits)', '49.85 %', '100.00 %', '100.00 %'],
  ], [3300, 1900, 1900, 1926]),
  ...figure('fig_experiment', 'Output of test_algorithms.py: reference checks and the 10 000-trial experiment.'),
);

// 7
add(
  H1('7. Conclusion and Evaluation'),
  H2('7.1 Evaluation of the Methods'),
  P('**Parity Bit.** The parity bit is the cheapest method (1 bit of overhead) but also the weakest. It depends only on whether the number of changed bits is odd or even. The experiment shows this very clearly: an odd number of bit flips is always detected (100 % for 3 flips), an even number never (0 % for 2 and 4 flips). Character substitutions and bursts change an essentially random number of bits, so parity detects only about half of them (≈ 50 %). In the live test, the 2-bit flip in test 3 was missed, while the 1-bit substitution and the burst with 7 changed bits were detected.'),
  P('**CRC-16.** CRC-16 detected every corruption in all tests (100 %). This agrees with the theory: it detects all errors with an odd number of bits, all single- and double-bit errors and all bursts of 16 bits or less; the 12-bit burst of the live test and all 5–16-bit bursts of the experiment fall into this class. Even for 24-bit bursts, which are longer than the CRC, the theoretical miss probability is only 2^-16 ≈ 0.0015 %, so no miss was observed in 10 000 trials. CRC is computationally more expensive than parity, but it is easily implemented with a shift register in hardware and is the method of choice for link layers (Ethernet, Wi-Fi, Bluetooth, many IoT protocols).'),
  P('**Internet Checksum.** The checksum detected all character substitutions and bursts in the experiment, but it missed about 2.4 % of the double-bit flips and about 0.3–1 % of other multiple bit flips. The reason is the arithmetic sum: if two flipped bits are in the same bit position of two different 16-bit words and one of them changes from 0 to 1 while the other changes from 1 to 0, the sum – and therefore the checksum – does not change. Its advantages are the simple software implementation and the low cost, which is why it is used in IP, TCP and UDP headers.'),
  H2('7.2 Limitations'),
  B('All three methods only **detect** errors; none of them can correct them. A corrupted message must be discarded or retransmitted.'),
  B('A 1-bit parity or a 16-bit check value can never detect every possible error: some error patterns always produce the same control value (2^-1 and approximately 2^-16 of random errors, respectively).'),
  B('The methods protect against random corruption, not against intentional manipulation: an attacker who changes the data can simply recalculate the control values. Cryptographic MACs/signatures are needed for that.'),
  H2('7.3 Findings'),
  N('The three-component system works correctly over TCP; with No Error all methods report DATA OK and there were no false alarms.'),
  N('The detection capability ranking for the assigned scenario is **CRC-16 > Internet Checksum >> Parity Bit**.'),
  N('Parity is useful only when single-bit errors dominate; it is unsuitable for burst errors and multiple bit flips, which are typical for wireless IoT links.'),
  N('Wireshark showed that the corruption is visible only in the TCP payload; the Server sends valid TCP segments, so TCP cannot notice a corruption made inside an intermediate node and end-to-end detection at the application layer is necessary.'),
  N('For an IoT gateway scenario, CRC-16 (or CRC-32) offers the best protection for a very small overhead of 2 (or 4) bytes per message.'),
);

// Appendix
add(
  H1('Appendix A. Submitted Files'),
  ...table('Contents of the submission folder.', ['Path', 'Description'], [
    ['src/*.py', 'Source code of Client 1, Server, Client 2 and the shared modules.'],
    ['capture/iot_capture.pcapng', 'Wireshark capture file of the test run (28 frames).'],
    ['run_output/*.txt, *.csv', 'Complete console outputs and logs of the test run (server_log.txt, results_log.csv).'],
    ['report/figures/*.png', 'All figures used in this report.'],
    ['report/Project_Report.docx / .pdf', 'This report.'],
  ], [3300, 5726]),
  H2('A.1 Reproducing the Test Run'),
  ...code(`# Wireshark: loopback adapter, filter: tcp.port == 5005 || tcp.port == 5006
python server_gateway.py --mode cycle --flips 2 --burst-len 12 --seed 6
python client2_monitor.py
python client1_sensor.py --auto 4 --data "TEMP=28.5;HUM=65;AIR=42;PRES=1013.2"`),
  H2('A.2 References'),
  B('B. A. Forouzan, Data Communications and Networking, 5th ed., McGraw-Hill – Chapter 10: Error Detection and Correction.'),
  B('R. Braden, D. Borman, C. Partridge, RFC 1071 – Computing the Internet Checksum, 1988.'),
  B('J. Postel, RFC 793 – Transmission Control Protocol, 1981 (updated by RFC 9293, 2022).'),
  B('Python Software Foundation, socket — Low-level networking interface, Python 3 documentation.'),
  B('Wireshark Foundation, Wireshark User\'s Guide.'),
);

// ---------------------------------------------------------------- document
// expand the contents placeholder now that all headings are known
const tocIdx = children.findIndex(c => c && c.toc);
const tocParas = TOC.map(([lvl, t]) => new Paragraph({
  spacing: { after: lvl === 1 ? 60 : 20, before: lvl === 1 ? 100 : 0 },
  indent: { left: lvl === 1 ? 0 : 400 },
  tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_W, leader: 'dot' }],
  children: [new TextRun({ text: t, bold: lvl === 1 }),
    new TextRun({ children: [new Tab()] }),
    new TextRun({ text: String(TOC_PAGES[t] || ''), bold: lvl === 1 })],
}));
children.splice(tocIdx, 1, ...tocParas);
fs.writeFileSync(path.join(__dirname, 'toc_headings.json'), JSON.stringify(TOC.map(x => x[1])));

const doc = new Document({
  creator: 'Data Communications Project Group',
  title: 'Data Communications Project Report',
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 32, bold: true, color: '1F4E79' }, paragraph: { spacing: { before: 240, after: 160 }, keepNext: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 26, bold: true, color: '2E74B5' }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 23, bold: true, color: '404040' }, paragraph: { spacing: { before: 180, after: 80 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: { config: [
    { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    { reference: 'numbers', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
  ] },
  features: { updateFields: true },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'Data Communications – IoT Error Detection Project', size: 16, color: '808080' })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18 })] })] }) },
    children,
  }],
});

Packer.toBuffer(doc).then(buf => {
  fs.writeFileSync(path.join(__dirname, 'Project_Report.docx'), buf);
  console.log('written, figures:', figNo, 'tables:', tableNo, JSON.stringify(figRefs));
});
