import type { APIEvent } from "@solidjs/start/server";
import { catalog } from "../../../../../features/catalog/server/repository";

export async function GET({ request, params }: APIEvent) {
  const file = await catalog.media(params.revision, params.language, params.slug, params.name);
  if (!file) return new Response(null, { status: 404 });
  const headers = new Headers({
    "Content-Type": file.type,
    "Content-Length": String(file.size),
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  const range = request.headers.get("range");
  if (range === null) return new Response(file, { headers });
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const start = match?.[1] ? Number(match[1]) : Math.max(0, file.size - Number(match?.[2]));
  const end = match?.[1] && match[2] ? Math.min(Number(match[2]), file.size - 1) : file.size - 1;
  if (!match || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) {
    headers.set("Content-Range", `bytes */${file.size}`);
    headers.delete("Content-Length");
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Length", String(end - start + 1));
  headers.set("Content-Range", `bytes ${start}-${end}/${file.size}`);
  return new Response(file.slice(start, end + 1, file.type), { status: 206, headers });
}
