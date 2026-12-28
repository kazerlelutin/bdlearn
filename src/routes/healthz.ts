import { catalog } from "../features/catalog/server/repository";
import { version } from "../../package.json";

export async function GET() {
  try {
    await catalog.current();
    return Response.json({ version }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Catalogue indisponible", error);
    return Response.json({ error: "Catalogue indisponible" }, { status: 503 });
  }
}
