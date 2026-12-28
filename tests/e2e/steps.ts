import { expect } from "@playwright/test";
import { createBdd, test } from "playwright-bdd";
import AxeBuilder from "@axe-core/playwright";
import { readFile, readdir } from "node:fs/promises";
import { ZipFile } from "yazl";
import type { Locator, Page } from "@playwright/test";

const { Given, When, Then } = createBdd(test);
const episode = "/bd/ja/encore-une-tasse";
const seed = "course/ja/encore-une-tasse";
const initialBackups = new WeakMap<Page, string>();

async function accessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations).toEqual([]);
}

async function importedText(title: string) {
  const source = await readFile(`${seed}/episode.bd`, "utf8");
  return source.replace(/^# .+/m, `# ${title}`).replace(/^texte: (.+)$/gm, "$& です");
}

async function makeZip(title: string) {
  const zip = new ZipFile();
  for (const name of await readdir(seed)) {
    const path = `course/ja/episode-test/${name}`;
    if (name === "episode.bd") {
      zip.addBuffer(Buffer.from(await importedText(title)), path);
    } else {
      zip.addFile(`${seed}/${name}`, path);
    }
  }
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function importCourse(page: Page, name: string, buffer: Buffer) {
  const mimeType = name.endsWith(".zip") ? "application/zip" : "text/plain";
  await page.getByLabel(/^Fichier de cours/).setInputFiles({ name, mimeType, buffer });
  await page.getByRole("button", { name: "Importer le cours" }).click();
}

Given("le catalogue", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Épisodes" })).toBeVisible();
  await accessible(page);
});
When("je filtre le catalogue en japonais", async ({ page }) => {
  await page.getByRole("button", { name: "Toutes les langues" }).click();
  await expect(page.getByRole("navigation", { name: "Langues" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Toutes les langues" })).toBeFocused();
  await page.getByRole("button", { name: "Toutes les langues" }).click();
  await page.getByRole("navigation", { name: "Langues" }).getByRole("link", { name: /Japonais/ }).click();
  await expect(page).toHaveURL(/lang=ja/);
});
When("j’ouvre l’épisode japonais", async ({ page }) => {
  await page.getByRole("link", { name: /Encore une tasse/ }).click();
  await expect(page).toHaveURL(new RegExp(`${episode}$`));
});
Then("le lecteur affiche les cases", async ({ page }) => {
  await expect(page.getByRole("tabpanel").getByRole("figure")).toHaveCount(4);
  const audio = await page.evaluate(async () => {
    const url = new URL("mot-boire.mp3", document.querySelector<HTMLImageElement>(".panel-image")!.src);
    const result = await fetch(url, { headers: { Range: "bytes=0-23" } });
    return { status: result.status, length: (await result.arrayBuffer()).byteLength, mime: result.headers.get("content-type") };
  });
  expect(audio).toEqual({ status: 206, length: 24, mime: "audio/mpeg" });
});
Then("les écrans du catalogue et du lecteur passent axe", async ({ page }) => {
  await accessible(page);
  await page.getByRole("tab", { name: "Grammaire" }).click();
  await accessible(page);
  await page.getByRole("tab", { name: "Vocabulaire" }).click();
  await accessible(page);
  await page.getByRole("tab", { name: "BD", exact: true }).click();
});
When("j’ouvre la grammaire au clavier et je suis une référence", async ({ page }) => {
  await page.getByRole("tab", { name: "BD", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Grammaire" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Grammaire" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("link", { name: /^Voir la réplique/ }).first().click();
});
Then("la réplique ciblée reçoit le focus", async ({ page }) => {
  const target = new URL(page.url()).searchParams.get("replique");
  expect(target).toBeTruthy();
  await expect(page.locator(`#replique-${target}`)).toBeFocused();
});
When("j’ouvre l’ancien lien vers le vocabulaire japonais", async ({ page }) => {
  await page.goto(`/#${episode}/vocabulaire`);
});
Then("l’adresse canonique du vocabulaire est ouverte", async ({ page }) => {
  await expect(page).toHaveURL(new RegExp(`${episode}/vocabulaire$`));
  await expect(page.getByRole("tab", { name: "Vocabulaire" })).toHaveAttribute("aria-selected", "true");
});
Given("l’écran de connexion", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible();
  await accessible(page);
  const request = await page.request.post("/admin/operations/backup", { maxRedirects: 0 });
  expect(request.status()).toBe(403);
  const guest = await page.request.post("/admin/operations/backup", {
    headers: { Origin: new URL(page.url()).origin }, maxRedirects: 0,
  });
  expect(guest.status()).toBe(303);
});
When("je me connecte à l’administration", async ({ page }) => {
  await page.getByLabel("Adresse e-mail").fill("admin@example.test");
  await page.getByLabel("Mot de passe").fill(process.env.BDLEARN_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Sauvegardes" })).toBeVisible();
});
Then("les écrans de connexion et d’administration passent axe", async ({ page }) => {
  await accessible(page);
});
When("je sauvegarde le catalogue", async ({ page }) => {
  await page.setViewportSize({ width: 504, height: 844 });
  await page.getByRole("button", { name: "Créer une sauvegarde" }).click();
  await expect(page.getByText("Sauvegarde créée.")).toBeVisible();
  const row = page.locator(".backups > li").first();
  const link = row.getByRole("link", { name: "Télécharger" });
  const buttons = [link, row.getByRole("button", { name: "Restaurer" }), row.getByRole("button", { name: "Supprimer" })];
  const tops = await Promise.all(buttons.map((button) => button.evaluate((element) => element.getBoundingClientRect().top)));
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);

  const href = await link.getAttribute("href");
  expect(href).toBeTruthy();
  initialBackups.set(page, href!);
  const getting = page.waitForEvent("download");
  await link.click();
  const download = await getting;
  await expect(download.suggestedFilename()).toMatch(/^bdlearn-.*\.zip$/);
});
When("j’importe un ZIP avec un nouvel épisode", async ({ page }) => {
  await importCourse(page, "episode.zip", await makeZip("Épisode importé"));
  await expect(page.getByText("1 épisode ajouté.")).toBeVisible();
});
Then("le catalogue contient le nouvel épisode", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Épisode importé" })).toBeVisible();
});
When("je soumets un texte qui référence une image absente", async ({ page }) => {
  await page.goto("/admin");
  const content = (await importedText("Épisode importé"))
    .replace(/^! cover: .+$/m, "! cover: introuvable.webp");
  await importCourse(page, "episode.bd", Buffer.from(content));
  await expect(page.getByRole("alert")).toContainText("Fichier introuvable : introuvable.webp");
});
When("je réimporte le même épisode en ZIP avec un autre titre", async ({ page }) => {
  await page.goto("/admin");
  await importCourse(page, "episode.zip", await makeZip("Épisode réimporté"));
  await expect(page.getByText("1 épisode mis à jour. Une sauvegarde du catalogue a été créée.")).toBeVisible();
});
Then("l’épisode existant affiche le titre du ZIP", async ({ page }) => {
  await page.goto("/bd/ja/episode-test");
  await expect(page.getByRole("heading", { name: /Épisode réimporté/ })).toBeVisible();
});
When("je modifie le texte du nouvel épisode", async ({ page }) => {
  await page.goto("/admin");
  await importCourse(page, "episode.txt", Buffer.from(await importedText("Épisode modifié")));
  await expect(page.getByText(/1 épisode mis à jour/)).toContainText("« Épisode modifié » · Japonais");
});
Then("le catalogue affiche son nouveau titre et garde ses médias", async ({ page }) => {
  await page.goto("/bd/ja/episode-test");
  await expect(page.getByRole("heading", { name: /Épisode modifié/ })).toBeVisible();
  const img = page.getByRole("figure").first().getByRole("img");
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
});
async function restoreBackup(page: Page, button: Locator) {
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Restaurer cette sauvegarde" });
  await expect(dialog.getByRole("button", { name: "Annuler" })).toBeFocused();
  await accessible(page);
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await button.click();
  await dialog.getByRole("button", { name: "Confirmer" }).click();
  await expect(page.getByText("Catalogue restauré. L’état précédent a été sauvegardé.")).toBeVisible();
}
When("je restaure la sauvegarde initiale", async ({ page }) => {
  await page.goto("/admin");
  const item = page.getByRole("listitem").filter({ has: page.locator(`a[href="${initialBackups.get(page)}"]`) });
  await restoreBackup(page, item.getByRole("button", { name: "Restaurer" }));
});
When("je restaure la sauvegarde", async ({ page }) => {
  await page.goto("/admin");
  await restoreBackup(page, page.getByRole("button", { name: "Restaurer" }).first());
});
Then("le nouvel épisode disparaît du catalogue", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Épisode modifié" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Encore une tasse" })).toHaveCount(5);
});

async function openStories(page: Page) {
  await page.goto("/admin");
  const nav = page.getByRole("navigation", { name: "Navigation de l’administration" });
  const tab = nav.getByRole("link", { name: "Histoires" });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
  return page.getByRole("region", { name: "Histoires" });
}

Then("l’onglet Histoires affiche une carte par histoire", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const stories = await openStories(page);
  await expect(stories.getByRole("article")).toHaveCount(2);
  const firstStory = stories.getByRole("article", { name: "Encore une tasse" });
  await expect(firstStory).toContainText("Japonais");
  const importedStory = stories.getByRole("article", { name: "Épisode importé" });
  await expect(importedStory.getByRole("link", { name: "Épisode importé" })).toHaveAttribute("href", "/bd/ja/episode-test");
  await expect.poll(() => importedStory.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await accessible(page);
});

async function openStoryDeletion(page: Page) {
  const stories = await openStories(page);
  const card = stories.getByRole("article", { name: "Encore une tasse" });
  await card.getByRole("button", { name: "Supprimer Encore une tasse" }).click();
  return card.getByRole("dialog", { name: "Supprimer « Encore une tasse »" });
}

When("j’annule la suppression de l’histoire", async ({ page }) => {
  const dialog = await openStoryDeletion(page);
  await expect(dialog.getByRole("button", { name: "Annuler" })).toBeFocused();
  await accessible(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Supprimer Encore une tasse" })).toBeFocused();
});

Then("les cinq versions de l’histoire sont dans le catalogue", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Encore une tasse", exact: true })).toHaveCount(5);
});

When("je confirme la suppression de l’histoire", async ({ page }) => {
  const cover = await page.getByRole("link", { name: /Encore une tasse/ }).first().locator("img").getAttribute("src");
  expect(cover).toBeTruthy();
  const dialog = await openStoryDeletion(page);
  await expect(dialog).toContainText("Japonais");
  await expect(dialog).toContainText("Coréen");
  await dialog.getByRole("button", { name: "Confirmer" }).click();
  await expect(page).toHaveURL(/\/admin\?view=stories$/);
  await expect(page.getByRole("status").filter({ hasText: "a été supprimée" })).toContainText("Une sauvegarde du catalogue a été créée.");
  await expect(page.getByRole("region", { name: "Histoires" })).toContainText("Aucune histoire dans le catalogue.");
  expect((await page.request.get(cover!)).status()).toBe(404);
});

Then("le catalogue est vide et les anciennes pages répondent 404", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Aucun épisode disponible.")).toBeVisible();
  for (const language of ["ja", "ko", "th", "zh-CN", "zh-TW"]) {
    expect((await page.request.get(`/bd/${language}/encore-une-tasse`)).status()).toBe(404);
  }
});
