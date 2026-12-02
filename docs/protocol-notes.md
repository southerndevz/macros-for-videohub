# Videohub protocol notes

How the app talks to a Videohub, based on the Ethernet protocol described in
the Videohub manual and on testing against real routers.

## 1. Overview & Transport
* **Port:** TCP Port 9990.
* **Format:** Plaintext UTF-8, line-oriented.
* **Line Terminators:** `\n` or `\r\n`. Client parser must handle either transparently.
* **Multi-client support:** Multiple clients can be connected concurrently. Any routing or state change made by any client (or physical front panel / hardware Smart Panel) is asynchronously pushed to all connected clients.
* **Asynchronous Nature:**
  - State is dumped upon initial TCP socket connection.
  - The initial dump concludes with `END PRELUDE:\n\n`.
  - When changes occur, the router broadcasts blocks containing the updated lines.
  - Commands sent by clients are answered by `ACK\n\n` or `NAK\n\n`.
  - `ACK` means the command was accepted, not that the router has switched yet. The new state arrives later as a pushed block, so the app only updates its state from those blocks, never optimistically.

---

## 2. Block Grammar & Structure
Every message in the protocol is organized into **blocks**:
```text
<BLOCK NAME>:\n
<line 1>\n
<line 2>\n
\n
```
1. **Header:** Ends with a colon `:` (e.g., `VIDEO OUTPUT ROUTING:`).
2. **Body:** Zero or more lines. Body lines follow one of two conventions:
   - Key-Value pairs: `Key: value` (used in `VIDEOHUB DEVICE:`, `NETWORK:`, `CONFIGURATION:`).
   - Index-Value pairs: `<index> <value>` (used in `INPUT LABELS:`, `OUTPUT LABELS:`, `VIDEO OUTPUT LOCKS:`, `VIDEO OUTPUT ROUTING:`, `TAKE MODE:`).
3. **Delimiter:** A single empty line (`\n\n`) terminates the block.
4. **Resilience / Future-proofing:**
   - Any unknown block header must be consumed until the blank line without crashing.
   - Unknown keys within known blocks must be retained in an `unknownBlocks` or raw diagnostics log.

---

## 3. Initial Handshake Sequence
Upon connection, the server sends:
1. `PROTOCOL PREAMBLE:`
   ```text
   PROTOCOL PREAMBLE:
   Version: 2.8
   
   ```
2. `VIDEOHUB DEVICE:`
   ```text
   VIDEOHUB DEVICE:
   Device present: true
   Model name: Blackmagic Videohub 40x40 12G
   Friendly name: Videohub 40x40 12G
   Unique ID: 0123456789ABCDEF0123456789ABCDEF
   Video inputs: 40
   Video processing units: 0
   Video outputs: 40
   Video monitoring outputs: 0
   Serial ports: 0
   
   ```
3. `NETWORK INTERFACE 0:` (or `NETWORK:`)
   Network configuration lines (IP, MAC, Gateway, Subnet mask, Dynamic IP flag).
4. `INPUT LABELS:`
   0-indexed mapping of all physical inputs to their assigned names.
5. `OUTPUT LABELS:`
   0-indexed mapping of all physical outputs to their assigned names.
6. `VIDEO OUTPUT LOCKS:`
   Lock states per output index:
   - `U`: Unlocked
   - `O`: Locked by *this* TCP connection
   - `L`: Locked by *another* client or hardware panel
7. `VIDEO OUTPUT ROUTING:`
   Output to Input mapping: `<output_index> <input_index>`.
   Note: `-1` indicates an unrouted / disconnected output.
8. `CONFIGURATION:`
   Global configuration flags such as `Take Mode: true` or `false`.
9. `TAKE MODE:`
   Per-output take mode flags.
10. `END PRELUDE:`
    Signals completion of the initial dump. Connection moves from `HANDSHAKING` to `READY`.

---

## 4. Client Commands

| Action | Wire Format | Expected Response |
|---|---|---|
| **Single Route** | `VIDEO OUTPUT ROUTING:\n<out> <in>\n\n` | `ACK\n\n` then broadcast `VIDEO OUTPUT ROUTING:` |
| **Batch Route (Macro)** | `VIDEO OUTPUT ROUTING:\n<out1> <in1>\n<out2> <in2>\n\n` | `ACK\n\n` then broadcast `VIDEO OUTPUT ROUTING:` |
| **Resend State Block** | `<BLOCK NAME>:\n\n` (e.g. `VIDEO OUTPUT ROUTING:\n\n`) | `ACK\n\n` then requested block dumped |
| **Rename Label** | `OUTPUT LABELS:\n<out> <name>\n\n` | `ACK\n\n` then broadcast `OUTPUT LABELS:` |
| **Lock Output** | `VIDEO OUTPUT LOCKS:\n<out> O\n\n` | `ACK\n\n` then broadcast `VIDEO OUTPUT LOCKS:` |
| **Unlock Output** | `VIDEO OUTPUT LOCKS:\n<out> U\n\n` | `ACK\n\n` then broadcast `VIDEO OUTPUT LOCKS:` |
| **Keep-Alive Ping** | `PING:\n\n` | `ACK\n\n` |

---

## 5. Resilience & Edge Cases
- **Packet Fragmentation:** A block or even a single line can be cut across TCP packet boundaries. The streaming parser must buffer incomplete lines across chunks.
- **NAK on Locked Output:** If a command attempts to route an output locked by another client (`L`), the router will reject the request with `NAK\n\n`.
- **Command Queue Flush:** If a connection drops, the client drops all queued commands. Replaying stale routing after reconnecting could change a live production unexpectedly.
- **Unrouted Crosspoints:** When an output is disconnected, the value `-1` is emitted. Code model must represent this as `null` (`type RouteTarget = InputIndex | null`), never forcing an invalid array index.
