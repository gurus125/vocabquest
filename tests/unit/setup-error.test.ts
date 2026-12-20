import { describe, expect, it } from "vitest";
import { setupError } from "@/lib/supabase/setup-error";

describe("setupError", () => {
  it("explains a service key that does not match the project", () => {
    const e = setupError("read your profile", { message: "Invalid API key" });
    expect(e.message).toMatch(/^Couldn't read your profile: Invalid API key\./);
    expect(e.message).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(e.message).toContain("npx supabase status -o env");
  });

  it("explains a key that only has public rights", () => {
    const e = setupError("create your profile", { code: "42501", message: 'new row violates row-level security policy for table "profiles"' });
    expect(e.message).toContain("is not the service-role (secret) key");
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
