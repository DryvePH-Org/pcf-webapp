// Minimal Google Drive client using the standard fetch API.
// It signs in with a refresh token the owner granted once (scope drive.file:
// the app can only see files and folders it created itself) and files uploads
// under "Petty Cash Vouchers / <fund> / <year-month>".

// The addresses can be pointed at a stand-in in tests; in use they are Google's.
const TOKEN_URL = () => process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token";
const API_BASE = () => process.env.GOOGLE_API_BASE || "https://www.googleapis.com";
const FILES_URL = () => `${API_BASE()}/drive/v3/files`;
const UPLOAD_URL = () => `${API_BASE()}/upload/drive/v3/files`;
const FOLDER_MIME = "application/vnd.google-apps.folder";
const ROOT_FOLDER = "Petty Cash Vouchers";

function oauthConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REFRESH_TOKEN,
  );
}

export function driveConfigured() {
  return oauthConfigured();
}

let cachedToken: { value: string; expiresAt: number } | null = null;
const folderCache = new Map<string, string>();

export function resetDriveCache() {
  cachedToken = null;
  folderCache.clear();
}

async function accessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }
  const response = await fetch(TOKEN_URL(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN ?? "",
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Google sign-in failed (${response.status})`);
  }
  const body = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    value: body.access_token,
    expiresAt: Date.now() + body.expires_in * 1000,
  };
  return cachedToken.value;
}

// Names become Drive folder/file names and go into search queries.
export function driveSafeName(name: string) {
  return name
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "untitled";
}

function queryString(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function driveFetch(url: string, token: string, init: RequestInit = {}) {
  return fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
}

async function findOrCreateFolder(token: string, name: string, parentId: string | null) {
  const key = `${parentId ?? "root"}/${name}`;
  const cached = folderCache.get(key);
  if (cached) return cached;

  const q = [
    `name = '${queryString(name)}'`,
    `mimeType = '${FOLDER_MIME}'`,
    "trashed = false",
    parentId ? `'${parentId}' in parents` : "'root' in parents",
  ].join(" and ");
  const search = await driveFetch(
    `${FILES_URL()}?${new URLSearchParams({ q, fields: "files(id)", pageSize: "1" })}`,
    token,
  );
  if (!search.ok) throw new Error(`Drive folder lookup failed (${search.status})`);
  const found = ((await search.json()) as { files?: { id: string }[] }).files?.[0];
  if (found) {
    folderCache.set(key, found.id);
    return found.id;
  }

  const created = await driveFetch(`${FILES_URL()}?fields=id`, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      mimeType: FOLDER_MIME,
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!created.ok) throw new Error(`Drive folder creation failed (${created.status})`);
  const id = ((await created.json()) as { id: string }).id;
  folderCache.set(key, id);
  return id;
}

type UploadInput = {
  // the top folder; vouchers use the default
  root?: string;
  // leave a file of the same name in the same folder alone (a second run copies nothing twice)
  skipIfExists?: boolean;
  folders: string[];
  fileName: string;
  mimeType: string;
  bytes: ArrayBuffer;
};

export async function uploadToDrive(input: UploadInput): Promise<{ id: string; url: string; existed?: boolean }> {
  const token = await accessToken();

  let parent: string | null = null;
  for (const name of [input.root ?? ROOT_FOLDER, ...input.folders.map(driveSafeName)]) {
    parent = await findOrCreateFolder(token, name, parent);
  }

  if (input.skipIfExists && parent) {
    const q = [`name = '${queryString(driveSafeName(input.fileName))}'`, "trashed = false", `'${parent}' in parents`].join(" and ");
    const search = await driveFetch(`${FILES_URL()}?${new URLSearchParams({ q, fields: "files(id,webViewLink)", pageSize: "1" })}`, token);
    if (!search.ok) throw new Error(`Drive file lookup failed (${search.status})`);
    const found = ((await search.json()) as { files?: { id: string; webViewLink?: string }[] }).files?.[0];
    if (found) return { id: found.id, url: found.webViewLink ?? `https://drive.google.com/file/d/${found.id}/view`, existed: true };
  }

  const boundary = `pcf-${crypto.randomUUID()}`;
  const metadata = JSON.stringify({
    name: driveSafeName(input.fileName),
    parents: parent ? [parent] : undefined,
  });
  const encoder = new TextEncoder();
  const head = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${input.mimeType}\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + input.bytes.byteLength + tail.length);
  body.set(head, 0);
  body.set(new Uint8Array(input.bytes), head.length);
  body.set(tail, head.length + input.bytes.byteLength);

  const response = await driveFetch(
    `${UPLOAD_URL()}?uploadType=multipart&fields=id,webViewLink`,
    token,
    {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  if (!response.ok) throw new Error(`Drive upload failed (${response.status})`);
  const file = (await response.json()) as { id: string; webViewLink?: string };
  return {
    id: file.id,
    url: file.webViewLink ?? `https://drive.google.com/file/d/${file.id}/view`,
  };
}
