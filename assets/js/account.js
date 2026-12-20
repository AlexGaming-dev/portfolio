// Shared account UI: session handling, sign-in panel (e-mail, phone, Google, GitHub), moderation state.
import {
  auth, db, lang,
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
  sendEmailVerification, sendPasswordResetEmail, signInWithPopup, GoogleAuthProvider, GithubAuthProvider,
  RecaptchaVerifier, signInWithPhoneNumber,
  doc, getDoc, setDoc, updateDoc, serverTimestamp
} from "./firebase-core.js";

export { lang };

const iconSprite = new URL("../icons.svg", import.meta.url).href;
const profileUrl = new URL("../../profile/", import.meta.url).href;
const contactUrl = new URL("../../contact/", import.meta.url).href;
const privacyUrl = new URL("../../privacy/", import.meta.url).href;
const SVG_NS = "http://www.w3.org/2000/svg";

/* ---------- small DOM helper (text only, never innerHTML) ---------- */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

function providerIcon(name) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "ui-icon");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `${iconSprite}#${name}`);
  svg.append(use);
  return svg;
}

// Blue "verified" seal (16-point rounded star with a check mark).
export function verifiedBadge(label) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "verified-badge");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  const title = document.createElementNS(SVG_NS, "title");
  title.textContent = label;
  const seal = document.createElementNS(SVG_NS, "path");
  seal.setAttribute("d", "M12.00 1.30 L14.36 3.21 L17.35 2.73 L18.43 5.57 L21.27 6.65 L20.79 9.64 L22.70 12.00 L20.79 14.36 L21.27 17.35 L18.43 18.43 L17.35 21.27 L14.36 20.79 L12.00 22.70 L9.64 20.79 L6.65 21.27 L5.57 18.43 L2.73 17.35 L3.21 14.36 L1.30 12.00 L3.21 9.64 L2.73 6.65 L5.57 5.57 L6.65 2.73 L9.64 3.21 Z");
  seal.setAttribute("fill", "#1E90C4");
  seal.setAttribute("stroke", "#1E90C4");
  seal.setAttribute("stroke-width", "1.2");
  seal.setAttribute("stroke-linejoin", "round");
  const check = document.createElementNS(SVG_NS, "path");
  check.setAttribute("d", "M7.8 12.3 L10.9 15.3 L16.6 9");
  check.setAttribute("fill", "none");
  check.setAttribute("stroke", "#fff");
  check.setAttribute("stroke-width", "2.2");
  check.setAttribute("stroke-linecap", "round");
  check.setAttribute("stroke-linejoin", "round");
  svg.append(title, seal, check);
  return svg;
}

export function formatDate(date, withTime = false) {
  return date.toLocaleString(lang === "de" ? "de-DE" : "en-US", withTime
    ? { dateStyle: "long", timeStyle: "short" }
    : { dateStyle: "long" });
}

/* ---------- texts ---------- */
const dict = {
  de: {
    loading: "Wird geladen …",
    tabSignIn: "Anmelden", tabRegister: "Konto erstellen",
    continueWith: "Weiter mit", orEmail: "oder mit E-Mail",
    google: "Google", github: "GitHub", phone: "Telefonnummer",
    email: "E-Mail-Adresse", password: "Passwort", newPassword: "Passwort (mindestens 8 Zeichen)",
    signIn: "Anmelden", register: "Konto erstellen", signOut: "Abmelden", working: "Einen Moment …",
    forgot: "Passwort vergessen?", back: "Zurück zur Anmeldung",
    resetHeading: "Passwort zurücksetzen",
    resetIntro: "Gib deine E-Mail-Adresse ein. Wir senden dir einen Link, mit dem du ein neues Passwort festlegst.",
    resetSend: "Link senden",
    resetDone: "Falls zu dieser Adresse ein Konto existiert, haben wir dir eine E-Mail geschickt. Schau auch im Spam-Ordner nach.",
    consentBefore: "Mit dem Erstellen eines Kontos bestätigst du, die ", consentLink: "Datenschutzerklärung", consentAfter: " gelesen zu haben.",
    phoneHeading: "Mit Telefonnummer anmelden",
    phoneIntro: "Wir senden dir einen Bestätigungscode per SMS. Gib die Nummer mit Ländervorwahl ein, zum Beispiel +49 151 23456789.",
    phoneLabel: "Telefonnummer", phoneSend: "Code senden",
    phoneNote: "Je nach Mobilfunktarif können SMS-Gebühren anfallen. Die Anmeldung per Telefonnummer ist weniger sicher als eine E-Mail-Anmeldung, weil Nummern den Besitzer wechseln können.",
    codeIntro: n => `Wir haben einen Code an ${n} geschickt.`, codeLabel: "6-stelliger Code", codeSubmit: "Bestätigen", codeChange: "Andere Nummer verwenden",
    verifyHeading: "Bestätige deine E-Mail-Adresse",
    verifyBody: a => `Wir haben einen Bestätigungslink an ${a} geschickt. Öffne die E-Mail und klicke auf den Link. Danach geht es hier weiter.`,
    verifyDone: "Ich habe bestätigt", verifyResend: "Link erneut senden",
    verifySent: "Die E-Mail ist unterwegs. Schau auch im Spam-Ordner nach.",
    verifyWait: "Bitte warte einen Moment, bevor du erneut sendest.",
    verifyPending: "Die Adresse ist noch nicht bestätigt. Prüfe dein Postfach.",
    verifyOther: "Mit anderem Konto anmelden",
    signedInAs: "Angemeldet als", account: "deinem Konto", myProfile: "Mein Profil",
    bannedHeading: "Dein Konto ist gesperrt",
    bannedPermanent: "Die Sperre gilt unbefristet.",
    bannedUntil: d => `Die Sperre gilt bis ${d}.`,
    bannedReason: "Grund:",
    bannedContact: "Wenn du glaubst, dass das ein Irrtum ist, melde dich über die Kontaktseite.",
    contact: "Kontakt aufnehmen",
    errors: {
      "auth/invalid-credential": "E-Mail oder Passwort stimmt nicht.",
      "auth/invalid-login-credentials": "E-Mail oder Passwort stimmt nicht.",
      "auth/wrong-password": "E-Mail oder Passwort stimmt nicht.",
      "auth/user-not-found": "E-Mail oder Passwort stimmt nicht.",
      "auth/invalid-email": "Diese E-Mail-Adresse ist ungültig.",
      "auth/missing-email": "Bitte gib deine E-Mail-Adresse ein.",
      "auth/email-already-in-use": "Zu dieser Adresse gibt es schon ein Konto. Melde dich stattdessen an.",
      "auth/weak-password": "Das Passwort ist zu schwach. Nutze mindestens 8 Zeichen.",
      "auth/password-does-not-meet-requirements": "Das Passwort erfüllt die Anforderungen nicht. Nutze mindestens 8 Zeichen.",
      "auth/missing-password": "Bitte gib ein Passwort ein.",
      "auth/too-many-requests": "Zu viele Versuche. Warte kurz und versuche es erneut.",
      "auth/network-request-failed": "Keine Verbindung. Prüfe dein Internet und versuche es erneut.",
      "auth/user-disabled": "Dieses Konto ist deaktiviert.",
      "auth/operation-not-allowed": "Diese Anmeldemethode ist noch nicht aktiviert.",
      "auth/account-exists-with-different-credential": "Zu dieser E-Mail-Adresse gibt es schon ein Konto mit einer anderen Anmeldemethode. Melde dich damit an.",
      "auth/popup-blocked": "Dein Browser hat das Anmeldefenster blockiert. Erlaube Pop-ups für diese Seite.",
      "auth/unauthorized-domain": "Diese Domain ist in Firebase noch nicht freigegeben.",
      "auth/invalid-phone-number": "Diese Telefonnummer ist ungültig. Nutze das Format +49 151 23456789.",
      "auth/missing-phone-number": "Bitte gib deine Telefonnummer ein.",
      "auth/invalid-verification-code": "Der Code stimmt nicht.",
      "auth/missing-verification-code": "Bitte gib den Code aus der SMS ein.",
      "auth/code-expired": "Der Code ist abgelaufen. Fordere einen neuen an.",
      "auth/quota-exceeded": "Heute können keine weiteren SMS verschickt werden. Versuche es später erneut oder nutze eine andere Methode.",
      "auth/captcha-check-failed": "Die Sicherheitsprüfung ist fehlgeschlagen. Lade die Seite neu und versuche es erneut.",
      default: "Etwas ist schiefgelaufen. Bitte versuche es später erneut."
    }
  },
  en: {
    loading: "Loading …",
    tabSignIn: "Sign in", tabRegister: "Create account",
    continueWith: "Continue with", orEmail: "or with e-mail",
    google: "Google", github: "GitHub", phone: "Phone number",
    email: "E-mail address", password: "Password", newPassword: "Password (at least 8 characters)",
    signIn: "Sign in", register: "Create account", signOut: "Sign out", working: "One moment …",
    forgot: "Forgot password?", back: "Back to sign in",
    resetHeading: "Reset your password",
    resetIntro: "Enter your e-mail address. We will send you a link to choose a new password.",
    resetSend: "Send link",
    resetDone: "If an account exists for this address, we have sent you an e-mail. Check your spam folder too.",
    consentBefore: "By creating an account you confirm that you have read the ", consentLink: "privacy policy", consentAfter: ".",
    phoneHeading: "Sign in with your phone number",
    phoneIntro: "We will text you a verification code. Enter your number with country code, for example +1 650 555 0134.",
    phoneLabel: "Phone number", phoneSend: "Send code",
    phoneNote: "Your carrier may charge for SMS messages. Phone sign-in is less secure than e-mail sign-in because phone numbers can change hands.",
    codeIntro: n => `We sent a code to ${n}.`, codeLabel: "6-digit code", codeSubmit: "Verify", codeChange: "Use a different number",
    verifyHeading: "Confirm your e-mail address",
    verifyBody: a => `We sent a confirmation link to ${a}. Open the e-mail and click the link. Then continue here.`,
    verifyDone: "I have confirmed", verifyResend: "Resend link",
    verifySent: "The e-mail is on its way. Check your spam folder too.",
    verifyWait: "Please wait a moment before sending again.",
    verifyPending: "This address is not confirmed yet. Check your inbox.",
    verifyOther: "Sign in with another account",
    signedInAs: "Signed in as", account: "your account", myProfile: "My profile",
    bannedHeading: "Your account is suspended",
    bannedPermanent: "The suspension is permanent.",
    bannedUntil: d => `The suspension lasts until ${d}.`,
    bannedReason: "Reason:",
    bannedContact: "If you think this is a mistake, get in touch via the contact page.",
    contact: "Get in touch",
    errors: {
      "auth/invalid-credential": "E-mail or password is incorrect.",
      "auth/invalid-login-credentials": "E-mail or password is incorrect.",
      "auth/wrong-password": "E-mail or password is incorrect.",
      "auth/user-not-found": "E-mail or password is incorrect.",
      "auth/invalid-email": "This e-mail address is not valid.",
      "auth/missing-email": "Please enter your e-mail address.",
      "auth/email-already-in-use": "An account with this address already exists. Sign in instead.",
      "auth/weak-password": "That password is too weak. Use at least 8 characters.",
      "auth/password-does-not-meet-requirements": "The password does not meet the requirements. Use at least 8 characters.",
      "auth/missing-password": "Please enter a password.",
      "auth/too-many-requests": "Too many attempts. Wait a moment and try again.",
      "auth/network-request-failed": "No connection. Check your internet and try again.",
      "auth/user-disabled": "This account has been disabled.",
      "auth/operation-not-allowed": "This sign-in method is not enabled yet.",
      "auth/account-exists-with-different-credential": "An account with this e-mail address already exists with a different sign-in method. Use that one.",
      "auth/popup-blocked": "Your browser blocked the sign-in window. Allow pop-ups for this site.",
      "auth/unauthorized-domain": "This domain has not been authorized in Firebase yet.",
      "auth/invalid-phone-number": "This phone number is not valid. Use a format like +1 650 555 0134.",
      "auth/missing-phone-number": "Please enter your phone number.",
      "auth/invalid-verification-code": "The code is incorrect.",
      "auth/missing-verification-code": "Please enter the code from the SMS.",
      "auth/code-expired": "The code has expired. Request a new one.",
      "auth/quota-exceeded": "No more SMS messages can be sent today. Try again later or use another method.",
      "auth/captcha-check-failed": "The security check failed. Reload the page and try again.",
      default: "Something went wrong. Please try again later."
    }
  }
};
export const t = dict[lang];

const silentErrors = new Set(["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"]);
export function authError(error) {
  const code = error && error.code;
  if (silentErrors.has(code)) return "";
  return t.errors[code] || t.errors.default;
}

/* ---------- session ---------- */
export const isVerified = user => Boolean(user && (user.emailVerified || user.phoneNumber));

export function banOf(data) {
  if (!data) return null;
  if (data.banned === true) return { permanent: true, until: null, reason: data.banReason || "" };
  const until = data.bannedUntil && typeof data.bannedUntil.toDate === "function" ? data.bannedUntil.toDate() : null;
  if (until && until.getTime() > Date.now()) return { permanent: false, until, reason: data.banReason || "" };
  return null;
}

async function syncUserDoc(user) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    const record = { createdAt: serverTimestamp() };
    if (user.email) record.email = user.email;
    if (user.phoneNumber) record.phone = user.phoneNumber;
    await setDoc(ref, record);
    return (await getDoc(ref)).data();
  }
  const data = snap.data();
  const patch = {};
  if (user.email && data.email !== user.email) patch.email = user.email;
  if (user.phoneNumber && data.phone !== user.phoneNumber) patch.phone = user.phoneNumber;
  if (Object.keys(patch).length) {
    await updateDoc(ref, patch);
    Object.assign(data, patch);
  }
  return data;
}

// onChange receives {user, verified, userData, ban}; user is null when signed out.
export function createSession(onChange) {
  let sequence = 0;
  async function publish(user) {
    const mine = ++sequence;
    if (!user) return onChange({ user: null, verified: false, userData: null, ban: null });
    let userData = null;
    try {
      userData = await syncUserDoc(user);
    } catch (error) {
      console.warn("Could not sync the user record.", error);
    }
    if (mine !== sequence) return;
    onChange({ user, verified: isVerified(user), userData, ban: banOf(userData) });
  }
  onAuthStateChanged(auth, user => { publish(user); });
  return {
    async refresh() {
      const user = auth.currentUser;
      if (user) {
        await user.reload();
        await user.getIdToken(true);
      }
      await publish(auth.currentUser);
    }
  };
}

/* ---------- sign-in panel ---------- */
export function mountAccount(container, options = {}) {
  const continuePath = options.continuePath || "/redeem/";
  let mode = "signin";          // signin | register | reset | phone
  let phoneStep = "enter";      // enter | code
  let phoneNumber = "";
  let confirmation = null;
  let verifier = null;
  let resendAt = 0;
  let notice = "";
  let session = { user: undefined };

  const controller = createSession(next => {
    session = next;
    if (next.user) { mode = "signin"; phoneStep = "enter"; confirmation = null; }
    else notice = "";
    render();
    if (options.onSession) options.onSession(next);
  });

  const actionSettings = () => ({
    url: new URL(continuePath, window.location.origin).href + (lang === "de" ? "?lang=de" : "")
  });
  const field = (id, label, input) => h("div", { class: "form-field" }, h("label", { for: id }, label), input);
  const statusLine = () => h("p", { class: "auth-status", role: "status", "aria-live": "polite" });
  function say(el, message, kind = "") {
    el.textContent = message;
    el.className = "auth-status" + (kind ? ` is-${kind}` : "");
  }
  function clearVerifier() {
    try { if (verifier) verifier.clear(); } catch (error) { /* element already gone */ }
    verifier = null;
  }
  function render() {
    clearVerifier();
    container.replaceChildren(view());
  }
  const switchMode = next => () => { mode = next; phoneStep = "enter"; notice = ""; render(); };

  function view() {
    if (session.user === undefined) return h("p", { class: "auth-status", role: "status" }, t.loading);
    if (!session.user) return signedOutView();
    if (session.ban) return bannedView();
    if (!session.verified) return verifyView();
    return signedInView();
  }

  /* signed out */
  function providerButton(name, label, handler, icon) {
    return h("button", { class: "auth-provider", type: "button", onClick: handler }, icon ? providerIcon(icon) : null, h("span", {}, label));
  }
  async function popupSignIn(makeProvider, statusEl) {
    say(statusEl, t.working);
    try {
      await signInWithPopup(auth, makeProvider());
    } catch (error) {
      say(statusEl, authError(error), "error");
    }
  }
  function signedOutView() {
    const card = h("div", { class: "auth-card" });
    if (mode === "reset") return card.appendChild(resetForm()), card;
    if (mode === "phone") return card.appendChild(phoneView()), card;

    const status = statusLine();
    const tab = (id, label) => h("button", {
      class: "auth-tab", type: "button", role: "tab", "aria-selected": String(mode === id), onClick: switchMode(id)
    }, label);
    const google = () => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" }); return p; };
    const github = () => { const p = new GithubAuthProvider(); p.addScope("user:email"); return p; };
    card.append(
      h("div", { class: "auth-tabs", role: "tablist" }, tab("signin", t.tabSignIn), tab("register", t.tabRegister)),
      h("p", { class: "auth-label" }, t.continueWith),
      h("div", { class: "auth-providers" },
        providerButton("google", t.google, () => popupSignIn(google, status), "google"),
        providerButton("github", t.github, () => popupSignIn(github, status), "github"),
        providerButton("phone", t.phone, switchMode("phone"))
      ),
      h("p", { class: "auth-divider" }, t.orEmail),
      emailForm(mode === "register", status),
      status
    );
    return card;
  }

  function emailForm(isRegister, status) {
    const email = h("input", { id: "auth-email", type: "email", name: "email", autocomplete: "email", required: true });
    const password = h("input", {
      id: "auth-password", type: "password", name: "password", required: true,
      autocomplete: isRegister ? "new-password" : "current-password", minlength: isRegister ? 8 : null
    });
    const submit = h("button", { class: "button button-primary", type: "submit" }, isRegister ? t.register : t.signIn);
    const form = h("form", {
      class: "contact-form auth-form",
      onSubmit: async event => {
        event.preventDefault();
        if (isRegister && password.value.length < 8) return say(status, t.errors["auth/weak-password"], "error");
        say(status, t.working);
        submit.disabled = true;
        try {
          if (isRegister) {
            const credential = await createUserWithEmailAndPassword(auth, email.value.trim(), password.value);
            try {
              await sendEmailVerification(credential.user, actionSettings());
              resendAt = Date.now() + 60000;
              notice = t.verifySent;
            } catch (error) {
              console.warn("Could not send the verification e-mail.", error);
            }
          } else {
            await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
          }
        } catch (error) {
          say(status, authError(error), "error");
          submit.disabled = false;
        }
      }
    },
      field("auth-email", t.email, email),
      field("auth-password", isRegister ? t.newPassword : t.password, password),
      submit,
      isRegister
        ? h("p", { class: "auth-note" }, t.consentBefore, h("a", { class: "inline-link", href: privacyUrl, target: "_blank", rel: "noopener" }, t.consentLink), t.consentAfter)
        : h("button", { class: "auth-link", type: "button", onClick: switchMode("reset") }, t.forgot)
    );
    return form;
  }

  function resetForm() {
    const status = statusLine();
    const email = h("input", { id: "auth-reset-email", type: "email", autocomplete: "email", required: true });
    const submit = h("button", { class: "button button-primary", type: "submit" }, t.resetSend);
    return h("div", {},
      h("h3", {}, t.resetHeading),
      h("p", { class: "auth-note" }, t.resetIntro),
      h("form", {
        class: "contact-form auth-form",
        onSubmit: async event => {
          event.preventDefault();
          say(status, t.working);
          submit.disabled = true;
          try {
            await sendPasswordResetEmail(auth, email.value.trim(), actionSettings());
            say(status, t.resetDone, "ok");
          } catch (error) {
            // Never reveal whether an account exists.
            if (error && error.code === "auth/user-not-found") say(status, t.resetDone, "ok");
            else { say(status, authError(error), "error"); submit.disabled = false; }
          }
        }
      }, field("auth-reset-email", t.email, email), submit, status),
      h("button", { class: "auth-link", type: "button", onClick: switchMode("signin") }, t.back)
    );
  }

  function phoneView() {
    const status = statusLine();
    if (phoneStep === "code" && confirmation) {
      const code = h("input", { id: "auth-code", type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: 6, pattern: "[0-9]{6}", required: true });
      const submit = h("button", { class: "button button-primary", type: "submit" }, t.codeSubmit);
      return h("div", {},
        h("h3", {}, t.phoneHeading),
        h("p", { class: "auth-note" }, t.codeIntro(phoneNumber)),
        h("form", {
          class: "contact-form auth-form",
          onSubmit: async event => {
            event.preventDefault();
            say(status, t.working);
            submit.disabled = true;
            try {
              await confirmation.confirm(code.value.trim());
            } catch (error) {
              say(status, authError(error), "error");
              submit.disabled = false;
            }
          }
        }, field("auth-code", t.codeLabel, code), submit, status),
        h("button", { class: "auth-link", type: "button", onClick: () => { phoneStep = "enter"; confirmation = null; render(); } }, t.codeChange)
      );
    }

    const number = h("input", { id: "auth-phone", type: "tel", autocomplete: "tel", placeholder: "+49 151 23456789", value: phoneNumber, required: true });
    const submit = h("button", { id: "auth-phone-send", class: "button button-primary", type: "submit" }, t.phoneSend);
    return h("div", {},
      h("h3", {}, t.phoneHeading),
      h("p", { class: "auth-note" }, t.phoneIntro),
      h("form", {
        class: "contact-form auth-form",
        onSubmit: async event => {
          event.preventDefault();
          let value = number.value.replace(/[\s().-]/g, "");
          if (value.startsWith("00")) value = "+" + value.slice(2);
          if (!/^\+[1-9]\d{6,14}$/.test(value)) return say(status, t.errors["auth/invalid-phone-number"], "error");
          say(status, t.working);
          submit.disabled = true;
          try {
            if (!verifier) verifier = new RecaptchaVerifier(auth, submit, { size: "invisible" });
            confirmation = await signInWithPhoneNumber(auth, value, verifier);
            phoneNumber = value;
            phoneStep = "code";
            render();
          } catch (error) {
            clearVerifier();
            say(status, authError(error), "error");
            submit.disabled = false;
          }
        }
      }, field("auth-phone", t.phoneLabel, number), submit, status),
      h("p", { class: "auth-note" }, t.phoneNote),
      h("button", { class: "auth-link", type: "button", onClick: switchMode("signin") }, t.back)
    );
  }

  /* signed in but e-mail not confirmed */
  function verifyView() {
    const status = statusLine();
    if (notice) { status.textContent = notice; status.className = "auth-status is-ok"; }
    return h("div", { class: "auth-card" },
      h("h3", {}, t.verifyHeading),
      h("p", {}, t.verifyBody(session.user.email || "")),
      h("div", { class: "auth-actions" },
        h("button", {
          class: "button button-primary", type: "button",
          onClick: async () => {
            await controller.refresh();
            if (!session.verified) { notice = t.verifyPending; render(); }
          }
        }, t.verifyDone),
        h("button", {
          class: "button", type: "button",
          onClick: async () => {
            if (Date.now() < resendAt) return say(status, t.verifyWait, "error");
            try {
              await sendEmailVerification(auth.currentUser, actionSettings());
              resendAt = Date.now() + 60000;
              say(status, t.verifySent, "ok");
            } catch (error) {
              say(status, authError(error), "error");
            }
          }
        }, t.verifyResend)
      ),
      status,
      h("button", { class: "auth-link", type: "button", onClick: () => { notice = ""; signOut(auth); } }, t.verifyOther)
    );
  }

  function bannedView() {
    const ban = session.ban;
    return h("div", { class: "auth-card auth-card-banned" },
      h("h3", {}, t.bannedHeading),
      h("p", {}, ban.permanent ? t.bannedPermanent : t.bannedUntil(formatDate(ban.until, true))),
      ban.reason ? h("p", {}, h("strong", {}, t.bannedReason + " "), ban.reason) : null,
      h("p", { class: "auth-note" }, t.bannedContact),
      h("div", { class: "auth-actions" },
        h("a", { class: "button button-primary", href: contactUrl }, t.contact),
        h("button", { class: "button", type: "button", onClick: () => signOut(auth) }, t.signOut)
      )
    );
  }

  function signedInView() {
    const user = session.user;
    return h("div", { class: "auth-card auth-card-signed" },
      h("p", { class: "auth-who" }, t.signedInAs + " ", h("strong", {}, user.email || user.phoneNumber || t.account)),
      h("div", { class: "auth-actions" },
        options.profileLink === false ? null : h("a", { class: "button button-primary", href: profileUrl }, t.myProfile),
        h("button", { class: "button", type: "button", onClick: () => signOut(auth) }, t.signOut)
      )
    );
  }

  render();
  return { refresh: controller.refresh, get session() { return session; } };
}
