import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "New password" };

export default async function UpdatePasswordPage() {
  if (!(await getSessionUser())) redirect("/login?error=link");
  return <AuthForm mode="update" />;
}
