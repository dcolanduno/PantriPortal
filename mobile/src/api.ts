import * as SecureStore from "expo-secure-store";
export const ORIGIN = "https://www.pantriportal.com";
const KEY = "pantriportal.session.v1";
export type User = {
  name: string;
  csrf: string;
  permissions: string[];
  home_role: string;
  home_name?: string;
  join_code?: string;
};
type Session = { token: string; csrf: string };
let session: Session | null = null;
let expired = () => {};
let epoch = 0;
export function onExpired(fn: () => void) {
  expired = fn;
}
export async function restore() {
  const saved = await SecureStore.getItemAsync(KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (
        typeof parsed?.token !== "string" ||
        typeof parsed?.csrf !== "string" ||
        !parsed.token ||
        !parsed.csrf
      )
        throw new Error("Invalid session");
      session = parsed;
    } catch {
      await clearSession();
    }
  }
}
export async function clearSession() {
  epoch++;
  session = null;
  await SecureStore.deleteItemAsync(KEY);
}
export async function request<T = any>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  if (!path.startsWith("/api/") || path.includes("..") || path.includes("://"))
    throw new Error("Invalid API route.");
  const generation = epoch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(ORIGIN + path, {
      method,
      signal: controller.signal,
      credentials: "omit",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        ...(session
          ? {
              Authorization: "Bearer " + session.token,
              "X-CSRF-Token": session.csrf,
            }
          : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    if (generation !== epoch)
      throw new Error("Account changed. Open this screen again.");
    if (
      response.status === 401 &&
      session &&
      !path.startsWith("/api/mobile/login")
    ) {
      await clearSession();
      expired();
    }
    if (!response.ok)
      throw new Error(data.error || "The request could not be completed.");
    return data as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError")
      throw new Error(
        "Connection timed out. Check your connection and refresh before retrying a save.",
      );
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
export async function signIn(
  name: string,
  password: string,
  register: boolean,
  join_code: string,
  email = "",
) {
  const data = await request(
    "/api/mobile/" + (register ? "register" : "login"),
    "POST",
    { name, password, join_code, ...(register ? { email } : {}) },
  );
  if (data.pending) throw new Error(data.message);
  if (!data.session_token || !data.csrf)
    throw new Error(
      "This server needs the native mobile release before you can sign in.",
    );
  session = { token: data.session_token, csrf: data.csrf };
  try {
    await SecureStore.setItemAsync(KEY, JSON.stringify(session), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch (e) {
    session = null;
    throw e;
  }
  return request<User>("/api/me");
}
export async function signOut() {
  // Do not silently leave a live server session behind if revocation fails.
  await request("/api/logout", "POST", {});
  await clearSession();
}
export function photoSource(path: string) {
  if (path.startsWith("/media/"))
    return {
      uri: ORIGIN + path,
      headers: (session
        ? { Authorization: "Bearer " + session.token }
        : {}) as Record<string, string>,
    };
  if (path.startsWith("/web-assets/")) return { uri: ORIGIN + path };
  if (path.startsWith("https://")) return { uri: path };
  return undefined;
}
