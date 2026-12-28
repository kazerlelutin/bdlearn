import { For, Show } from "solid-js";
import { Button, ButtonLink, ConfirmDialog, Feedback, Field, Panel } from "../../ui/components";
import { languages } from "@bdlearn/course-engine";
import { adminAction, storiesPath } from "./paths";
import { StoryCards } from "./StoryCards";
import type { AdminPage } from "./server/page";
import "./admin.css";

type Dashboard = Extract<AdminPage, { kind: "dashboard" }>;
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "UTC" });

export function Admin(props: { page: AdminPage; failedLogin: boolean; showStories: boolean }) {
  const dashboard = () => props.page.kind === "dashboard" ? props.page : undefined;
  return (
    <main class="frame admin">
      <header class="admin-heading">
        <h1>Administration</h1>
        <ButtonLink href="/">Voir le catalogue</ButtonLink>
        <Show when={dashboard()}>
          <form method="post" action={adminAction("logout")}><Button type="submit">Se déconnecter</Button></form>
        </Show>
      </header>
      <Show when={props.page.kind === "unconfigured"}><Feedback error>L’administration est désactivée. Configurez les identifiants dans l’environnement du serveur.</Feedback></Show>
      <Show when={props.page.kind === "login"}>
        <Show when={props.failedLogin}><Feedback error>Adresse e-mail ou mot de passe incorrect.</Feedback></Show>
        <form method="post" action={adminAction("login")}>
          <Field label="Adresse e-mail"><input type="email" name="email" autocomplete="username" required /></Field>
          <Field label="Mot de passe"><input type="password" name="password" autocomplete="current-password" required /></Field>
          <Button type="submit">Se connecter</Button>
        </form>
      </Show>
      <Show when={dashboard()}>{(page) => <AdminDashboard page={page()} showStories={props.showStories} />}</Show>
    </main>
  );
}

function AdminDashboard(props: { page: Dashboard; showStories: boolean }) {
  const locked = () => Boolean(props.page.update.pending);
  return (
    <>
      <nav class="actions admin-navigation" aria-label="Navigation de l’administration">
        <ButtonLink href="/admin" aria-current={props.showStories ? "false" : "page"}>Gestion</ButtonLink>
        <ButtonLink href={storiesPath} aria-current={props.showStories ? "page" : "false"}>Histoires</ButtonLink>
      </nav>
      <Show when={props.page.flash}>{(message) => <Feedback error={message().error}>{message().text}</Feedback>}</Show>
      <Show when={locked()}><Feedback>Mise à jour en cours. Rechargez la page après le redémarrage.</Feedback></Show>
      <Show when={props.showStories} fallback={<Management page={props.page} locked={locked()} />}>
        <StoryCards episodes={props.page.episodes} revision={props.page.revision} locked={locked()} />
      </Show>
    </>
  );
}

function Management(props: { page: Dashboard; locked: boolean }) {
  return (
    <>
      <Panel title="Cours">
        <form method="post" action={adminAction("zip")} enctype="multipart/form-data">
          <Field label="Archive ZIP des épisodes"><input type="file" name="file" accept=".zip" required /></Field>
          <label class="check"><input type="checkbox" name="replace" value="yes" /> Remplacer les épisodes qui existent déjà</label>
          <Button type="submit" disabled={props.locked}>Importer le ZIP</Button>
        </form>
        <Show when={props.page.episodes.length}>
          <form method="post" action={adminAction("text")} enctype="multipart/form-data">
            <Field label="Épisode à mettre à jour">
              <select name="episode" required>
                <For each={props.page.episodes}>{(item) => <option value={`${item.language}/${item.slug}`}>{languages[item.language].label} · {item.title}</option>}</For>
              </select>
            </Field>
            <Field label="Fichier texte du cours"><input type="file" name="file" accept=".bd,.txt" required /></Field>
            <Button type="submit" disabled={props.locked}>Mettre à jour le texte</Button>
          </form>
        </Show>
      </Panel>
      <Panel title="Sauvegardes">
        <form method="post" action={adminAction("backup")}><Button type="submit" disabled={props.locked}>Créer une sauvegarde</Button></form>
        <Show when={props.page.backups.length} fallback={<p>Aucune sauvegarde disponible.</p>}>
          <ul class="backups">
            <For each={props.page.backups}>{(backup) => (
              <li>
                <span>{date.format(backup.date)} UTC</span>
                <div class="actions">
                  <a class="button" href={`/admin/backups/${backup.id}`} download="">Télécharger</a>
                  <Show when={!props.locked}>
                    <form id={`restore-${backup.id}`} method="post" action={adminAction("restore-backup")}>
                      <input type="hidden" name="backup" value={backup.id} />
                      <input type="hidden" name="confirm" value="yes" />
                      <ConfirmDialog label="Restaurer" title="Restaurer cette sauvegarde" form={`restore-${backup.id}`}>Le catalogue actuel sera sauvegardé, puis remplacé.</ConfirmDialog>
                    </form>
                    <form id={`delete-${backup.id}`} method="post" action={adminAction("delete-backup")}>
                      <input type="hidden" name="backup" value={backup.id} />
                      <ConfirmDialog label="Supprimer" title="Supprimer cette sauvegarde" form={`delete-${backup.id}`}>Cette sauvegarde sera retirée du volume Docker.</ConfirmDialog>
                    </form>
                  </Show>
                </div>
              </li>
            )}</For>
          </ul>
        </Show>
        <form method="post" action={adminAction("restore")} enctype="multipart/form-data">
          <Field label="Archive de sauvegarde ZIP"><input type="file" name="file" accept=".zip" required /></Field>
          <label class="check"><input type="checkbox" name="confirm" value="yes" required /> Remplacer le catalogue par cette sauvegarde</label>
          <Button type="submit" disabled={props.locked}>Importer la sauvegarde</Button>
        </form>
      </Panel>
      <Panel title="Système">
        <p>Version installée {props.page.version}</p>
        <Show when={props.page.update.failure}>{(failure) => <Feedback error>Échec de la version {failure().version}. {failure().message}</Feedback>}</Show>
        <Show when={props.page.checkMessage}>{(message) => <Feedback>{message()}</Feedback>}</Show>
        <Show when={props.page.latest}>{(release) => (
          <>
            <p>Dernière version publiée {release().version}</p>
            <Show when={release().notes}><details><summary>Notes de version</summary><p class="release-notes">{release().notes}</p></details></Show>
            <Show when={release().newer && props.page.canUpdate && !props.locked}>
              <form id="update-version" method="post" action={adminAction("update")}>
                <input type="hidden" name="version" value={release().version} />
                <ConfirmDialog label="Installer la mise à jour" title="Installer cette version" form="update-version">BDlearn sauvegardera le catalogue puis redémarrera.</ConfirmDialog>
              </form>
            </Show>
          </>
        )}</Show>
        <a class="button" href="/admin?check=1">Vérifier les mises à jour</a>
      </Panel>
    </>
  );
}
