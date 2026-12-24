import dns from "node:dns";
import net from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { stripHtml } from "./grants-gov";

export function isPrivateAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) {
    const [a, b] = address.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (family === 6) {
    const lower = address.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return lower === "::" || lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb") || lower.startsWith("ff");
  }
  return true;
}

export function parsePublicHttpsUrl(raw: string): URL | null {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  if (url.port && url.port !== "443") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".") && !net.isIP(host.replace(/^\[|\]$/g, ""))) return null;
  const literal = host.replace(/^\[|\]$/g, "");
  if (net.isIP(literal) && isPrivateAddress(literal)) return null;
  return url;
}

// Resolution happens inside the connection, so the address that was checked is the address that is used.
const guardedAgent = new Agent({
  connect: {
    lookup: (hostname, options, callback) => {
      dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
        if (error) return callback(error, "", 4);
        const list = Array.isArray(addresses) ? addresses : [];
        if (!list.length || list.some((entry) => isPrivateAddress(entry.address))) return callback(new Error("Blocked non-public address"), "", 4);
        if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: unknown) => void)(null, list);
        return callback(null, list[0].address, list[0].family);
      });
    },
  },
});

export type PageFetcher = (url: string) => Promise<{ finalUrl: string; text: string; title: string } | null>;

const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;

export async function fetchPageText(raw: string, fetchImpl: typeof undiciFetch = undiciFetch): Promise<{ finalUrl: string; text: string; title: string } | null> {
  let url = parsePublicHttpsUrl(raw);
  for (let hop = 0; url && hop <= MAX_REDIRECTS; hop += 1) {
    let response;
    try {
      response = await fetchImpl(url.toString(), { redirect: "manual", dispatcher: guardedAgent, headers: { accept: "text/html,text/plain", "user-agent": "KonnectGrantBot/1.0 (eligibility verification)" }, signal: AbortSignal.timeout(10_000) });
    } catch { return null; }
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      url = next ? parsePublicHttpsUrl(new URL(next, url).toString()) : null;
      continue;
    }
    if (!response.ok) return null;
    const type = response.headers.get("content-type") ?? "";
    if (!/text\/(html|plain)|application\/xhtml/i.test(type)) return null;
    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); break; }
      chunks.push(value);
    }
    const html = new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
    const title = stripHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").slice(0, 200);
    const body = html.replace(/<(script|style|noscript|nav|footer|header|svg)[\s\S]*?<\/\1>/gi, " ");
    return { finalUrl: url.toString(), text: stripHtml(body).slice(0, 60_000), title };
  }
  return null;
}
