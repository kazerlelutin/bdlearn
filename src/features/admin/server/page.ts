import { version } from "../../../../package.json";
import { compareVersions, readUpdateState } from "../../../../launcher/state";
import { catalog } from "../../catalog/server/repository";
import { configured, sessionFor } from "./auth";
import { courseAdmin, purgeUnusedRevisions } from "./courses";
import { releaseSource } from "./releases";
import { UserError } from "./archives";

export async function adminPage(request: Request, check: boolean) {
  if (!configured()) return { kind: "unconfigured" } as const;
  const session = sessionFor(request);
  if (!session) return { kind: "login" } as const;
  const [current, backups, update] = await Promise.all([catalog.current(), courseAdmin.listBackups(), readUpdateState(catalog.data)]);
  const episodes = current.episodes.map(({ language, slug, title, cover, previews }) =>
    ({ language, slug, title, cover: previews[cover] ?? cover }));
  const flash = session.flash;
  delete session.flash;
  let latest: { version: string; notes: string; newer: boolean } | undefined;
  let checkMessage: string | undefined;
  if (check) {
    try {
      const release = await releaseSource.latest();
      if (release) latest = { version: release.version, notes: release.notes, newer: compareVersions(release.version, version) > 0 };
      else checkMessage = "Aucune version publiée.";
    } catch (error) {
      checkMessage = error instanceof UserError ? error.message : "GitHub est momentanément indisponible.";
    }
  }
  void purgeUnusedRevisions(catalog).catch((error) => console.error("Nettoyage des révisions", error));
  return { kind: "dashboard", episodes, revision: current.state.current, backups, update, flash, latest, checkMessage, version, canUpdate: process.env.BDLEARN_LAUNCHER === "1" } as const;
}

export type AdminPage = Awaited<ReturnType<typeof adminPage>>;
