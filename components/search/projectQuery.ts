export function getProjectQuery(query: string) {
  const value = query.trim();
  const host = value
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/, 1)[0];

  if (host === "github.com") {
    return { field: "main_github", label: "GitHub URL", value };
  }
  if (host === "x.com" || host === "twitter.com" || value.startsWith("@")) {
    return { field: "twitter", label: "Twitter / X", value };
  }
  if (/^https?:\/\//i.test(value) || /\.(xyz|io|com|org|finance)$/.test(host)) {
    return { field: "website", label: "website URL", value };
  }
  return { field: "display_name", label: "project name", value };
}
