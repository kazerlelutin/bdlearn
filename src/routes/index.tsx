import { createAsync, type RouteDefinition } from "@solidjs/router";
import { Catalogue } from "../features/catalog/Catalogue";
import { getCatalogue } from "../features/catalog/queries";

export const route = { preload: () => getCatalogue() } satisfies RouteDefinition;

export default function Home() {
  const episodes = createAsync(() => getCatalogue(), { deferStream: true });
  return <Catalogue episodes={episodes() ?? []} />;
}
