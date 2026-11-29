/** Health probe failure code for an error raised by a socket or TLS layer. */
export function probeErrorCode(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : "";
  switch (code) {
    case "ECONNREFUSED":
      return "refused";
    case "ECONNRESET":
    case "EPIPE":
    case "ECONNABORTED":
      return "reset";
    case "ETIMEDOUT":
      return "timeout";
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return "dns";
  }
  if (/^ERR_(TLS|SSL)|CERT|^UNABLE_TO_VERIFY|SELF_SIGNED/.test(code)) return "tls";
  return "other";
}
