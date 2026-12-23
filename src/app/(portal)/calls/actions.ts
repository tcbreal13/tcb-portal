"use server";

import { revalidatePath } from "next/cache";
import { requireBuilder } from "@/lib/builder";

export async function setCallItemDone(itemId: string, done: boolean): Promise<{ error?: string }> {
  const { supabase } = await requireBuilder();
  const { error } = await supabase.from("call_items").update({ done, done_at: done ? new Date().toISOString() : null }).eq("id", itemId);
  revalidatePath("/calls");
  return error ? { error: error.message } : {};
}

/** Removes a call, its transcript and its items for good. */
export async function deleteCall(callId: string) {
  const { supabase } = await requireBuilder();
  await supabase.from("calls").delete().eq("id", callId);
  revalidatePath("/calls");
}
