import { randomBytes, timingSafeEqual, createHash } from "node:crypto";

type Flash = { text: string; error?: boolean };
export type AdminSession = { expires: number; flash?: Flash };

const cookieName = "bdlearn-admin";
const duration = 8 * 60 * 60;
const sessions = new Map<string, AdminSession>();
const attempts = new Map<string, { count: number; until: number }>();

export function configured() {
  return Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);
}

function hash(value: string) {
  return createHash("sha256").update(value).digest();
}

export function sameOrigin(request: Request) {
  const requestOrigin = new URL(process.env.PUBLIC_URL ?? request.url).origin;
  return request.headers.get("origin") === requestOrigin;
}

function readIdentifier(request: Request) {
  const value = request.headers.get("cookie")?.split(/;\s*/).find((part) => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? hash(value).toString("hex") : undefined;
}

export function sessionFor(request: Request): AdminSession | undefined {
  if (!configured()) return;
  const identifier = readIdentifier(request);
  if (!identifier) return;
  const session = sessions.get(identifier);
  if (session && session.expires > Date.now()) return session;
  sessions.delete(identifier);
}

function cookie(request: Request, identifier: string, age: number) {
  const secure = new URL(process.env.PUBLIC_URL ?? request.url).protocol === "https:";
  return `${cookieName}=${identifier}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function logout(request: Request) {
  const identifier = readIdentifier(request);
  if (identifier) sessions.delete(identifier);
  return cookie(request, "", 0);
}

export function login(request: Request, address: string | undefined, email: string, password: string) {
  const now = Date.now();
  for (const [key, count] of attempts) if (now >= count.until) attempts.delete(key);
  for (const [key, session] of sessions) if (now >= session.expires) sessions.delete(key);
  const key = address ?? "local";
  const counter = attempts.get(key) ?? { count: 0, until: now + 60_000 };
  if (counter.count >= 8) return { limited: true } as const;
  counter.count += 1;
  attempts.set(key, counter);
  const sameEmail = timingSafeEqual(hash(email.trim().toLowerCase()), hash((process.env.ADMIN_EMAIL ?? "").trim().toLowerCase()));
  const samePassword = timingSafeEqual(hash(password), hash(process.env.ADMIN_PASSWORD ?? ""));
  if (!configured() || !sameEmail || !samePassword) return {};
  attempts.delete(key);
  logout(request);
  const token = randomBytes(32).toString("hex");
  sessions.set(hash(token).toString("hex"), { expires: now + duration * 1000 });
  return { cookie: cookie(request, token, duration) };
}
