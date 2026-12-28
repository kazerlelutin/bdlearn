import { createAsync, useParams, type RouteDefinition } from "@solidjs/router";
import { HttpStatusCode } from "@solidjs/start";
import { Show } from "solid-js";
import { getEpisode } from "../../../../features/catalog/queries";
import { NotFound, ReadingRoom } from "../../../../features/reader/Reader";
import { tabs } from "../../../../features/reader/paths";

export const route = { preload: ({ params }) => getEpisode(params.language ?? "", params.slug ?? "") } satisfies RouteDefinition;

export default function EpisodeRoute() {
  const params = useParams();
  const data = createAsync(() => getEpisode(params.language ?? "", params.slug ?? ""), { deferStream: true });
  const tab = () => tabs.find((entry) => entry.id === (params.tab ?? "bd"))?.id;
  return (
    <Show when={data() && tab()} fallback={<Show when={data() !== undefined}><HttpStatusCode code={404} /><NotFound /></Show>}>
      <ReadingRoom episode={data()!.episode} equivalents={data()!.equivalents} previews={data()!.previews} tab={tab()!} />
    </Show>
  );
}
