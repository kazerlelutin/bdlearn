import type { APIEvent } from "@solidjs/start/server";
import { languages } from "@bdlearn/course-engine";
import { storiesPath } from "../paths";
import { UserError } from "./archives";
import { backupLimit, formOverhead, uploadLimit } from "./limits";
import { courseAdmin } from "./courses";
import { configured, login, logout, sameOrigin, sessionFor } from "./auth";
import { prepareUpdate, restartForUpdate } from "./releases";

function go(url = "/admin", cookie?: string) {
  const headers = new Headers({ Location: url, "Cache-Control": "no-store" });
  if (cookie) headers.set("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

function upload(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new UserError("Sélectionnez un fichier.");
  return file;
}

function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

async function parseForm(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new UserError("Le fichier dépasse la limite autorisée.");
  let length = 0;
  let oversized = false;
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      length += chunk.byteLength;
      if (length > limit) {
        oversized = true;
        controller.error(new UserError("Le fichier dépasse la limite autorisée."));
      } else {
        controller.enqueue(chunk);
      }
    },
  }));
  try {
    return await new Response(body, { headers: { "Content-Type": request.headers.get("content-type") ?? "" } }).formData();
  } catch {
    throw new UserError(oversized ? "Le fichier dépasse la limite autorisée." : "Formulaire invalide.");
  }
}

const limits: Record<string, number> = {
  import: uploadLimit + formOverhead,
  restore: backupLimit + formOverhead,
};

export async function administer({ request, params, clientAddress }: APIEvent) {
  if (!configured()) return new Response(null, { status: 404 });
  if (!sameOrigin(request)) return new Response("Origine refusée.", { status: 403 });
  const action = params.action;
  if (action === "login") {
    try {
      const form = await parseForm(request, 4096);
      const result = login(request, clientAddress, field(form, "email"), field(form, "password"));
      if (result.limited) return new Response("Trop de tentatives. Réessayez dans une minute.", { status: 429, headers: { "Retry-After": "60" } });
      return result.cookie ? go("/admin", result.cookie) : go("/admin?login=invalid");
    } catch (error) {
      if (!(error instanceof UserError)) console.error(error);
      return go("/admin?login=invalid");
    }
  }

  const session = sessionFor(request);
  if (!session) return go("/admin");
  if (action === "logout") return go("/admin", logout(request));

  try {
    const form = await parseForm(request, Object.hasOwn(limits, action) ? limits[action] : 4096);
    switch (action) {
      case "import": {
        const { added, updated, episode } = await courseAdmin.importFile(upload(form));
        const messages = [];
        if (added) messages.push(added === 1 ? "1 épisode ajouté." : `${added} épisodes ajoutés.`);
        if (updated) {
          messages.push(updated === 1 ? "1 épisode mis à jour." : `${updated} épisodes mis à jour.`);
          if (episode) messages.push(`« ${episode.title} » · ${languages[episode.language].label}.`);
          messages.push("Une sauvegarde du catalogue a été créée.");
        }
        session.flash = { text: messages.join(" ") };
        break;
      }
      case "delete-story": {
        if (field(form, "confirm") !== "yes") throw new UserError("Confirmez la suppression de l’histoire.");
        const title = await courseAdmin.deleteStory(field(form, "slug"), field(form, "revision"));
        session.flash = { text: `« ${title} » a été supprimée. Une sauvegarde du catalogue a été créée.` };
        break;
      }
      case "backup":
        await courseAdmin.createBackup();
        session.flash = { text: "Sauvegarde créée." };
        break;
      case "restore":
      case "restore-backup": {
        if (field(form, "confirm") !== "yes") throw new UserError("Confirmez le remplacement du catalogue.");
        if (action === "restore") {
          await courseAdmin.restore(upload(form));
        } else {
          const saved = courseAdmin.backupFile(field(form, "backup"));
          if (!(await saved.exists())) throw new UserError("Sauvegarde inconnue.");
          await courseAdmin.restore(saved);
        }
        session.flash = { text: "Catalogue restauré. L’état précédent a été sauvegardé." };
        break;
      }
      case "delete-backup":
        await courseAdmin.deleteBackup(field(form, "backup"));
        session.flash = { text: "Sauvegarde supprimée." };
        break;
      case "update":
        await prepareUpdate(field(form, "version"));
        session.flash = { text: "Mise à jour préparée. Reconnectez-vous après le redémarrage." };
        restartForUpdate();
        break;
      default:
        return new Response(null, { status: 404 });
    }
  } catch (error) {
    if (!(error instanceof UserError)) console.error(`Action admin ${action}`, error);
    session.flash = { text: error instanceof UserError ? error.message : "L’opération a échoué. Consultez le journal du serveur.", error: true };
  }
  return go(action === "delete-story" ? storiesPath : "/admin");
}
