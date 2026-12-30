import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// React runs a form `action={...}` as a transition, so a plain "pending" state set inside it
// is not shown until the server answers: the button looks clickable while the request is
// in flight. Forms must use onSubmit (state shows instantly), unless they drive the
// pending state with useTransition, which does show at once (the sign-in form).
const ALLOWED = [join("src", "app", "(auth)", "login", "login-form.tsx")];
// A search form (GET): its action can only be an address, never a function, and it shows that it is busy through useGo.
const ADDRESS_ONLY = join("src", "components", "shared", "go-form.tsx");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(tsx|jsx)$/.test(name) ? [path] : [];
  });
}

it("no form uses a form action unless it is on the reviewed list", () => {
  const offenders = files("src")
    .filter((path) => !ALLOWED.includes(path) && path !== ADDRESS_ONLY)
    .filter((path) => /<form[\s\S]{0,400}?\baction=\{/.test(readFileSync(path, "utf8")));
  expect(offenders).toEqual([]);
});

it("the reviewed form-action files still use a transition for their pending state", () => {
  for (const path of ALLOWED) expect(readFileSync(path, "utf8")).toMatch(/useGuardedTransition|useTransition/);
});

it("the search form takes only an address as its action, and answers the tap at once", () => {
  const source = readFileSync(ADDRESS_ONLY, "utf8");
  expect(source).toContain('Omit<ComponentProps<"form">, "action" | "method"> & { action?: string }');
  expect(source).toContain("event.preventDefault()");
  expect(source).toContain("useGo()");
  expect(readFileSync(join("src", "lib", "going.ts"), "utf8")).toContain("useTransition()");
});
