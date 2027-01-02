import assert from "node:assert/strict";
import test from "node:test";
import { getProjectQuery } from "./projectQuery";

test("keeps the original website URL for the add form and profile action", () => {
  const value = "https://my-project.org/App";
  assert.deepEqual(getProjectQuery(`  ${value}  `), {
    field: "website",
    label: "website URL",
    value,
  });
  assert.equal(getProjectQuery("my-project.xyz").field, "website");
});

test("only treats GitHub and X hosts or handles as social profiles", () => {
  assert.equal(getProjectQuery("github.com/Example-Org").field, "main_github");
  assert.equal(getProjectQuery("https://www.X.com/Example").field, "twitter");
  assert.equal(getProjectQuery("twitter.com/Example").field, "twitter");
  assert.equal(getProjectQuery("@Example").field, "twitter");
  assert.equal(getProjectQuery("https://dydx.com").field, "website");
  assert.equal(getProjectQuery("https://example.org/github.com").field, "website");
});

test("preserves spaces, case and hyphens in a project name", () => {
  assert.deepEqual(getProjectQuery("My DEX-v2"), {
    field: "display_name",
    label: "project name",
    value: "My DEX-v2",
  });
});
