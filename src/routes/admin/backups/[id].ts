import type { APIEvent } from "@solidjs/start/server";
import { sessionFor } from "../../../features/admin/server/auth";
import { courseAdmin } from "../../../features/admin/server/courses";
import { UserError } from "../../../features/admin/server/archives";

export async function GET({ request, params }: APIEvent) {
  if (!sessionFor(request)) return new Response(null, { status: 401 });
  const headers = {
    "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="bdlearn-${params.id}.zip"`,
    "X-Content-Type-Options": "nosniff",
  };
  try {
    const file = courseAdmin.backupFile(params.id);
    if (await file.exists()) return new Response(file, { headers });
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
  }
  return new Response(null, { status: 404 });
}
