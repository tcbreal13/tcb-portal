"use server";

import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { emailInviteAccepted } from "@/lib/email";

export async function signIn(_prev: { error?: string } | null, formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/");
  if (!email || !password) return { error: "Enter your email and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "That email and password do not match an account. Check both and try again." };
  redirect(next.startsWith("/") ? next : "/");
}

export async function requestReset(_prev: { error?: string; ok?: boolean } | null, formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: "Enter your email." };
  const supabase = await createClient();
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${site}/auth/callback?next=/set-password` });
  // Always report success so the form can't be used to probe which emails exist.
  return { ok: true };
}

export async function setPassword(_prev: { error?: string } | null, formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 10) return { error: "Use at least 10 characters." };
  if (password !== confirm) return { error: "The two passwords do not match." };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  await notifyIfJustActivated(supabase, data.user).catch((e) => console.error(e));
  redirect("/");
}

/**
 * First password after an invite = the person accepted it: one heads-up email to Tim.
 * Later password resets don't count (the invite was confirmed long before), and it is only ever sent once per account.
 */
async function notifyIfJustActivated(supabase: Awaited<ReturnType<typeof createClient>>, user: User | null) {
  if (!user?.email || !user.invited_at || user.user_metadata?.activation_notified) return;
  const confirmed = user.email_confirmed_at ? Date.parse(user.email_confirmed_at) : NaN;
  if (!Number.isFinite(confirmed) || Date.now() - confirmed > 24 * 60 * 60 * 1000) return;
  const [{ data: profile }, { data: projects }] = await Promise.all([
    supabase.from("profiles").select("full_name, role").eq("id", user.id).maybeSingle(),
    supabase.from("projects").select("name").eq("archived", false).order("name"),
  ]);
  if (profile?.role === "builder") return;
  const sent = await emailInviteAccepted({
    fullName: profile?.full_name || String(user.user_metadata?.full_name ?? "") || user.email,
    email: user.email, projects: (projects ?? []).map((p) => p.name as string), whenISO: new Date().toISOString(),
  });
  if (sent) await supabase.auth.updateUser({ data: { activation_notified: true } });
}
