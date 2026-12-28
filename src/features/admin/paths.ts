export const storiesPath = "/admin?view=stories";

export function adminAction(name: string) {
  return `/admin/operations/${name}`;
}
