import { createAsync, useSearchParams, type RouteDefinition } from "@solidjs/router";
import { Show } from "solid-js";
import { HttpStatusCode } from "@solidjs/start";
import { Admin } from "../../features/admin/Admin";
import { getAdmin } from "../../features/admin/queries";

export const route = { preload: ({ location }) => getAdmin(location.query.check === "1") } satisfies RouteDefinition;

export default function Administration() {
  const [search] = useSearchParams();
  const page = createAsync(() => getAdmin(search.check === "1"));
  return <Show when={page()}>{(data) => (
    <>
      <Show when={data().kind === "unconfigured"}><HttpStatusCode code={503} /></Show>
      <Admin page={data()} failedLogin={search.login === "invalid"} showStories={search.view === "stories"} />
    </>
  )}</Show>;
}
