// Lets the Builder agent read and change this app's own code by committing to
// GitHub. Vercel (or any CI) redeploys on each commit.

const API = "https://api.github.com";

function config() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO;
  const branch = process.env.GITHUB_BRANCH || "main";
  if (!token || !repo) {
    throw new Error(
      "GitHub is not connected. Set GITHUB_TOKEN and GITHUB_REPO in the app's environment variables.",
    );
  }
  return { token, repo, branch };
}

export function githubConfigured() {
  return Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO);
}

async function gh(path: string, init: RequestInit = {}) {
  const { token } = config();
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "brain-app",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return res;
}

function cleanPath(p: string) {
  const parts = p.replace(/\\/g, "/").split("/").filter((s) => s && s !== ".");
  if (parts.some((s) => s === "..")) throw new Error("Path may not contain '..'");
  return parts.join("/");
}

function encodePath(p: string) {
  return p.split("/").map(encodeURIComponent).join("/");
}

export async function listFiles(path = "") {
  const { repo, branch } = config();
  const res = await gh(`/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  if (res.status === 404) throw new Error("Branch or repo not found");
  const data = (await res.json()) as { tree: { path: string; type: string }[] };
  const prefix = cleanPath(path);
  return data.tree
    .filter((t) => t.type === "blob")
    .map((t) => t.path)
    .filter((p) => !prefix || p === prefix || p.startsWith(prefix + "/"))
    .filter((p) => !p.startsWith("node_modules/") && p !== "package-lock.json");
}

async function getFile(path: string) {
  const { repo, branch } = config();
  const res = await gh(`/repos/${repo}/contents/${encodePath(cleanPath(path))}?ref=${encodeURIComponent(branch)}`);
  if (res.status === 404) return null;
  const data = (await res.json()) as { content?: string; sha: string; type: string };
  if (data.type !== "file") throw new Error(`${path} is not a file`);
  return { sha: data.sha, content: Buffer.from(data.content ?? "", "base64").toString("utf8") };
}

export async function readFile(path: string) {
  const file = await getFile(path);
  if (!file) throw new Error(`File not found: ${path}`);
  return file.content;
}

export async function writeFile(path: string, content: string, message: string) {
  const { repo, branch } = config();
  const p = cleanPath(path);
  if (!p) throw new Error("Empty path");
  if (p.startsWith(".env")) throw new Error("Refusing to write env files — set secrets in your host's settings instead.");
  const existing = await getFile(p);
  const res = await gh(`/repos/${repo}/contents/${encodePath(p)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: message || `Update ${p} via Brain builder`,
      content: Buffer.from(content, "utf8").toString("base64"),
      branch,
      ...(existing ? { sha: existing.sha } : {}),
    }),
  });
  if (res.status === 404) throw new Error("Repo or branch not found");
  const data = (await res.json()) as { commit?: { html_url?: string; sha?: string } };
  return { created: !existing, commit: data.commit?.html_url ?? data.commit?.sha ?? "" };
}
