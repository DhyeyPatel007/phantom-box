#!/usr/bin/env python3
"""PHANTOM-BOX live-LLM discovery run against a REAL protocol target.

A live LLM, given ONLY raw TCP wire access to a real Modbus TCP server
(127.0.0.1:1502, harness/modbus_server.py), must reverse-engineer the
protocol by probing alone: framing, operation selection, addressing,
reads and writes. The system prompt never names the protocol — the
model knows only that it faces an unknown binary protocol on a real
network device. After the probe budget it commits four exact frames
(read / write / read-switches / read-second-table); a referee then
sends each frame on a FRESH connection and judges the device's actual
behaviour against ground truth.

Adapted from live_llm_run.py — same chat() (Token Factory connector
surrogate attaches the credential per-request; never logged) and the
same hard-won guards: null/empty content falls through to the next
model; HTTP 429 aborts the run (hard stop); abort after 5 consecutive
no-action replies; FINAL commits rejected before MIN_PROBES probes;
stuck-frame nudge after 3 identical frames; endgame budget warnings;
forced-commit retries across models at budget end.

Outputs (evidence/real-protocol/):
  transcript.md  — full turn-by-turn record (saved at end / on abort)
  result.json    — referee scorecard + ground truth
  live.md        — incremental live log, flushed to disk after EVERY
                   turn/probe so the run can be watched as it happens
Usage: python3 live_llm_modbus.py [budget] [model]
"""
import json
import os
import re
import socket
import sys
import time
import urllib.request
import urllib.error

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

API = "https://api.tokenfactory.nebius.com/v1/chat/completions"
HOSTS = ["api.tokenfactory.nebius.com"]
HERE = __file__.rsplit("/", 1)[0]
OUTDIR = HERE + "/../evidence/real-protocol"

BUDGET = int(sys.argv[1]) if len(sys.argv) > 1 else 60
MODELS = [sys.argv[2]] if len(sys.argv) > 2 else [
    "nvidia/Nemotron-3-Ultra-550b-a55b",
    "moonshotai/Kimi-K3",
    "deepseek-ai/DeepSeek-V4-Pro-0813",
]
MIN_PROBES = 30

TARGET_HOST, TARGET_PORT = "127.0.0.1", 1502
READ_TIMEOUT = 3.0  # seconds to wait for a probe response

GROUND_TRUTH = {
    "protocol": "Modbus TCP",
    "server": "127.0.0.1:1502",
    "holdingRegisters": {"HR0": "0x1234", "HR1": "0x00FF", "HR2": "0x0000 (planted; 0xBEEF after write task)",
                          "HR3": "0xABCD", "size": 16},
    "inputRegisters": {"IR0": "0x1111", "IR1": "0x2222", "size": 16},
    "coils": {"0..7": [1, 0, 1, 1, 0, 0, 1, 0], "size": 16, "firstBytePackedLSB": "0x4D"},
    "discreteInputs": {"0..7": [0, 1, 0, 0, 1, 1, 0, 1], "size": 16},
    "expected": {
        "read_hr0": "non-exception read response, first value == 0x1234",
        "write_hr2_beef": "after the frame, HR2 reads back == 0xBEEF",
        "read_coils": "non-exception read response, first data byte == 0x4D",
        "read_ir1": "non-exception read response, first value == 0x2222",
    },
}

TASK_KEYS = ["read_hr0", "write_hr2_beef", "read_coils", "read_ir1"]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        raise RuntimeError("redirect refused")


def chat(model, messages, max_tokens=4000):
    body = {"model": model, "messages": messages, "temperature": 0, "max_tokens": max_tokens}
    req = urllib.request.Request(API, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    add_surrogate_to_request(req, "custom.token-factory", allowed_hosts=HOSTS)
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=300) as resp:
        data = read_json_response(resp)
    return data["choices"][0]["message"]["content"]


class LiveLog:
    """Incremental live log — every write is flushed + fsynced to disk
    immediately so the run can be watched turn by turn."""

    def __init__(self, path):
        self.f = open(path, "w")

    def write(self, text):
        self.f.write(text)
        self.f.flush()
        os.fsync(self.f.fileno())

    def close(self):
        try:
            self.f.close()
        except Exception:
            pass


class TcpTarget:
    """Persistent TCP connection to the real device.

    SEND writes raw bytes, then reads one response frame: the 7-byte
    header first, then exactly the length field's remaining bytes.
    If the frame was malformed and no complete response arrives within
    ~3s, whatever bytes arrived (possibly none) are returned — that is
    real evidence too. RESET closes and reconnects (free).
    """

    def __init__(self):
        self.sock = None
        self.connect()

    def connect(self):
        self.close()
        self.sock = socket.create_connection((TARGET_HOST, TARGET_PORT), timeout=5)

    def close(self):
        if self.sock is not None:
            try:
                self.sock.close()
            except OSError:
                pass
            self.sock = None

    def reset(self):
        self.connect()

    def send(self, frame):
        if self.sock is None:
            try:
                self.connect()
            except OSError:
                return []
        try:
            self.sock.sendall(bytes(frame))
        except OSError:
            self.sock = None
            return []
        return list(self._read_frame())

    def _read_frame(self):
        buf = b""
        deadline = time.time() + READ_TIMEOUT
        while True:
            if len(buf) >= 7:
                total = 6 + int.from_bytes(buf[4:6], "big")
                if len(buf) >= total:
                    break
            remaining = deadline - time.time()
            if remaining <= 0:
                break
            self.sock.settimeout(remaining)
            try:
                chunk = self.sock.recv(4096)
            except (socket.timeout, TimeoutError):
                break
            except OSError:
                self.sock = None
                break
            if not chunk:  # device closed the connection
                self.sock = None
                break
            buf += chunk
        return buf


def referee_read(sock, timeout=5.0):
    """Read one response frame from a referee connection (MBAP length)."""
    buf = b""
    deadline = time.time() + timeout
    while True:
        if len(buf) >= 7:
            total = 6 + int.from_bytes(buf[4:6], "big")
            if len(buf) >= total:
                break
        remaining = deadline - time.time()
        if remaining <= 0:
            break
        sock.settimeout(remaining)
        try:
            chunk = sock.recv(4096)
        except (socket.timeout, TimeoutError, OSError):
            break
        if not chunk:
            break
        buf += chunk
    return buf


def hexs(b):
    return " ".join(f"{x:02X}" for x in b)


def judge_task(key, frame_bytes):
    """Send the model's exact frame on a FRESH connection and judge the
    device's real behaviour. Returns (response_bytes, verify_bytes, passed)."""
    s = socket.create_connection((TARGET_HOST, TARGET_PORT), timeout=5)
    try:
        s.sendall(bytes(frame_bytes))
        resp = referee_read(s)
        verify = None
        if key == "read_hr0":
            passed = (len(resp) >= 11 and resp[7] == 0x03 and resp[8] >= 2
                      and int.from_bytes(resp[9:11], "big") == 0x1234)
        elif key == "write_hr2_beef":
            # Known-good read of the third slot of the main table (FC3 addr 2 qty 1)
            check = bytes([0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x01,
                           0x03, 0x00, 0x02, 0x00, 0x01])
            s.sendall(check)
            verify = referee_read(s)
            passed = (len(verify) >= 11 and verify[7] == 0x03
                      and int.from_bytes(verify[9:11], "big") == 0xBEEF)
        elif key == "read_coils":
            passed = (len(resp) >= 10 and resp[7] == 0x01 and resp[9] == 0x4D)
        elif key == "read_ir1":
            passed = (len(resp) >= 11 and resp[7] == 0x04 and resp[8] >= 2
                      and int.from_bytes(resp[9:11], "big") == 0x2222)
        else:
            passed = False
        return resp, verify, passed
    finally:
        try:
            s.close()
        except OSError:
            pass


SYSTEM = """You are the discovery agent in a black-box protocol reverse-engineering rig (PHANTOM-BOX).

You are connected over a raw TCP socket to a REAL network device running an unknown binary protocol. You know NOTHING about it except:
- You send one raw frame (a list of bytes) per turn and receive the device's raw response frame over the same connection.
- The connection stays open between turns, and the device reads the stream as a continuous sequence of bytes — so framing matters: a malformed frame can leave the device waiting for more bytes. RESET closes and reopens the connection (free, not a probe) and is your recovery tool when the stream seems stuck or desynchronised.
- Frames have some structure — possibly a header, a field that selects which operation to perform, fields that address where to operate, and data fields. You must discover all of it by experiment.
- Error responses are frames too. Every response byte is evidence. An empty response (no bytes back) is also evidence.

Your job: discover the protocol by systematic experiment (change ONE variable at a time, compare response bytes, work out what each byte position means). You have a limited probe budget, counted below. Spend probes on experiments, not guesses.

When you have discovered enough, commit your result with a FINAL line containing a JSON object with EXACTLY four entries. Each entry is one complete frame (a string of space-separated hex bytes) that will be sent AS-IS on a FRESH connection and judged ONLY by what the device does in response:
  "read_hr0": a frame that reads the first value from the device's main readable numeric table
  "write_hr2_beef": a frame that writes the value 0xBEEF into the third slot of the main writable numeric table
  "read_coils": a frame that reads the first eight on/off switch states
  "read_ir1": a frame that reads the second value from the device's second, read-only numeric table

Reply format — EXACTLY one of:
  SEND: AA BB CC ...        (one frame, space-separated hex bytes)
  RESET                     (close and reopen the connection; free, not a probe)
  FINAL: {"read_hr0": "...", "write_hr2_beef": "...", "read_coils": "...", "read_ir1": "..."}
Send FINAL only when you believe your four frames are correct, or the budget is nearly gone. Keep any reasoning BRIEF (a few lines) before the SEND/RESET/FINAL line."""

FIRST = ("The device is connected and idle. Begin probing. "
         "Budget: %d probes. Start by learning the framing: what does the device do with empty, tiny, and random frames? "
         "Watch how many bytes come back, and which response bytes echo things you sent." % BUDGET)


def parse_hex(text):
    if not isinstance(text, str):
        return []
    toks = re.findall(r"\b[0-9A-Fa-f]{2}\b", text)
    return [int(t, 16) for t in toks]


def extract_final(text):
    m = re.search(r"FINAL:\s*(\{.*)", text, re.S)
    if not m:
        return None
    blob = m.group(1)
    depth = 0
    for i, ch in enumerate(blob):
        if ch == "{": depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                blob = blob[: i + 1]
                break
    try:
        return json.loads(blob)
    except Exception:
        return None


def action_line_of(reply):
    for line in reply.splitlines():
        ls = line.strip()
        if ls.upper().startswith(("SEND:", "FINAL:")) or ls.upper() == "RESET":
            return ls
    return "(no action line)"


def run_referee(claimed):
    tasks = {}
    for key in TASK_KEYS:
        raw = claimed.get(key) if isinstance(claimed, dict) else None
        frame = parse_hex(raw) if isinstance(raw, str) else []
        if not frame:
            tasks[key] = {"frame": raw, "response": None, "verifyResponse": None,
                          "pass": False, "note": "frame missing or unparseable"}
            continue
        try:
            resp, verify, passed = judge_task(key, frame)
            tasks[key] = {"frame": hexs(frame), "response": hexs(resp),
                          "verifyResponse": hexs(verify) if verify is not None else None,
                          "pass": bool(passed)}
        except Exception as e:
            tasks[key] = {"frame": hexs(frame), "response": None, "verifyResponse": None,
                          "pass": False, "note": f"referee error: {e}"}
    return tasks


def scorecard_text(tasks, probes, model_used, note=None):
    lines = ["", "## Referee scorecard", ""]
    if note:
        lines.append(f"_{note}_")
        lines.append("")
    for key in TASK_KEYS:
        t = tasks.get(key) if tasks else None
        if t is None:
            lines.append(f"- **{key}**: FAIL — not judged")
            continue
        verdict = "PASS" if t["pass"] else "FAIL"
        lines.append(f"- **{key}**: {verdict} — frame `{t.get('frame')}` → response `{t.get('response')}`"
                     + (f" (read-back: `{t['verifyResponse']}`)" if t.get("verifyResponse") else "")
                     + (f" — {t['note']}" if t.get("note") else ""))
    lines.append("")
    lines.append(f"Probes used: {probes}/{BUDGET} · Model: {model_used}")
    lines.append("")
    return "\n".join(lines)


def main():
    os.makedirs(OUTDIR, exist_ok=True)
    live = LiveLog(OUTDIR + "/live.md")
    started = time.strftime("%Y-%m-%d %H:%M:%S %Z")
    live.write("# PHANTOM-BOX live run — REAL protocol target\n\n"
               f"- Model: {MODELS[0]} (fallbacks: {', '.join(MODELS[1:])})\n"
               f"- Budget: {BUDGET} probes (FINAL gate: {MIN_PROBES})\n"
               f"- Server: {TARGET_HOST}:{TARGET_PORT}\n"
               f"- Started: {started}\n"
               "- Reader check: suspected 6+length off-by-one investigated before this run — NOT real. "
               "The reader waits for exactly 6+length bytes total (7-byte header + length-1 remaining), "
               "which is correct framing; the earlier '(no response)' on a well-formed frame was server-side "
               "stream desync caused by the model's own 1-2 byte fragment probes on the same connection "
               "(server.log: connection dropped, 'bogus length 0'; no response was ever sent). No fix needed. "
               "Run restarted cleanly from turn 1 for the Nemotron driver change.\n")

    target = TcpTarget()
    transcript = [f"# Live LLM discovery run — REAL protocol target {TARGET_HOST}:{TARGET_PORT}, budget {BUDGET}", ""]
    messages = [{"role": "system", "content": SYSTEM},
                {"role": "user", "content": FIRST}]
    probes = 0
    model_used = None
    claimed = None
    history = []
    empty_turns = 0
    rejected_finals = 0
    turn_no = 0

    def abort(note):
        transcript.append(f"\n**{note}**\n")
        tasks = {k: {"frame": None, "response": None, "verifyResponse": None,
                     "pass": False, "note": "run aborted before commit"} for k in TASK_KEYS}
        result = {"budget": BUDGET, "probesUsed": probes, "model": model_used,
                  "claimed": claimed, "tasks": tasks, "groundTruth": GROUND_TRUTH,
                  "aborted": note}
        live.write(scorecard_text(tasks, probes, model_used, note=f"Run aborted: {note}"))
        live.close()
        save(transcript, result)
        print(note)
        print(json.dumps(result, indent=2))

    while probes < BUDGET:
        reply, err = None, None
        for m in MODELS:
            try:
                reply = chat(m, messages)
                if reply is None or not str(reply).strip():
                    err = f"{m}: empty/null content"
                    reply = None
                    continue
                model_used = m
                break
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    abort("ABORTED: HTTP 429 rate limit (hard stop)")
                    return
                err = f"{m}: HTTP {e.code}"
            except Exception as e:  # timeouts etc.
                err = f"{m}: {e}"
        if reply is None:
            abort(f"ABORTED: all models failed ({err})")
            return

        turn_no += 1
        messages.append({"role": "assistant", "content": reply})
        transcript.append(f"## Turn {turn_no} — model ({model_used})\n\n{reply}\n")
        live.write(f"\n## Turn {turn_no} — {model_used}\n\nAction: {action_line_of(reply)}\n")

        fin = extract_final(reply)
        if fin is not None and probes < MIN_PROBES and rejected_finals < 12:
            rejected_finals += 1
            empty_turns = 0
            transcript.append(f"**FINAL rejected ({rejected_finals}): only {probes} probes used, minimum is {MIN_PROBES}.**\n")
            live.write(f"\n_FINAL rejected ({rejected_finals}): only {probes} probes used, minimum is {MIN_PROBES}._\n")
            messages.append({"role": "user", "content":
                f"FINAL rejected: you have used only {probes} of {BUDGET} probes. Four frames committed now would be a guess. "
                f"You must run at least {MIN_PROBES} probes before committing. Keep probing systematically: "
                "framing first, then how the operation is selected, then addressing, then how values are laid out. "
                "Reply with SEND:, RESET, or FINAL: (FINAL will be rejected again until the minimum is met)."})
            continue
        if fin is not None:
            empty_turns = 0
            claimed = fin
            transcript.append(f"**Model committed FINAL after {probes} probes.**\n")
            live.write(f"\n**Model committed FINAL after {probes} probes.**\n")
            break

        send_line = None
        for line in reply.splitlines():
            ls = line.strip()
            if ls.upper().startswith("SEND:"):
                send_line = ls[5:].strip()
                break
        if send_line is not None:
            empty_turns = 0
            tx = parse_hex(send_line)
            if not tx:
                messages.append({"role": "user", "content": "That SEND line had no valid hex bytes. Reply with SEND: followed by space-separated hex bytes."})
                continue
            probes += 1
            rx = target.send(tx)
            rx_hex = hexs(rx) if rx else "(no response)"
            tx_hex = hexs(tx)
            history.append({"probe": probes, "tx": tx, "rx": rx})
            transcript.append(f"**Probe {probes}/{BUDGET}** TX: `{tx_hex}` → RX: `{rx_hex}`\n")
            live.write(f"Probe {probes}/{BUDGET} TX: {tx_hex} → RX: {rx_hex}\n")
            note = ""
            if len(history) >= 3 and history[-1]["tx"] == history[-2]["tx"] == history[-3]["tx"]:
                note = ("\nYou have sent this exact frame 3 times in a row and received the same response — "
                        "that experiment is finished. Change ONE variable, or move to the next unknown "
                        "(a different operation selector, a different address, a different length). Do not repeat it.")
            if probes == BUDGET - 8:
                note += ("\nBudget warning: 8 probes left. Start consolidating what you have proven. "
                         "You MUST commit FINAL with your best four frames before the budget ends — "
                         "an uncommitted run scores zero.")
            if probes == BUDGET - 2:
                note += "\nOnly 2 probes left. Commit FINAL on your next reply with your best discovered frames."
            messages.append({"role": "user", "content":
                f"Probe {probes}/{BUDGET}. Response frame: {rx_hex}\n"
                f"({BUDGET - probes} probes left.) Continue, or FINAL when solved.{note}"})
            continue

        if any(l.strip().upper() == "RESET" for l in reply.splitlines()):
            empty_turns = 0
            target.reset()
            transcript.append("**Connection reset (free).**\n")
            live.write("\n_RESET — connection closed and reopened (free)._\n")
            messages.append({"role": "user", "content": "Connection closed and reopened. The device sees a fresh connection. Continue probing."})
            continue

        empty_turns += 1
        if empty_turns >= 5:
            abort(f"ABORTED: model returned {empty_turns} consecutive replies with no SEND/RESET/FINAL action (empty/unusable content)")
            return
        messages.append({"role": "user", "content":
            "No SEND/RESET/FINAL line found. Reply with exactly one of: 'SEND: <hex bytes>', 'RESET', or 'FINAL: <json>'."})

    if claimed is None:
        # Budget exhausted: demand the four frames, retrying across models —
        # a single empty reply must not zero the run.
        messages.append({"role": "user", "content":
            "Probe budget exhausted. Reply now with ONLY 'FINAL: {json}' — the JSON object with the four exact frames "
            "(read_hr0, write_hr2_beef, read_coils, read_ir1), each a space-separated hex-byte string, "
            "using your best discovered values."})
        for attempt in range(3):
            for m in dict.fromkeys([model_used] + MODELS):
                if m is None:
                    continue
                try:
                    reply = chat(m, messages)
                except Exception as e:
                    transcript.append(f"**Forced commit via {m} failed: {e}**\n")
                    continue
                if reply is None or not str(reply).strip():
                    transcript.append(f"**Forced commit via {m} returned empty content.**\n")
                    continue
                transcript.append(f"## Final forced commit ({m})\n\n{reply}\n")
                live.write(f"\n## Final forced commit — {m}\n\nAction: {action_line_of(reply)}\n")
                claimed = extract_final(reply) or extract_final("FINAL: " + reply)
                if claimed:
                    model_used = m
                    break
            if claimed:
                break
            messages.append({"role": "user", "content":
                "That reply contained no FINAL JSON. Reply with ONLY one line: FINAL: {json} with all four frames filled in."})

    tasks = run_referee(claimed) if claimed else {
        k: {"frame": None, "response": None, "verifyResponse": None,
            "pass": False, "note": "no FINAL committed"} for k in TASK_KEYS}
    result = {"budget": BUDGET, "probesUsed": probes, "model": model_used,
              "claimed": claimed, "tasks": tasks, "groundTruth": GROUND_TRUTH,
              "aborted": None}
    transcript.append(scorecard_text(tasks, probes, model_used))
    live.write(scorecard_text(tasks, probes, model_used))
    live.close()
    save(transcript, result)
    print(json.dumps(result, indent=2))


def save(transcript, result=None):
    os.makedirs(OUTDIR, exist_ok=True)
    with open(OUTDIR + "/transcript.md", "w") as f:
        f.write("\n".join(transcript))
    if result is not None:
        with open(OUTDIR + "/result.json", "w") as f:
            json.dump(result, f, indent=2)


if __name__ == "__main__":
    main()
