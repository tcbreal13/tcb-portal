"use server";

import { uploadedFiles, uploadFailures } from "@/lib/uploads";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getViewer } from "@/lib/data";
import { notifyNewMessage, resolveReplyDrafts } from "@/lib/message-notify";
import { todayISO, signed } from "@/lib/format";
import { emailSelectionApproved, emailChangeOrderDecided, emailClientUploaded } from "@/lib/email";
import { CLIENT_FOLDER, isClientPath } from "@/lib/doc-folders";

/** Client (or builder) approves or declines a pending change order. RLS enforces pending → decided only. */
const PREVIEW: { error?: string; ok?: string } = { error: "You're previewing — nothing is saved. Exit preview to make changes." };

function cleanName(s: string) { return s.trim().replace(/\s+/g, " ").slice(0, 120); }

export async function decideChangeOrder(projectId: string, coId: string, decision: "approved" | "declined", signedName: string) {
  const name = cleanName(signedName);
  if (name.length < 3) return { error: "Type your full name to sign." };
  const { supabase, user, profile, viewAs } = await getViewer();
  if (viewAs) return PREVIEW;
  const { data: co, error } = await supabase.from("change_orders")
    .update({ status: decision, decided_date: todayISO(), decided_by: user.id, signed_name: name })
    .eq("id", coId).eq("project_id", projectId).eq("status", "pending")
    .select("code, title, amount, projects(name)").maybeSingle();
  revalidatePath(`/p/${projectId}`, "layout");
  if (error) return { error: error.message };
  if (co) {
    const pj = co.projects as unknown as { name: string } | { name: string }[] | null;
    const projectName = (Array.isArray(pj) ? pj[0]?.name : pj?.name) ?? "your project";
    await emailChangeOrderDecided({ clientEmail: user.email, clientName: profile.full_name, projectId, projectName, signedName: name, whenISO: new Date().toISOString(),
      code: co.code, title: co.title, amountLabel: signed(co.amount), decision }).catch((e) => console.error(e));
  }
  return {};
}

export async function chooseSelection(projectId: string, selectionId: string, optionId: string, signedName: string) {
  const name = cleanName(signedName);
  if (name.length < 3) return { error: "Type your full name to sign." };
  const { supabase, user, profile, viewAs } = await getViewer();
  if (viewAs) return PREVIEW;
  const whenISO = new Date().toISOString();
  const { data: sel, error } = await supabase.from("selections")
    .update({ chosen_option_id: optionId, chosen_at: whenISO, signed_name: name, signed_by: user.id })
    .eq("id", selectionId).eq("project_id", projectId)
    .select("item, projects(name)").maybeSingle();
  revalidatePath(`/p/${projectId}`, "layout");
  if (error) return { error: error.message };
  if (sel) {
    const { data: opt } = await supabase.from("selection_options").select("name, price_delta").eq("id", optionId).maybeSingle();
    const pj = sel.projects as unknown as { name: string } | { name: string }[] | null;
    const projectName = (Array.isArray(pj) ? pj[0]?.name : pj?.name) ?? "your project";
    await emailSelectionApproved({ clientEmail: user.email, clientName: profile.full_name, projectId, projectName, signedName: name, whenISO,
      item: sel.item, option: opt?.name ?? "", priceLabel: signed(opt?.price_delta ?? 0) }).catch((e) => console.error(e));
  }
  return {};
}

/** Client uploads into the "Client uploads" folder of their own job. */
export async function clientUpload(projectId: string, _prev: { error?: string; ok?: string } | null, formData: FormData): Promise<{ error?: string; ok?: string }> {
  const { supabase, user, profile, viewAs } = await getViewer();
  if (viewAs) return PREVIEW;
  // Files normally arrive already stored (browser → Storage); small ones posted the old way still work.
  const done = uploadedFiles(formData, "file", `${projectId}/client-uploads/`);
  const failures: string[] = uploadFailures(formData); const titles: string[] = [];
  for (const file of formData.getAll("file").filter((x): x is File => x instanceof File && x.size > 0)) {
    const path = `${projectId}/client-uploads/${Date.now()}-${file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80)}`;
    const { error: upErr } = await supabase.storage.from("documents").upload(path, file, { contentType: file.type || "application/octet-stream" });
    if (upErr) failures.push(`${file.name} (${upErr.message})`); else done.push({ path, name: file.name, type: file.type, size: file.size });
  }
  if (!done.length && !failures.length) return { error: "Choose at least one file." };
  // Clients file into "Client uploads" or one of its subfolders.
  const wanted = String(formData.get("folder") ?? "");
  const { data: ownFolder } = wanted && wanted !== CLIENT_FOLDER ? await supabase.from("doc_folders").select("path").eq("project_id", projectId).eq("path", wanted).maybeSingle() : { data: null };
  const folder = ownFolder && isClientPath(ownFolder.path) ? ownFolder.path : CLIENT_FOLDER;
  for (const u of done) {
    const title = u.name.replace(/\.[^.]+$/, "");
    const { error } = await supabase.from("documents").insert({ project_id: projectId, title, category: folder, doc_date: todayISO(), storage_path: u.path, uploaded_by: user.id });
    if (error) failures.push(`${u.name} (${error.message})`); else titles.push(title);
  }
  revalidatePath(`/p/${projectId}`, "layout");
  if (titles.length) {
    const { data: p } = await supabase.from("projects").select("name").eq("id", projectId).maybeSingle();
    await emailClientUploaded({ clientEmail: user.email, clientName: profile.full_name, projectId, projectName: p?.name ?? "a project", titles }).catch((e) => console.error(e));
  }
  return failures.length ? { error: `${titles.length} uploaded; failed: ${failures.join(", ")}` } : { ok: `${titles.length} file${titles.length === 1 ? "" : "s"} shared with Tim.` };
}

export async function removeOwnUpload(projectId: string, docId: string) {
  const { supabase, user, viewAs } = await getViewer();
  if (viewAs) return PREVIEW;
  const { data } = await supabase.from("documents").select("storage_path, uploaded_by").eq("id", docId).eq("project_id", projectId).maybeSingle();
  if (!data || data.uploaded_by !== user.id) return { error: "You can only remove files you uploaded." };
  await supabase.storage.from("documents").remove([data.storage_path]);
  await supabase.from("documents").delete().eq("id", docId);
  revalidatePath(`/p/${projectId}`, "layout");
  return {};
}

export async function postMessage(projectId: string, _prev: { error?: string } | null, formData: FormData) {
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Write a message first." };
  const { supabase, user, viewAs, realRole } = await getViewer();
  if (viewAs) return PREVIEW;
  const { data: row, error } = await supabase.from("messages").insert({ project_id: projectId, sender_id: user.id, body: body.slice(0, 8000) }).select("id").single();
  if (error || !row) return { error: error?.message ?? "Could not send the message." };
  // The builder replying settles any suggested reply waiting on this job and ticks off its to-do, before the page redraws.
  if (realRole === "builder") await resolveReplyDrafts(supabase, projectId, user.id).catch((e) => console.error("resolve drafts failed", e));
  // Emails, the suggested reply and the to-do happen after the response, so sending stays instant.
  after(() => notifyNewMessage(projectId, row.id).catch((e) => console.error("message notify failed", e)));
  revalidatePath(`/p/${projectId}`, "layout");
  return {};
}

/** The builder sets a suggested reply aside without sending it. The to-do stays until a reply goes out or it is ticked off. */
export async function dismissDraft(projectId: string, messageId: string) {
  const { supabase, realRole, viewAs } = await getViewer();
  if (viewAs || realRole !== "builder") return;
  await supabase.from("message_drafts").update({ state: "dismissed", resolved_at: new Date().toISOString() }).eq("message_id", messageId).eq("project_id", projectId).eq("state", "pending");
  revalidatePath(`/p/${projectId}`, "layout");
}
