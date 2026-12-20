// Handles the links in Firebase e-mails (verify e-mail, reset password, recover e-mail) on our own branded page.
import { auth, lang, applyActionCode, checkActionCode, verifyPasswordResetCode, confirmPasswordReset } from "./firebase-core.js";
import { h, t as authText, authError } from "./account.js";

const copy = {
  de: {
    eyebrow: "KONTO",
    working: "Einen Moment …",
    verify: { title: ["E-Mail", "bestätigen."], intro: "Wir bestätigen deine E-Mail-Adresse.", done: "Deine E-Mail-Adresse ist bestätigt. Du kannst jetzt loslegen.", button: "Weiter" },
    reset: {
      title: ["Neues", "Passwort."], intro: email => `Lege ein neues Passwort für ${email} fest.`,
      password: "Neues Passwort (mindestens 8 Zeichen)", repeat: "Passwort wiederholen", submit: "Passwort speichern",
      mismatch: "Die Passwörter stimmen nicht überein.",
      done: "Dein Passwort wurde geändert. Du kannst dich jetzt damit anmelden.", button: "Zur Anmeldung"
    },
    recover: {
      title: ["E-Mail", "wiederhergestellt."], intro: "Wir stellen deine bisherige E-Mail-Adresse wieder her.",
      done: email => `Deine E-Mail-Adresse wurde auf ${email} zurückgesetzt. Falls du die Änderung nicht selbst veranlasst hast, ändere jetzt dein Passwort.`,
      button: "Zur Anmeldung"
    },
    invalid: { title: ["Link", "ungültig."], intro: "Dieser Link kann nicht verwendet werden.", body: "Der Link ist ungültig oder abgelaufen. Fordere auf der Anmeldeseite einen neuen an.", button: "Zur Anmeldung" },
    errors: {
      "auth/expired-action-code": "Dieser Link ist abgelaufen. Fordere einen neuen an.",
      "auth/invalid-action-code": "Dieser Link ist ungültig oder wurde schon verwendet. Fordere einen neuen an."
    }
  },
  en: {
    eyebrow: "ACCOUNT",
    working: "One moment …",
    verify: { title: ["Confirm", "your e-mail."], intro: "We are confirming your e-mail address.", done: "Your e-mail address is confirmed. You are good to go.", button: "Continue" },
    reset: {
      title: ["New", "password."], intro: email => `Choose a new password for ${email}.`,
      password: "New password (at least 8 characters)", repeat: "Repeat password", submit: "Save password",
      mismatch: "The passwords do not match.",
      done: "Your password has been changed. You can now sign in with it.", button: "Go to sign-in"
    },
    recover: {
      title: ["E-mail", "restored."], intro: "We are restoring your previous e-mail address.",
      done: email => `Your e-mail address has been reset to ${email}. If you did not request the change yourself, change your password now.`,
      button: "Go to sign-in"
    },
    invalid: { title: ["Link", "invalid."], intro: "This link cannot be used.", body: "The link is invalid or has expired. Request a new one on the sign-in page.", button: "Go to sign-in" },
    errors: {
      "auth/expired-action-code": "This link has expired. Request a new one.",
      "auth/invalid-action-code": "This link is invalid or has already been used. Request a new one."
    }
  }
}[lang];

const $ = selector => document.querySelector(selector);
const panel = $("[data-action]");
const query = new URLSearchParams(window.location.search);
const mode = query.get("mode") || "";
const code = query.get("oobCode") || "";
let target = new URL("/redeem/", window.location.origin);
try {
  const requested = new URL(query.get("continueUrl") || "", window.location.origin);
  if (requested.origin === window.location.origin) target = requested;
} catch (error) { /* keep the default */ }
if (lang === "de" && !target.searchParams.has("lang")) target.searchParams.set("lang", "de");

// The one-time code stays in the address bar only while it is still needed (so the language switch keeps working).
function stripSecrets() {
  const cleaned = new URL(window.location.href);
  ["mode", "oobCode", "continueUrl", "apiKey"].forEach(key => cleaned.searchParams.delete(key));
  window.history.replaceState({}, "", cleaned);
}

function setHero(title, intro) {
  const hero = $(".subpage-hero");
  hero.querySelector(".eyebrow").textContent = copy.eyebrow;
  hero.querySelector("h1").replaceChildren(title[0], document.createElement("br"), h("span", { style: "color:var(--accent)" }, title[1]));
  hero.lastElementChild.textContent = intro;
}
const message = (text, kind = "") => h("p", { class: "auth-status" + (kind ? ` is-${kind}` : ""), role: "status" }, text);
const errorText = error => (error && copy.errors[error.code]) || authError(error);
const continueButton = label => h("a", { class: "button button-primary", href: target.href }, label);

function showInvalid(text) {
  stripSecrets();
  setHero(copy.invalid.title, copy.invalid.intro);
  panel.replaceChildren(message(text || copy.invalid.body, "error"), h("div", { class: "auth-actions" }, continueButton(copy.invalid.button)));
}

async function verifyEmail() {
  setHero(copy.verify.title, copy.verify.intro);
  panel.replaceChildren(message(copy.working));
  try {
    await applyActionCode(auth, code);
    stripSecrets();
    if (auth.currentUser) await auth.currentUser.reload().catch(() => {});
    panel.replaceChildren(message(copy.verify.done, "ok"), h("div", { class: "auth-actions" }, continueButton(copy.verify.button)));
  } catch (error) {
    showInvalid(errorText(error));
  }
}

async function resetPassword() {
  setHero(copy.reset.title, copy.working);
  let email;
  try {
    email = await verifyPasswordResetCode(auth, code);
  } catch (error) {
    return showInvalid(errorText(error));
  }
  setHero(copy.reset.title, copy.reset.intro(email));
  const password = h("input", { id: "act-password", type: "password", autocomplete: "new-password", minlength: 8, required: true });
  const repeat = h("input", { id: "act-repeat", type: "password", autocomplete: "new-password", minlength: 8, required: true });
  const status = message("");
  const submit = h("button", { class: "button button-primary", type: "submit" }, copy.reset.submit);
  const say = (text, kind) => { status.textContent = text; status.className = "auth-status" + (kind ? ` is-${kind}` : ""); };
  panel.replaceChildren(h("form", {
    class: "contact-form auth-form",
    onSubmit: async event => {
      event.preventDefault();
      if (password.value !== repeat.value) return say(copy.reset.mismatch, "error");
      if (password.value.length < 8) return say(authText.errors["auth/weak-password"], "error");
      say(copy.working);
      submit.disabled = true;
      try {
        await confirmPasswordReset(auth, code, password.value);
        stripSecrets();
        panel.replaceChildren(message(copy.reset.done, "ok"), h("div", { class: "auth-actions" }, continueButton(copy.reset.button)));
      } catch (error) {
        const expired = error && (error.code === "auth/expired-action-code" || error.code === "auth/invalid-action-code");
        if (expired) return showInvalid(errorText(error));
        say(errorText(error), "error");
        submit.disabled = false;
      }
    }
  },
    h("div", { class: "form-field" }, h("label", { for: "act-password" }, copy.reset.password), password),
    h("div", { class: "form-field" }, h("label", { for: "act-repeat" }, copy.reset.repeat), repeat),
    submit, status));
}

async function recoverEmail() {
  setHero(copy.recover.title, copy.recover.intro);
  panel.replaceChildren(message(copy.working));
  try {
    const info = await checkActionCode(auth, code);
    const restored = info && info.data && info.data.email;
    await applyActionCode(auth, code);
    stripSecrets();
    panel.replaceChildren(message(copy.recover.done(restored || ""), "ok"), h("div", { class: "auth-actions" }, continueButton(copy.recover.button)));
  } catch (error) {
    showInvalid(errorText(error));
  }
}

if (code && mode === "verifyEmail") verifyEmail();
else if (code && mode === "resetPassword") resetPassword();
else if (code && mode === "recoverEmail") recoverEmail();
else showInvalid();
