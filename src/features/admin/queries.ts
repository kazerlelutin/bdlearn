import { query } from "@solidjs/router";

export const getAdmin = query(async (check: boolean) => {
  "use server";
  const { getRequestEvent } = await import("solid-js/web");
  const { adminPage } = await import("./server/page");
  const event = getRequestEvent()!;
  event.response.headers.set("Cache-Control", "no-store");
  return adminPage(event.request, check);
}, "admin");
