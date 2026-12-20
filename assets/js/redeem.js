// Redeem page: sign-in is optional for the rest of the site, but checking codes needs a confirmed, non-suspended account.
import { db, lang, doc, getDoc } from "./firebase-core.js";
import { mountAccount } from "./account.js";

const copy = {
  de: {
    eyebrow: "EINLÖSEN",
    title: ["Löse deinen", "Code ein."],
    intro: "Melde dich an, um deinen Code zu prüfen und einzulösen.",
    accountHeading: "Dein Konto",
    pending: code => `Dein Code ${code} wartet auf dich. Melde dich an, um ihn zu prüfen.`,
    pendingGeneric: "Melde dich an, um Codes zu prüfen und einzulösen.",
    heading: "Dein Code",
    empty: "Gib unten deinen Code ein.",
    checking: "Code wird geprüft …",
    found: "Code gültig:",
    notFound: "Dieser Code wurde nicht gefunden oder ist nicht mehr gültig.",
    error: "Der Code konnte gerade nicht geprüft werden. Bitte versuche es später erneut.",
    validUntil: "Gültig bis",
    invalid: "Dieser Code ist ungültig. Erlaubt sind 3 bis 64 Zeichen ohne Leerzeichen und Schrägstriche.",
    inputLabel: "Code eingeben", submit: "Code prüfen",
    copy: "Code kopieren", copied: "Kopiert!", copyFailed: "Kopieren nicht möglich"
  },
  en: {
    eyebrow: "REDEEM",
    title: ["Redeem", "your code."],
    intro: "Sign in to check and redeem your code.",
    accountHeading: "Your account",
    pending: code => `Your code ${code} is waiting for you. Sign in to check it.`,
    pendingGeneric: "Sign in to check and redeem codes.",
    heading: "Your code",
    empty: "Enter your code below.",
    checking: "Checking code …",
    found: "Valid code:",
    notFound: "This code was not found or is no longer valid.",
    error: "The code could not be checked right now. Please try again later.",
    validUntil: "Valid until",
    invalid: "This code is not valid. Use 3 to 64 characters without spaces or slashes.",
    inputLabel: "Enter a code", submit: "Check code",
    copy: "Copy code", copied: "Copied!", copyFailed: "Could not copy"
  }
}[lang];

const $ = selector => document.querySelector(selector);
const validCode = value => /^[^\s/]{3,64}$/.test(value) && value !== "." && value !== ".." && !/^__.*__$/.test(value);

let currentCode = (new URLSearchParams(window.location.search).get("code") || "").trim();
let lookupId = 0;
let ready = false;

/* hero + static texts */
const hero = $(".subpage-hero");
hero.querySelector(".eyebrow").textContent = copy.eyebrow;
const heading = hero.querySelector("h1");
const accent = document.createElement("span");
accent.style.color = "var(--accent)";
accent.textContent = copy.title[1];
heading.replaceChildren(copy.title[0], document.createElement("br"), accent);
hero.lastElementChild.textContent = copy.intro;
$("[data-account-heading]").textContent = copy.accountHeading;
$("[data-redeem-heading]").textContent = copy.heading;
$("[data-redeem-form-label]").textContent = copy.inputLabel;
$("[data-redeem-submit]").textContent = copy.submit;
$("[data-redeem-copy]").textContent = copy.copy;

const area = $("[data-redeem-area]");
const status = $("[data-redeem-status]");
const result = $("[data-redeem-result]");
const details = $("[data-redeem-details]");
const output = $("[data-redeem-code]");
const input = $("#redeem-input");
const pending = $("[data-redeem-pending]");

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("is-error", isError);
}
const localized = value => {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") return value[lang] || value.en || value.de || "";
  return "";
};

async function lookup(code) {
  try {
    const snapshot = await getDoc(doc(db, "codes", code));
    return snapshot.exists() ? { status: "found", data: snapshot.data() } : { status: "notfound" };
  } catch (error) {
    // Missing, inactive and expired codes are all rejected by the security rules, so they look the same.
    if (error && (error.code === "permission-denied" || error.code === "not-found")) return { status: "notfound" };
    console.error("Could not look up the redeem code.", error);
    return { status: "error" };
  }
}

async function runLookup() {
  const mine = ++lookupId;
  result.hidden = true;
  details.hidden = true;
  const code = currentCode;
  if (!code) return setStatus(copy.empty);
  input.value = code.slice(0, 64);
  if (!validCode(code)) return setStatus(copy.invalid, true);
  setStatus(copy.checking);
  const outcome = await lookup(code);
  if (mine !== lookupId) return;
  if (outcome.status === "found") {
    setStatus(copy.found);
    output.textContent = code;
    result.hidden = false;
    const data = outcome.data || {};
    const title = localized(data.title);
    const description = localized(data.description);
    const titleEl = $("[data-redeem-title]");
    const descriptionEl = $("[data-redeem-description]");
    const expiryEl = $("[data-redeem-expiry]");
    titleEl.textContent = title;
    descriptionEl.textContent = description;
    titleEl.hidden = !title;
    descriptionEl.hidden = !description;
    const expiresAt = data.expiresAt && typeof data.expiresAt.toDate === "function" ? data.expiresAt.toDate() : null;
    expiryEl.hidden = !expiresAt;
    if (expiresAt) expiryEl.textContent = `${copy.validUntil} ${expiresAt.toLocaleDateString(lang === "de" ? "de-DE" : "en-US", { dateStyle: "long" })}`;
    details.hidden = !(title || description || expiresAt);
  } else if (outcome.status === "notfound") {
    setStatus(copy.notFound, true);
  } else {
    setStatus(copy.error, true);
  }
}

mountAccount($("[data-account]"), {
  continuePath: "/redeem/",
  onSession(session) {
    ready = Boolean(session.user && session.verified && !session.ban);
    area.hidden = !ready;
    const waiting = session.user === null;
    pending.hidden = !waiting;
    if (waiting) pending.textContent = validCode(currentCode) ? copy.pending(currentCode) : copy.pendingGeneric;
    if (ready) runLookup();
    else { lookupId += 1; }
  }
});

$("[data-redeem-form]").addEventListener("submit", event => {
  event.preventDefault();
  currentCode = input.value.trim();
  const url = new URL(window.location.href);
  if (currentCode) url.searchParams.set("code", currentCode);
  else url.searchParams.delete("code");
  window.history.replaceState({}, "", url);
  if (ready) runLookup();
});

const copyButton = $("[data-redeem-copy]");
copyButton.addEventListener("click", async () => {
  let label = copy.copied;
  try {
    await navigator.clipboard.writeText(output.textContent);
  } catch (error) {
    label = copy.copyFailed;
  }
  copyButton.textContent = label;
  window.setTimeout(() => { copyButton.textContent = copy.copy; }, 2000);
});
