const SAFE_NEXT = /^\/(?![\/\\])[^\s\\]*$/;

export const RULETUNE_ORIGIN = "https://ruletune.vercel.app";
const RULETUNE_HOST = new URL(RULETUNE_ORIGIN).hostname;
const PREVIEW_SUFFIX =
  /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/;

function normalizedHost(hostname: string) {
  return hostname.trim().toLowerCase().replace(/\.$/, "");
}

function isLocalHost(hostname: string) {
  const host = normalizedHost(hostname);
  return host === "localhost" || host === "127.0.0.1";
}

function isPublicAppHost(hostname: string) {
  const host = normalizedHost(hostname);
  if (host === RULETUNE_HOST) return true;
  const suffix = normalizedHost(
    process.env.NEXT_PUBLIC_PREVIEW_HOST_SUFFIX ?? "",
  );
  if (!PREVIEW_SUFFIX.test(suffix) || !host.endsWith(`-${suffix}`))
    return false;

  const prefix = host.slice(0, -suffix.length - 1);
  return /^[a-z0-9-]+$/.test(prefix);
}

function isAllowedAppHost(hostname: string) {
  return isLocalHost(hostname) || isPublicAppHost(hostname);
}

function parseHostHeader(raw: string | null) {
  if (!raw) return null;
  const first = raw.split(",")[0]?.trim() ?? "";
  if (!first || /[\s/@\\]/.test(first) || first.includes("://")) return null;
  let url: URL;
  try {
    url = new URL(`http://${first}`);
  } catch {
    return null;
  }
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    return null;
  }
  return { hostname: url.hostname, host: url.host };
}

function originFor(
  parsed: { hostname: string; host: string },
  protoHeader: string | null,
) {
  const local =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  const forwarded = protoHeader?.split(",")[0]?.trim().toLowerCase();
  const scheme = local && forwarded === "http" ? "http" : "https";
  return `${scheme}://${parsed.host}`;
}

export function allowedRequestOrigin(request: {
  url: string;
  headers: { get(name: string): string | null };
}) {
  const proto = request.headers.get("x-forwarded-proto");
  for (const name of ["x-forwarded-host", "host"]) {
    const parsed = parseHostHeader(request.headers.get(name));
    if (parsed && isPublicAppHost(parsed.hostname)) {
      return originFor(parsed, proto);
    }
  }
  try {
    const url = new URL(request.url);
    if (isAllowedAppHost(url.hostname)) {
      const local =
        url.hostname === "localhost" || url.hostname === "127.0.0.1";
      const scheme = local ? url.protocol.replace(/:$/, "") : "https";
      return `${scheme}://${url.host}`;
    }
  } catch {
    // 잘못된 URL이면 운영 주소로 되돌린다.
  }
  return RULETUNE_ORIGIN;
}

export function browserAuthOrigin(origin: string) {
  try {
    const url = new URL(origin);
    if (!isAllowedAppHost(url.hostname)) return RULETUNE_ORIGIN;
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    const scheme = local ? url.protocol.replace(/:$/, "") : "https";
    return `${scheme}://${url.host}`;
  } catch {
    return RULETUNE_ORIGIN;
  }
}

export function safeNextPath(next: string | null | undefined): string {
  if (!next) return "/compare";
  if (!SAFE_NEXT.test(next)) return "/compare";
  try {
    const decoded = decodeURIComponent(next);
    if (!SAFE_NEXT.test(decoded)) return "/compare";
  } catch {
    return "/compare";
  }
  try {
    if (new URL(next, "https://x.local").origin !== "https://x.local") {
      return "/compare";
    }
  } catch {
    return "/compare";
  }
  return next;
}
