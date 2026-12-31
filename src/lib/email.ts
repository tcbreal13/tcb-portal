/**
 * Transactional email via Resend (https://resend.com).
 * Needs RESEND_API_KEY and EMAIL_FROM (e.g. "TCB Client Portal <noreply@tcbbuilder.com>") in Vercel.
 * Replies go to BUILDER_NOTIFY_EMAIL (Tim), never to the noreply address.
 * If the key is missing the portal keeps working and just logs that no email went out.
 */
const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://tcbbuilder.com").replace(/\/$/, "");
const BUILDER_EMAIL = process.env.BUILDER_NOTIFY_EMAIL ?? "tim@tcbreal.com";
const FROM = process.env.EMAIL_FROM ?? "TCB Client Portal <noreply@tcbbuilder.com>";

function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)); }

/* ---------- brand layout (tables + inline styles so it renders the same in Gmail, Outlook and Apple Mail) ---------- */
const INK = "#242424", MUTED = "#6B6B6B", LINE = "#D9D9D9", SUNK = "#F1F1F1", YELLOW = "#FFE30F", BLACK = "#111111";
/** Our own dark-mode palette, so Apple Mail / Outlook / phone apps use it instead of auto-inverting (which turns the yellow olive). */
const DARK_CSS = `:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme: dark){
 .bg{background:#111111!important}
 .card{background:#1B1B1B!important;border-color:#333333!important}
 .ink,.ink a{color:#F2F2F2!important}
 .mu,.mu a{color:#A6A6A6!important}
 .ln{border-color:#333333!important}
 .yl{background:#FFE30F!important}
 .btn{color:#000000!important}
}
[data-ogsc] .card{background:#1B1B1B!important} [data-ogsc] .ink{color:#F2F2F2!important} [data-ogsc] .mu{color:#A6A6A6!important} [data-ogsb] .yl{background:#FFE30F!important} [data-ogsc] .btn{color:#000000!important}`;
const FONT = "'Barlow','Helvetica Neue',Helvetica,Arial,sans-serif";

/** Label/value rows, styled like the portal's detail tables. */
export function rows(pairs: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="ln" style="border-collapse:collapse;margin:16px 0;border-top:1px solid ${LINE}">
    ${pairs.map(([k, v]) => `<tr>
      <td class="mu ln" style="padding:10px 12px 10px 0;border-bottom:1px solid ${LINE};font:600 11px ${FONT};letter-spacing:.08em;text-transform:uppercase;color:${MUTED};width:34%;vertical-align:top">${esc(k)}</td>
      <td class="ink ln" style="padding:10px 0;border-bottom:1px solid ${LINE};font:400 15px/1.45 ${FONT};color:${INK};vertical-align:top">${v}</td></tr>`).join("")}
  </table>`;
}

/** Yellow pill, like the portal's status chips. */
const chip = (text: string, bg = YELLOW, fg = "#000") => `<span class="${bg === YELLOW ? "yl btn" : ""}" style="display:inline-block;background:${bg};color:${fg};font:700 11px ${FONT};letter-spacing:.06em;text-transform:uppercase;padding:3px 8px">${esc(text)}</span>`;

export function layout(opts: { eyebrow?: string; title: string; preheader?: string; body: string; cta?: { label: string; href: string }; footnote?: string }) {
  const { eyebrow, title, preheader, body, cta, footnote } = opts;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>${DARK_CSS}</style><title>${esc(title)}</title></head>
<body class="bg" style="margin:0;padding:0;background:${SUNK};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${SUNK}">${esc(preheader ?? title)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" style="background:${SUNK}"><tr><td align="center" class="bg" style="padding:28px 12px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px">
    <!-- header: black band, logo, yellow rule (same as the portal top bar) -->
    <tr><td style="background:${BLACK};padding:22px 28px 18px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td><a href="${SITE}" style="text-decoration:none"><img src="${SITE}/logo-light.png" width="132" height="54" alt="TCB Development Integration" style="display:block;border:0;width:132px;height:auto"></a></td>
        <td align="right" style="font:600 10.5px ${FONT};letter-spacing:.22em;text-transform:uppercase;color:#A6A6A6">Client portal</td>
      </tr></table>
    </td></tr>
    <tr><td class="yl" style="background:${YELLOW};height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>
    <!-- card -->
    <tr><td class="card" style="background:#FFFFFF;padding:30px 28px 26px;border-left:1px solid ${LINE};border-right:1px solid ${LINE}">
      ${eyebrow ? `<div class="mu" style="font:700 11px ${FONT};letter-spacing:.14em;text-transform:uppercase;color:${MUTED};margin:0 0 8px">${esc(eyebrow)}</div>` : ""}
      <h1 class="ink" style="margin:0 0 14px;font:600 25px/1.2 ${FONT};color:${INK};letter-spacing:.01em">${esc(title)}</h1>
      <div class="ink" style="font:400 15px/1.55 ${FONT};color:${INK}">${body}</div>
      ${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 4px"><tr><td class="yl" style="background:${YELLOW};border:1px solid #000">
        <a href="${cta.href}" class="btn" style="display:inline-block;padding:12px 22px;font:700 13px ${FONT};letter-spacing:.08em;text-transform:uppercase;color:#000;text-decoration:none">${esc(cta.label)}</a></td></tr></table>
        <div class="mu" style="font:400 12px/1.5 ${FONT};color:${MUTED};margin-top:10px">Or open <a href="${cta.href}" style="color:${MUTED}">${esc(cta.href.replace(/^https?:\/\//, ""))}</a></div>` : ""}
      ${footnote ? `<div class="mu ln" style="margin-top:22px;padding-top:14px;border-top:1px solid ${LINE};font:400 13px/1.5 ${FONT};color:${MUTED}">${footnote}</div>` : ""}
    </td></tr>
    <!-- footer -->
    <tr><td class="card" style="background:#FFFFFF;border:1px solid ${LINE};border-top:0;padding:0 0 4px;line-height:4px;font-size:0">&nbsp;</td></tr>
    <tr><td class="mu" style="padding:18px 28px 6px;font:400 12px/1.6 ${FONT};color:${MUTED}">
      <strong class="ink" style="color:${INK};font-weight:600">TCB Consult LLC / TCB Development Ltd.</strong><br>
      CSLB Lic #1093014 &nbsp;·&nbsp; Santa Monica, CA &nbsp;·&nbsp; (310) 984-6621<br>
      Sent automatically from <a href="${SITE}" style="color:${MUTED}">${esc(SITE.replace(/^https?:\/\//, ""))}</a>. Questions? Just reply — it goes to Tim.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

/** Plain-text twin of every email, for clients that prefer it and for spam scoring. */
function textVersion(title: string, lines: string[], href?: string) {
  return [title, "", ...lines, ...(href ? ["", href] : []), "", "—", "TCB Consult LLC / TCB Development Ltd. · CSLB Lic #1093014", "Reply to this email to reach Tim."].join("\n");
}

async function send(to: string[], subject: string, html: string, text: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.warn("email skipped (RESEND_API_KEY not set):", subject); return false; }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to, reply_to: BUILDER_EMAIL, subject, html, text }),
  });
  if (!res.ok) console.error("email failed", res.status, await res.text().catch(() => ""));
  return res.ok;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "America/Los_Angeles" });
const first = (name: string) => esc(name.split(" ")[0] || "there");

export interface DecisionEmail {
  clientEmail: string | null | undefined; clientName: string; projectId: string; projectName: string; signedName: string; whenISO: string;
}

/** Selection approved: confirmation to the client, copy to Tim. */
export async function emailSelectionApproved(d: DecisionEmail & { item: string; option: string; priceLabel: string }) {
  const table = rows([["Project", esc(d.projectName)], ["Selection", esc(d.item)], ["Your choice", `<strong>${esc(d.option)}</strong>`], ["Price vs. allowance", esc(d.priceLabel)], ["Signed", `${esc(d.signedName)}<br><span style="color:${MUTED};font-size:13px">${esc(when(d.whenISO))}</span>`]]);
  const href = `${SITE}/p/${d.projectId}/selections`;
  const jobs: Promise<boolean>[] = [];
  if (d.clientEmail) jobs.push(send([d.clientEmail], `Selection confirmed — ${d.item} (${d.projectName})`,
    layout({ eyebrow: d.projectName, title: "Your selection is confirmed", preheader: `${d.item}: ${d.option}`,
      body: `<p style="margin:0 0 4px">Thanks, ${first(d.clientName)}. Here's the record of what you approved and signed:</p>${table}<p style="margin:0">TCB will order against this choice. If anything needs to change, message Tim on the portal as soon as you can — materials may already be on order.</p>`,
      cta: { label: "View on the portal", href } }),
    textVersion("Your selection is confirmed", [`Project: ${d.projectName}`, `Selection: ${d.item}`, `Your choice: ${d.option} (${d.priceLabel})`, `Signed: ${d.signedName}, ${when(d.whenISO)}`], href)));
  jobs.push(send([BUILDER_EMAIL], `[Portal] ${d.projectName}: ${d.item} → ${d.option}`,
    layout({ eyebrow: "Builder notice", title: "Client approved a selection", body: `${table}<p style="margin:0">Signed by ${esc(d.signedName)} (${esc(d.clientEmail ?? "no email")}).</p>`, cta: { label: "Open selections", href } }),
    textVersion("Client approved a selection", [`${d.projectName}: ${d.item} → ${d.option} (${d.priceLabel})`, `Signed by ${d.signedName}`], href)));
  await Promise.all(jobs);
}

/** Change order approved or declined: confirmation to the client, copy to Tim. */
export async function emailChangeOrderDecided(d: DecisionEmail & { code: string; title: string; amountLabel: string; decision: "approved" | "declined" }) {
  const approved = d.decision === "approved";
  const table = rows([["Project", esc(d.projectName)], ["Change order", `<strong>${esc(d.code)}</strong> — ${esc(d.title)}`], ["Amount", esc(d.amountLabel)], ["Decision", approved ? chip("Approved") : chip("Declined", "#F6DDDA", "#A8322A")], ["Signed", `${esc(d.signedName)}<br><span style="color:${MUTED};font-size:13px">${esc(when(d.whenISO))}</span>`]]);
  const href = `${SITE}/p/${d.projectId}/changes`;
  const jobs: Promise<boolean>[] = [];
  if (d.clientEmail) jobs.push(send([d.clientEmail], `Change order ${d.code} ${d.decision} (${d.projectName})`,
    layout({ eyebrow: d.projectName, title: `Change order ${d.decision}`, preheader: `${d.code} — ${d.title} · ${d.amountLabel}`,
      body: `<p style="margin:0 0 4px">Thanks, ${first(d.clientName)}. This confirms your decision:</p>${table}<p style="margin:0">${approved ? "The amount is now part of your revised contract total, and TCB will proceed with the work." : "TCB will not proceed with this scope. If you change your mind, message Tim on the portal."}</p>`,
      cta: { label: "View change orders", href } }),
    textVersion(`Change order ${d.decision}`, [`Project: ${d.projectName}`, `${d.code} — ${d.title}`, `Amount: ${d.amountLabel}`, `Signed: ${d.signedName}, ${when(d.whenISO)}`], href)));
  jobs.push(send([BUILDER_EMAIL], `[Portal] ${d.projectName}: ${d.code} ${d.decision} (${d.amountLabel})`,
    layout({ eyebrow: "Builder notice", title: `Client ${d.decision} ${d.code}`, body: `${table}<p style="margin:0">Signed by ${esc(d.signedName)} (${esc(d.clientEmail ?? "no email")}).</p>`, cta: { label: "Open change orders", href } }),
    textVersion(`Client ${d.decision} ${d.code}`, [`${d.projectName}: ${d.title} (${d.amountLabel})`, `Signed by ${d.signedName}`], href)));
  await Promise.all(jobs);
}

/** A change order is waiting for the client: tell them it is ready to review on the portal. */
export async function emailChangeOrderReady(d: { to: string; name: string; projectId: string; projectName: string; code: string; title: string; amountLabel: string }) {
  const href = `${SITE}/p/${d.projectId}/changes`;
  return send([d.to], `Proposal ready to review — ${d.projectName}`.slice(0, 180),
    layout({ eyebrow: d.projectName, title: "A proposal is ready for your review", preheader: `${d.title} · ${d.amountLabel}`,
      body: `<p style="margin:0 0 4px">Hi ${first(d.name)}, a new proposal is ready for you to view on the portal:</p>${rows([["Project", esc(d.projectName)], ["Change order", `<strong>${esc(d.code)}</strong> — ${esc(d.title)}`], ["Amount", esc(d.amountLabel)], ["Status", chip("Waiting for your review")]])}<p style="margin:0">Open it to read the scope and pricing, then approve or decline. The full proposal is under Documents. If you have questions, message Tim on the portal or reply to this email.</p>`,
      cta: { label: "Review the proposal", href } }),
    textVersion("A proposal is ready for your review", [`Project: ${d.projectName}`, `${d.code} — ${d.title}`, `Amount: ${d.amountLabel}`, "", "Open the portal to read the scope and pricing, then approve or decline. The full proposal is under Documents."], href));
}

/** Client shared files: heads-up to Tim only. */
export async function emailClientUploaded(d: { clientEmail: string | null | undefined; clientName: string; projectId: string; projectName: string; titles: string[] }) {
  const list = `<ul style="margin:12px 0 0;padding-left:20px">${d.titles.map((t) => `<li style="margin:4px 0">${esc(t)}</li>`).join("")}</ul>`;
  const href = `${SITE}/p/${d.projectId}/docs`;
  await send([BUILDER_EMAIL], `[Portal] ${d.projectName}: ${d.clientName} uploaded ${d.titles.length} file${d.titles.length === 1 ? "" : "s"}`,
    layout({ eyebrow: "Builder notice", title: "New client upload", body: `<p style="margin:0">${esc(d.clientName)} (${esc(d.clientEmail ?? "no email")}) added to the <strong>Client uploads</strong> folder on ${esc(d.projectName)}:</p>${list}`, cta: { label: "Open documents", href } }),
    textVersion("New client upload", [`${d.clientName} added to ${d.projectName}:`, ...d.titles.map((t) => `- ${t}`)], href));
}

/** Someone used "Request access" on the login page: heads-up to Tim. */
export async function emailAccessRequested(d: { fullName: string; email: string; projectHint: string; message: string }) {
  const href = `${SITE}/`;
  await send([BUILDER_EMAIL], `[Portal] Access request from ${d.fullName}`,
    layout({ eyebrow: "Builder notice", title: "New access request", preheader: `${d.fullName} · ${d.projectHint || "no project given"}`,
      body: rows([["Name", esc(d.fullName)], ["Email", `<a href="mailto:${esc(d.email)}" style="color:${INK}">${esc(d.email)}</a>`], ["Project", esc(d.projectHint || "—")], ["Message", esc(d.message || "—").replace(/\n/g, "<br>")]]) + `<p style="margin:0">Review it from your portal home page: choose their jobs and what they can see, then activate. Nothing is sent to them until you do.</p>`,
      cta: { label: "Review request", href } }),
    textVersion("New access request", [`${d.fullName} <${d.email}>`, `Project: ${d.projectHint || "—"}`, d.message], href));
}

/** Someone used their invite link and set a password: heads-up to Tim that the account is live. */
export async function emailInviteAccepted(d: { fullName: string; email: string; projects: string[]; whenISO: string }) {
  const href = `${SITE}/`;
  const jobs = d.projects.length ? d.projects.join(", ") : "—";
  return send([BUILDER_EMAIL], `[Portal] ${d.fullName} accepted the invite`,
    layout({ eyebrow: "Builder notice", title: "Invite accepted", preheader: `${d.fullName} activated their portal account · ${jobs}`,
      body: rows([["Name", esc(d.fullName)], ["Email", `<a href="mailto:${esc(d.email)}" style="color:${INK}">${esc(d.email)}</a>`], [d.projects.length === 1 ? "Project" : "Projects", esc(jobs)], ["Activated", esc(when(d.whenISO))]]) + `<p style="margin:0">They set a password and can now sign in. Their access is what you chose on the invite; change it any time under Clients &amp; access on the job.</p>`,
      cta: { label: "Open the portal", href } }),
    textVersion("Invite accepted", [`${d.fullName} <${d.email}> activated their portal account.`, `Projects: ${jobs}`, `Activated: ${when(d.whenISO)}`], href));
}

/** To the person who asked for access: we have it, Tim reviews it, the activation link comes next. */
export async function emailRequestReceived(d: { fullName: string; email: string; projectHint: string }) {
  await send([d.email], "We received your portal access request",
    layout({ eyebrow: "Access request", title: "Request received", preheader: "Tim will review it and send your activation link.",
      body: `<p style="margin:0 0 12px">Hi ${first(d.fullName)},</p>
        <p style="margin:0 0 12px">Thanks for requesting access to the TCB client portal${d.projectHint ? ` for <strong>${esc(d.projectHint)}</strong>` : ""}. Tim reviews every request personally and sets up what you'll see on your project.</p>
        <p style="margin:0">Once it's ready you'll get a second email with your activation link. There's nothing else to do until then.</p>` }),
    textVersion("Request received", [`Hi ${d.fullName.split(" ")[0] || "there"},`, `Thanks for requesting access to the TCB client portal${d.projectHint ? ` for ${d.projectHint}` : ""}.`, "Tim reviews every request personally. You'll get a second email with your activation link once it's ready."]));
}

/** Activation link after Tim has reviewed and set up someone's access. */
export async function emailActivation(d: { fullName: string; email: string; link: string; isNewAccount: boolean; note: string; jobs: { name: string; role: string; sections: string[] }[] }) {
  const title = d.isNewAccount ? "Your portal access is ready" : "You have access to a new project";
  const jobRows: [string, string][] = d.jobs.map((j) => [j.name, `${esc(j.role)}<br><span class="mu" style="color:${MUTED};font-size:13px">${esc(j.sections.length ? j.sections.join(" · ") : "Messages")}</span>`]);
  return send([d.email], d.isNewAccount ? "Activate your TCB client portal account" : "New project in your TCB client portal",
    layout({ eyebrow: "TCB client portal", title, preheader: d.isNewAccount ? "Activate your account and set your password." : "Sign in to see your project.",
      body: `<p style="margin:0 0 12px">Hi ${first(d.fullName)},</p>
        ${d.note ? `<p style="margin:0 0 12px">${esc(d.note).replace(/\n/g, "<br>")}</p>` : ""}
        <p style="margin:0">${d.isNewAccount ? "Your account is set up. Activate it below and choose a password; you'll go straight to your project." : "Tim has added you to another project. Use the button below to sign in."}</p>
        ${rows(jobRows)}`,
      cta: { label: d.isNewAccount ? "Activate my account" : "Open the portal", href: d.link },
      footnote: "This link is personal and works once. If it has expired, reply to this email and Tim will send a new one. Afterwards, sign in any time at tcbbuilder.com." }),
    textVersion(title, [`Hi ${d.fullName.split(" ")[0] || "there"},`, ...(d.note ? [d.note] : []), ...d.jobs.map((j) => `${j.name}: ${j.role} (${j.sections.join(", ") || "Messages"})`), d.isNewAccount ? "Activate your account and set a password:" : "Sign in:"], d.link));
}

/** An agency email was filed as a suggestion (or couldn't be matched): heads-up to Tim to review. */
export async function emailPredevSuggestion(d: { projectId: string | null; projectName: string | null; agency: string | null; summary: string; from: string; subject: string; todosTicked?: string[]; todosWaiting?: string[] }) {
  const href = d.projectId ? `${SITE}/p/${d.projectId}/predev` : `${SITE}/`;
  const title = d.projectId ? "Email ready to review" : "Email needs a job";
  const ticked = d.todosTicked ?? [], waiting = d.todosWaiting ?? [];
  const todoRows: [string, string][] = [];
  if (ticked.length) todoRows.push(["To-do ticked off", ticked.map(esc).join("<br>")]);
  if (waiting.length) todoRows.push(["To-do to tick on accept", waiting.map(esc).join("<br>")]);
  const closing = ticked.length
    ? "The to-do above is already ticked off. Nothing else has changed on the job yet. Open it to accept, edit or reject the timeline entry."
    : "Nothing has changed on the job yet. Open it to accept, edit or reject.";
  await send([BUILDER_EMAIL], `[Portal] ${d.projectName ?? "Unsorted"}: ${d.subject || "email"}`,
    layout({ eyebrow: "Pre-development", title, preheader: d.summary,
      body: rows([["Job", esc(d.projectName ?? "Not matched — pick one on the portal")], ["Track", esc(d.agency ?? "Not sure — pick one")], ["From", esc(d.from)], ["Subject", esc(d.subject)], ["Drafted entry", esc(d.summary)], ...todoRows]) + `<p style="margin:0">${closing}</p>`,
      cta: { label: d.projectId ? "Review on the portal" : "File it", href } }),
    textVersion(title, [`Job: ${d.projectName ?? "not matched"}`, `Track: ${d.agency ?? "not sure"}`, `From: ${d.from}`, `Subject: ${d.subject}`, `Draft: ${d.summary}`, ...ticked.map((t) => `To-do ticked off: ${t}`), ...waiting.map((t) => `To-do to tick on accept: ${t}`)], href));
}

/* ---------- vendor invoices (pre-development jobs) ---------- */

/** A vendor submitted an invoice: heads-up to Tim. */
export async function emailInvoiceSubmitted(d: { vendorName: string; vendorEmail: string | null | undefined; projectId: string; projectName: string; invoiceNumber: string; amountLabel: string; invoiceDate: string }) {
  const href = `${SITE}/p/${d.projectId}/manage/invoices`;
  return send([BUILDER_EMAIL], `[Portal] ${d.projectName}: invoice ${d.invoiceNumber} from ${d.vendorName} (${d.amountLabel})`.slice(0, 180),
    layout({ eyebrow: "Builder notice", title: "New vendor invoice", preheader: `${d.vendorName} · ${d.invoiceNumber} · ${d.amountLabel}`,
      body: rows([["Project", esc(d.projectName)], ["From", `${esc(d.vendorName)}<br><span class="mu" style="color:${MUTED};font-size:13px">${esc(d.vendorEmail ?? "no email")}</span>`], ["Invoice", `<strong>${esc(d.invoiceNumber)}</strong>`], ["Amount", `<strong>${esc(d.amountLabel)}</strong>`], ["Invoice date", esc(dueLabel(d.invoiceDate))]]) + `<p style="margin:0">It is waiting for your review. Approve it, mark it paid or send it back; the vendor is emailed each time.</p>`,
      cta: { label: "Review invoice", href } }),
    textVersion("New vendor invoice", [`Project: ${d.projectName}`, `From: ${d.vendorName}`, `Invoice: ${d.invoiceNumber}`, `Amount: ${d.amountLabel}`, `Invoice date: ${dueLabel(d.invoiceDate)}`], href));
}

/** Tim approved, paid or sent back an invoice: the vendor is told where it stands. */
export async function emailInvoiceStatus(d: { to: string; vendorName: string; projectId: string; projectName: string; invoiceNumber: string; amountLabel: string; status: string; note: string; paidDate: string | null }) {
  const href = `${SITE}/p/${d.projectId}/invoices`;
  const paid = d.status === "paid", back = d.status === "returned";
  const title = paid ? "Your invoice has been paid" : back ? "Your invoice was sent back" : "Your invoice is approved for payment";
  const state = paid ? chip("Paid") : back ? chip("Sent back", "#F6DDDA", "#A8322A") : chip("Approved");
  const pairs: [string, string][] = [["Project", esc(d.projectName)], ["Invoice", `<strong>${esc(d.invoiceNumber)}</strong>`], ["Amount", esc(d.amountLabel)], ["Status", state]];
  if (paid) pairs.push(["Paid on", esc(dueLabel(d.paidDate))]);
  if (d.note) pairs.push([paid ? "Payment" : "Note from TCB", esc(d.note)]);
  const closing = paid ? "Thank you. If the payment hasn't reached you within a few days, reply to this email."
    : back ? "Fix what the note describes and submit the corrected invoice on the portal. It is not in line for payment until then."
    : "It is now in line for payment. You'll get another email when it is paid.";
  return send([d.to], `${paid ? "Paid" : back ? "Sent back" : "Approved"}: invoice ${d.invoiceNumber} — ${d.projectName}`.slice(0, 180),
    layout({ eyebrow: d.projectName, title, preheader: `Invoice ${d.invoiceNumber} · ${d.amountLabel}`,
      body: `<p style="margin:0 0 4px">Hi ${first(d.vendorName)},</p>${rows(pairs)}<p style="margin:0">${closing}</p>`,
      cta: { label: "Open my invoices", href } }),
    textVersion(title, [`Project: ${d.projectName}`, `Invoice: ${d.invoiceNumber}`, `Amount: ${d.amountLabel}`, ...(paid ? [`Paid on: ${dueLabel(d.paidDate)}`] : []), ...(d.note ? [`${paid ? "Payment" : "Note from TCB"}: ${d.note}`] : []), closing], href));
}

/* ---------- to-do lists ---------- */
const dueLabel = (due: string | null) => (due ? new Date(due + "T00:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "No date set");

/** A new to-do was assigned: the request goes to the person it belongs to. */
const PRI_NAME: Record<string, string> = { high: "High", medium: "Medium", low: "Low" };
const priChip = (p: string) => (p === "high" ? chip("High priority", "#F6DDDA", "#A8322A") : p === "low" ? chip("Low priority", SUNK, MUTED) : chip("Medium priority"));

export async function emailTodoAssigned(d: { to: string; name: string; projectId: string; projectName: string; title: string; due: string | null; priority?: string }) {
  const href = `${SITE}/p/${d.projectId}/todo`;
  const pri = d.priority ?? "medium";
  const heading = pri === "high" ? "High-priority to-do for you" : "New to-do for you";
  return send([d.to], `${pri === "high" ? "High priority: " : "To-do for "}${d.projectName}: ${d.title}`.slice(0, 180),
    layout({ eyebrow: d.projectName, title: heading, preheader: d.title,
      body: `<p style="margin:0 0 4px">Hi ${first(d.name)}, this was added to your list on ${esc(d.projectName)}:</p>${rows([["To-do", `<strong>${esc(d.title)}</strong>`], ["Priority", priChip(pri)], ["Due", esc(dueLabel(d.due))]])}<p style="margin:0">Tick it off on the portal when it's done. Until then you'll get a reminder every three days.</p>`,
      cta: { label: "Open my to-do list", href } }),
    textVersion(heading, [`Project: ${d.projectName}`, `To-do: ${d.title}`, `Priority: ${PRI_NAME[pri] ?? "Medium"}`, `Due: ${dueLabel(d.due)}`, "Tick it off on the portal when it's done. Until then you'll get a reminder every three days."], href));
}

/** Reminder: everything still open for one person on one job that is due for a nudge. */
export async function emailTodoReminder(d: { to: string; name: string; projectId: string; projectName: string; today: string; items: { title: string; due: string | null; priority?: string }[] }) {
  const href = `${SITE}/p/${d.projectId}/todo`;
  const n = d.items.length;
  const late = (due: string | null) => !!due && due < d.today;
  const list = rows(d.items.map((i) => [late(i.due) ? "Overdue" : `${PRI_NAME[i.priority ?? "medium"] ?? "Medium"} priority`, `<strong>${esc(i.title)}</strong><br><span class="mu" style="color:${MUTED};font-size:13px">Due: ${esc(dueLabel(i.due))}</span>`]));
  const title = n === 1 ? "Reminder: 1 open to-do" : `Reminder: ${n} open to-dos`;
  return send([d.to], `${title} — ${d.projectName}`,
    layout({ eyebrow: d.projectName, title, preheader: d.items.map((i) => i.title).join(" · "),
      body: `<p style="margin:0 0 4px">Hi ${first(d.name)}, ${n === 1 ? "this is" : "these are"} still open on your list for ${esc(d.projectName)}:</p>${list}<p style="margin:0">Tick ${n === 1 ? "it" : "each one"} off on the portal once done and the reminders stop. If something is blocked, just reply to this email.</p>`,
      cta: { label: "Open my to-do list", href } }),
    textVersion(title, [`Project: ${d.projectName}`, ...d.items.map((i) => `- [${PRI_NAME[i.priority ?? "medium"] ?? "Medium"}] ${i.title} (${late(i.due) ? "overdue, " : ""}due: ${dueLabel(i.due)})`), "Tick each one off on the portal once done and the reminders stop."], href));
}

/* ---------- Job thread messages ---------- */
const para = (t: string) => esc(t).replace(/\n/g, "<br>");
/** A quoted message, in the portal's sunk panel with the yellow rule. */
const quote = (t: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0"><tr><td class="yl" style="background:${YELLOW};width:4px;font-size:0">&nbsp;</td><td class="ink" style="padding:12px 14px;border:1px solid ${LINE};border-left:0;font:400 15px/1.5 ${FONT};color:${INK}">${para(t)}</td></tr></table>`;

/** Someone on the job (client, architect, consultant, vendor) posted: tell the builder, with Claude's suggested reply if there is one. */
export async function emailMessageToBuilder(d: { senderName: string; senderRole: string; projectId: string; projectName: string; body: string; draft: string; note: string }) {
  const href = `${SITE}/p/${d.projectId}/messages`;
  const who = d.senderName || "Someone";
  const draftHtml = d.draft
    ? `<p style="margin:18px 0 0"><strong>Suggested reply</strong> (not sent). Review it on the portal, edit if needed, then send:</p>${quote(d.draft)}${d.note ? `<p class="mu" style="margin:0;color:${MUTED};font-size:13px">Check before sending: ${esc(d.note)}</p>` : ""}`
    : `<p class="mu" style="margin:14px 0 0;color:${MUTED};font-size:13px">No suggested reply could be drafted for this one.</p>`;
  return send([BUILDER_EMAIL], `[Portal] ${d.projectName}: message from ${who}`.slice(0, 180),
    layout({ eyebrow: d.projectName, title: `New message from ${who}`, preheader: d.body.slice(0, 140),
      body: `<p style="margin:0">${esc(who)}${d.senderRole ? ` (${esc(d.senderRole)})` : ""} wrote on the job thread:</p>${quote(d.body)}${draftHtml}<p class="mu" style="margin:14px 0 0;color:${MUTED};font-size:13px">It is also on your to-do list for this job and comes off when you reply.</p>`,
      cta: { label: d.draft ? "Review and send" : "Open messages", href } }),
    textVersion(`New message from ${who}`, [`Project: ${d.projectName}`, "", d.body, ...(d.draft ? ["", "Suggested reply (not sent):", d.draft, ...(d.note ? [`Check before sending: ${d.note}`] : [])] : [])], href));
}

/** The builder posted on the job thread: tell one person on the job. */
export async function emailMessageToMember(d: { to: string; name: string; senderName: string; projectId: string; projectName: string; body: string }) {
  const href = `${SITE}/p/${d.projectId}/messages`;
  const who = d.senderName || "TCB";
  return send([d.to], `New message from ${who} — ${d.projectName}`.slice(0, 180),
    layout({ eyebrow: d.projectName, title: `New message from ${who}`, preheader: d.body.slice(0, 140),
      body: `<p style="margin:0">Hi ${first(d.name)}, ${esc(who)} posted on the ${esc(d.projectName)} thread:</p>${quote(d.body)}<p style="margin:0">Reply on the portal so it stays on the job record.</p>`,
      cta: { label: "Open messages", href } }),
    textVersion(`New message from ${who}`, [`Project: ${d.projectName}`, "", d.body, "", "Reply on the portal so it stays on the job record."], href));
}

/* ---------- phone calls (calls@tcbbuilder.com): to the builder only ---------- */
const CALLS_HREF = `${SITE}/calls`;

/** An urgent call just came in. Sent the moment it is read, not held for the daily summary. */
export async function emailUrgentCall(d: { caller: string; phone: string; job: string; summary: string; items: string[]; whenISO: string }) {
  const pairs: [string, string][] = [["Caller", esc(d.caller)], ["Phone", esc(d.phone || "Not given")], ["Job", esc(d.job || "Not matched")], ["Received", esc(when(d.whenISO))], ["Call", esc(d.summary)]];
  if (d.items.length > 1) pairs.push(["Also urgent", d.items.slice(1).map(esc).join("<br>")]);
  return send([BUILDER_EMAIL], `URGENT call: ${d.items[0]}`.slice(0, 180),
    layout({ eyebrow: "Urgent call", title: d.items[0], preheader: d.summary, body: rows(pairs), cta: { label: "Open calls", href: CALLS_HREF } }),
    textVersion(`URGENT: ${d.items[0]}`, [`Caller: ${d.caller}`, `Phone: ${d.phone || "not given"}`, `Job: ${d.job || "not matched"}`, `Received: ${when(d.whenISO)}`, d.summary, ...d.items.slice(1).map((i) => `- ${i}`)], CALLS_HREF));
}

/** A call arrived but Claude couldn't read it. It might be the urgent one, so say so right away. */
export async function emailCallUnread(d: { subject: string; from: string; whenISO: string }) {
  return send([BUILDER_EMAIL], `Call to read yourself: ${d.subject || "no subject"}`.slice(0, 180),
    layout({ eyebrow: "Phone calls", title: "A call needs you to read it", preheader: d.subject,
      body: `<p style="margin:0">This one could not be summarized, so nobody has checked whether it is urgent.</p>${rows([["Subject", esc(d.subject || "(none)")], ["From", esc(d.from)], ["Received", esc(when(d.whenISO))]])}`,
      cta: { label: "Read the call", href: CALLS_HREF } }),
    textVersion("A call needs you to read it", ["It could not be summarized, so nobody has checked whether it is urgent.", `Subject: ${d.subject || "(none)"}`, `From: ${d.from}`, `Received: ${when(d.whenISO)}`], CALLS_HREF));
}

export interface DigestLine { title: string; caller: string; phone: string; job: string; whenLabel: string; due: string | null }
/** The weekday summary: everything still open, urgent first, then call backs, then to-dos. */
export async function emailCallDigest(d: { dayLabel: string; newCalls: number; urgent: DigestLine[]; callbacks: DigestLine[]; todos: DigestLine[] }) {
  const parts = ([["Urgent", d.urgent], ["Call backs", d.callbacks], ["To-do", d.todos]] as [string, DigestLine[]][]).filter(([, l]) => l.length);
  const open = d.urgent.length + d.callbacks.length + d.todos.length;
  const meta = (l: DigestLine) => [l.caller, l.phone, l.job, `called ${l.whenLabel}`, l.due ? `due ${dueLabel(l.due)}` : ""].filter(Boolean).join(" · ");
  const calls = `${d.newCalls} new call${d.newCalls === 1 ? "" : "s"} since the last summary`;
  const title = open ? `${open} open from your calls` : "Nothing open from your calls";
  const section = ([h, list]: [string, DigestLine[]]) => `<div style="margin:22px 0 10px">${h === "Urgent" ? chip(h, "#F6DDDA", "#A8322A") : chip(h)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${list.map((i) => `<tr><td class="ink ln" style="padding:10px 0;border-top:1px solid ${LINE};font:400 15px/1.45 ${FONT};color:${INK}"><strong>${esc(i.title)}</strong><br><span class="mu" style="color:${MUTED};font-size:13px">${esc(meta(i))}</span></td></tr>`).join("")}</table>`;
  return send([BUILDER_EMAIL], `Calls, ${d.dayLabel}: ${d.urgent.length ? `${d.urgent.length} urgent, ` : ""}${d.callbacks.length} to call back, ${d.todos.length} to do`,
    layout({ eyebrow: `Phone calls · ${d.dayLabel}`, title, preheader: calls, body: `<p style="margin:0">${esc(calls)}.</p>${parts.map(section).join("")}`,
      cta: { label: "Open calls", href: CALLS_HREF }, footnote: open ? "Items stay on this list until you tick them off on the portal." : undefined }),
    textVersion(title, [`${calls}.`, ...parts.flatMap(([h, l]) => ["", h.toUpperCase(), ...l.map((i) => `- ${i.title} (${meta(i)})`)])], CALLS_HREF));
}
