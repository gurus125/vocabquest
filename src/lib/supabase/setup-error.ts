/**
 * Turns a failed service-role query into an error that says what is wrong
 * with the setup, instead of letting a null result surface later as an
 * unrelated TypeError.
 */
export function setupError(action: string, error: { message?: string; code?: string } | null | undefined): Error {
  const message = error?.message?.trim() || "no data returned";
  return new Error(`Couldn't ${action}: ${message.replace(/\.$/, "")}.${setupHint(error)}`);
}

export function setupHint(error: { message?: string; code?: string } | null | undefined): string {
  const message = error?.message ?? "";
  // A key from another project is either rejected outright (hosted) or
  // treated as a public key, which row-level security then blocks (local).
  if (/invalid api key|row-level security/i.test(message)) {
    return (
      " SUPABASE_SERVICE_ROLE_KEY in .env.local is not the service-role (secret) key of the Supabase project at NEXT_PUBLIC_SUPABASE_URL." +
      " For the local database, copy SERVICE_ROLE_KEY from `npx supabase status -o env`;" +
      " for a hosted project, copy its secret key from Project Settings > API Keys. Then restart `npm run dev`."
    );
  }
  if (error?.code === "PGRST205" || error?.code === "42P01" || /schema cache|does not exist/i.test(message)) {
    return " The database tables are missing. Run `npm run db:reset` for the local database, or apply supabase/migrations to your hosted project.";
  }
  if (/fetch failed|ECONNREFUSED|ENOTFOUND/i.test(message)) {
    return " Supabase is not reachable at NEXT_PUBLIC_SUPABASE_URL. For the local database, check that Docker is running and run `npm run db:start`.";
  }
  return "";
}
