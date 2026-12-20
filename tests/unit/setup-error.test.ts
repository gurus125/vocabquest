import { describe, expect, it } from "vitest";
import { setupError } from "@/lib/supabase/setup-error";

describe("setupError", () => {
  it("explains a service key that does not match the project", () => {
    const e = setupError("read your profile", { message: "Invalid API key" });
    expect(e.message).toMatch(/^Couldn't read your profile: Invalid API key\./);
    expect(e.message).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(e.message).toContain("npm run env:local");
  });

  it("explains a key that only has public rights", () => {
    const e = setupError("create your profile", { code: "42501", message: 'new row violates row-level security policy for table "profiles"' });
    expect(e.message).toContain("is not the service-role (secret) key");
  });

  it("explains a key the database cannot verify", () => {
    const e = setupError("read your profile", { code: "PGRST301", message: "No suitable key or wrong key type" });
    expect(e.message).toBe(
      "Couldn't read your profile: No suitable key or wrong key type." +
        " SUPABASE_SERVICE_ROLE_KEY in .env.local is not the service-role (secret) key of the Supabase project at NEXT_PUBLIC_SUPABASE_URL." +
        " For the local database, run `npm run env:local` to write the right keys;" +
        " for a hosted project, copy its secret key from Project Settings > API Keys. Then restart `npm run dev`.",
    );
  });

  it("explains missing tables", () => {
    const e = setupError("read your profile", { code: "PGRST205", message: "Could not find the table 'public.profiles' in the schema cache" });
    expect(e.message).toContain("npm run db:reset");
  });

  it("explains an unreachable database", () => {
    expect(setupError("read your profile", { message: "TypeError: fetch failed" }).message).toContain("npm run db:start");
  });

  it("still reports unknown errors and empty results", () => {
    expect(setupError("load your profile", { message: "boom" }).message).toBe("Couldn't load your profile: boom.");
    expect(setupError("load your profile", null).message).toBe("Couldn't load your profile: no data returned.");
  });
});
