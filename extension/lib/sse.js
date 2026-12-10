// Parses a text/event-stream body into JSON `data:` payloads.
export function createSSEParser(onEvent) {
  let buf = "";
  return function feed(chunk) {
    buf = (buf + chunk).replace(/\r\n/g, "\n");
    let idx;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const data = block.split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).replace(/^ /, ""))
        .join("\n");
      if (data) onEvent(JSON.parse(data));
    }
  };
}
