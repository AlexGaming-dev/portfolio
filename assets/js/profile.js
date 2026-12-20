// Profile pages: /profile/<handle> (public view) and /profile/ (create or edit your own profile).
import { db, lang, doc, getDoc, updateDoc, deleteField, serverTimestamp, writeBatch } from "./firebase-core.js";
import { h, mountAccount, createSession, verifiedBadge, formatDate } from "./account.js";

const PRESET = {
  handle: "alexgamingdev",
  uid: "mluwAgnX7RcgK9HU5ODdTkq5c2w2",
  displayName: "alexgamingdev",
  bio: {
    de: "Softwareentwickler und Content Creator. Projekte, Kanäle und alles Weitere findest du auf meiner Website.",
    en: "Software developer and content creator. Projects, channels and more live on my website."
  },
  website: "https://alexgaming.is-a.dev/"
};
const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const RESERVED = new Set(["admin", "administrator", "support", "staff", "moderator", "mod", "system", "root", "alexgaming", "profile", "redeem", "auth"]);

const copy = {
  de: {
    eyebrow: "PROFIL",
    ownTitle: ["Dein", "Profil."],
    ownIntro: "Melde dich an, um dein Profil zu erstellen oder zu bearbeiten.",
    createIntro: "Erstelle dein öffentliches Profil. Du erreichst es danach unter einer eigenen Adresse.",
    accountHeading: "Dein Konto",
    notFoundTitle: ["Profil nicht", "gefunden."],
    notFoundIntro: "Dieses Profil gibt es nicht oder es ist nicht verfügbar.",
    home: "Zur Startseite",
    verified: "Verifiziert",
    since: d => `Dabei seit ${d}`,
    edit: "Profil bearbeiten", cancel: "Abbrechen",
    createHeading: "Profil erstellen", editHeading: "Profil bearbeiten",
    handle: "Profilname", handleHint: "3 bis 24 Zeichen: Kleinbuchstaben, Ziffern, Bindestrich und Unterstrich. Du kannst ihn später nicht ändern.",
    handleLocked: "Dieser Profilname ist für dein Konto reserviert.",
    displayName: "Anzeigename", bio: "Über dich", website: "Website (optional, https://)",
    create: "Profil erstellen", save: "Änderungen speichern", remove: "Profil löschen",
    confirmRemove: "Dein Profil wirklich löschen? Der Profilname wird danach wieder frei.",
    saving: "Wird gespeichert …", saved: "Gespeichert.", removed: "Profil gelöscht.",
    errHandle: "Ungültiger Profilname. Nutze 3 bis 24 Zeichen: a–z, 0–9, - und _.",
    errReserved: "Dieser Profilname ist reserviert.",
    errTaken: "Dieser Profilname ist schon vergeben.",
    errName: "Bitte gib einen Anzeigenamen ein (höchstens 40 Zeichen).",
    errBio: "Der Text darf höchstens 280 Zeichen lang sein.",
    errWebsite: "Die Website muss mit https:// beginnen.",
    errDenied: "Das war nicht erlaubt. Ist dein Konto bestätigt und nicht gesperrt?",
    errGeneric: "Das hat nicht geklappt. Bitte versuche es später erneut.",
    loading: "Wird geladen …"
  },
  en: {
    eyebrow: "PROFILE",
    ownTitle: ["Your", "profile."],
    ownIntro: "Sign in to create or edit your profile.",
    createIntro: "Create your public profile. It will be available at its own address.",
    accountHeading: "Your account",
    notFoundTitle: ["Profile not", "found."],
    notFoundIntro: "This profile does not exist or is not available.",
    home: "Back to home",
    verified: "Verified",
    since: d => `Member since ${d}`,
    edit: "Edit profile", cancel: "Cancel",
    createHeading: "Create profile", editHeading: "Edit profile",
    handle: "Profile name", handleHint: "3 to 24 characters: lowercase letters, digits, hyphen and underscore. You cannot change it later.",
    handleLocked: "This profile name is reserved for your account.",
    displayName: "Display name", bio: "About you", website: "Website (optional, https://)",
    create: "Create profile", save: "Save changes", remove: "Delete profile",
    confirmRemove: "Really delete your profile? The profile name becomes available again.",
    saving: "Saving …", saved: "Saved.", removed: "Profile deleted.",
    errHandle: "Invalid profile name. Use 3 to 24 characters: a–z, 0–9, - and _.",
    errReserved: "This profile name is reserved.",
    errTaken: "This profile name is already taken.",
    errName: "Please enter a display name (at most 40 characters).",
    errBio: "The text can be at most 280 characters long.",
    errWebsite: "The website must start with https://.",
    errDenied: "That was not allowed. Is your account confirmed and not suspended?",
    errGeneric: "That did not work. Please try again later.",
    loading: "Loading …"
  }
}[lang];

const $ = selector => document.querySelector(selector);
const accountPanel = $("[data-profile-account]");
const viewPanel = $("[data-profile-view]");
const editorPanel = $("[data-profile-editor]");
$("[data-account-heading]").textContent = copy.accountHeading;

const requested = (new URLSearchParams(window.location.search).get("u") || "").trim().toLowerCase();
let session = { user: undefined };
let shown = null;        // {handle, data, preset} of the profile currently displayed
let editing = false;

/* ---------- helpers ---------- */
function setHero(title, intro) {
  const hero = $(".subpage-hero");
  hero.querySelector(".eyebrow").textContent = copy.eyebrow;
  const heading = hero.querySelector("h1");
  heading.replaceChildren(...(Array.isArray(title)
    ? [title[0], document.createElement("br"), h("span", { style: "color:var(--accent)" }, title[1])]
    : [title]));
  hero.lastElementChild.textContent = intro;
}
function setPath(handle) {
  const url = new URL(window.location.href);
  url.pathname = `/profile/${handle}`;
  url.searchParams.delete("u");
  window.history.replaceState({}, "", url);
}
function hide(...panels) { panels.forEach(panel => { panel.hidden = true; panel.replaceChildren(); }); }
const initials = name => (name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || "").join("") || "?").toUpperCase();
const isOwner = profile => Boolean(profile && session.user && session.verified && !session.ban && profile.data.uid === session.user.uid);

async function fetchProfile(handle) {
  if (!HANDLE_RE.test(handle)) return { status: "missing" };
  try {
    const snapshot = await getDoc(doc(db, "profiles", handle));
    if (snapshot.exists()) return { status: "found", handle, data: snapshot.data() };
  } catch (error) {
    if (error && error.code === "permission-denied") return { status: "missing" };   // owner is suspended
    console.error("Could not load the profile.", error);
    return { status: "error" };
  }
  if (handle === PRESET.handle) {
    return { status: "found", handle, preset: true, data: { uid: PRESET.uid, handle, displayName: PRESET.displayName, bio: PRESET.bio[lang], website: PRESET.website } };
  }
  return { status: "missing" };
}

/* ---------- public view ---------- */
function renderView(profile) {
  const { data } = profile;
  shown = profile;
  editing = false;
  hide(editorPanel);
  document.title = `${data.displayName} (@${profile.handle}) | alexgamingdev`;
  const heading = h("span", {}, data.displayName);
  setHero("", `@${profile.handle}`);
  const h1 = $(".subpage-hero h1");
  h1.replaceChildren(heading);
  if (data.verified === true) h1.append(" ", verifiedBadge(copy.verified));

  const card = h("div", { class: "acct-profile" },
    h("div", { class: "acct-avatar", "aria-hidden": "true" }, initials(data.displayName)),
    h("div", { class: "acct-body" },
      data.bio ? h("p", { class: "acct-bio" }, data.bio) : null,
      websiteLink(data.website),
      !profile.preset && data.createdAt && typeof data.createdAt.toDate === "function"
        ? h("p", { class: "acct-meta" }, copy.since(new Date(data.createdAt.toDate()).toLocaleDateString(lang === "de" ? "de-DE" : "en-US", { month: "long", year: "numeric" })))
        : null,
      isOwner(profile) ? h("div", { class: "auth-actions" }, h("button", { class: "button button-primary", type: "button", onClick: () => renderEditor(profile) }, copy.edit)) : null
    )
  );
  viewPanel.replaceChildren(card);
  viewPanel.hidden = false;
}

function websiteLink(website) {
  if (!website) return null;
  try {
    const url = new URL(website);
    if (url.protocol !== "https:") return null;
    const label = url.host + (url.pathname !== "/" ? url.pathname : "");
    return h("p", {}, h("a", { class: "inline-link", href: url.href, target: "_blank", rel: "nofollow noopener noreferrer ugc" }, label.length > 48 ? label.slice(0, 47) + "…" : label));
  } catch (error) {
    return null;
  }
}

function renderMissing() {
  shown = null;
  hide(viewPanel, editorPanel);
  setHero(copy.notFoundTitle, copy.notFoundIntro);
  viewPanel.replaceChildren(h("a", { class: "button button-primary", href: new URL("../../", import.meta.url).href }, copy.home));
  viewPanel.hidden = false;
}

/* ---------- editor ---------- */
function renderEditor(profile) {
  editing = true;
  const creating = !profile || profile.preset;
  const claimsPreset = session.user && session.user.uid === PRESET.uid;
  const base = profile ? profile.data : {};
  const lockedHandle = claimsPreset && creating ? PRESET.handle : null;

  const handleInput = h("input", { id: "pf-handle", type: "text", maxlength: 24, autocomplete: "off", spellcheck: "false", autocapitalize: "none", value: lockedHandle || "", readonly: Boolean(lockedHandle), required: true });
  const nameInput = h("input", { id: "pf-name", type: "text", maxlength: 40, required: true, value: base.displayName || "" });
  const bioInput = h("textarea", { id: "pf-bio", maxlength: 280, rows: 4 });
  bioInput.value = base.bio || "";
  const siteInput = h("input", { id: "pf-site", type: "url", maxlength: 200, placeholder: "https://", value: base.website || "" });
  const counter = h("span", { class: "acct-counter" }, `${bioInput.value.length}/280`);
  bioInput.addEventListener("input", () => { counter.textContent = `${bioInput.value.length}/280`; });
  const status = h("p", { class: "auth-status", role: "status", "aria-live": "polite" });
  const submit = h("button", { class: "button button-primary", type: "submit" }, creating ? copy.create : copy.save);
  const say = (message, kind = "") => { status.textContent = message; status.className = "auth-status" + (kind ? ` is-${kind}` : ""); };
  const field = (id, label, control, hint) => h("div", { class: "form-field" }, h("label", { for: id }, label), control, hint ? h("p", { class: "auth-note" }, hint) : null);

  const form = h("form", {
    class: "contact-form",
    onSubmit: async event => {
      event.preventDefault();
      const handle = (creating ? handleInput.value : profile.handle).trim().toLowerCase();
      const displayName = nameInput.value.trim();
      const bio = bioInput.value.trim();
      const website = siteInput.value.trim();
      if (creating) {
        if (!HANDLE_RE.test(handle)) return say(copy.errHandle, "error");
        if (RESERVED.has(handle) || (handle === PRESET.handle && session.user.uid !== PRESET.uid)) return say(copy.errReserved, "error");
      }
      if (!displayName || displayName.length > 40) return say(copy.errName, "error");
      if (bio.length > 280) return say(copy.errBio, "error");
      if (website && !/^https:\/\/\S{3,200}$/.test(website)) return say(copy.errWebsite, "error");

      say(copy.saving);
      submit.disabled = true;
      try {
        const uid = session.user.uid;
        if (creating) {
          const existing = await getDoc(doc(db, "profiles", handle)).then(s => s.exists(), () => true);
          if (existing && !(profile && profile.preset && handle === PRESET.handle)) { say(copy.errTaken, "error"); submit.disabled = false; return; }
          if (session.userData && session.userData.handle) await updateDoc(doc(db, "users", uid), { handle: deleteField() });
          const batch = writeBatch(db);
          batch.set(doc(db, "profiles", handle), { uid, handle, displayName, bio, website, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
          batch.update(doc(db, "users", uid), { handle });
          await batch.commit();
          if (session.userData) session.userData.handle = handle;
        } else {
          await updateDoc(doc(db, "profiles", handle), { displayName, bio, website, updatedAt: serverTimestamp() });
        }
        const next = await fetchProfile(handle);
        if (next.status === "found") { setPath(handle); renderView(next); } else say(copy.saved, "ok");
      } catch (error) {
        console.error("Could not save the profile.", error);
        say(error && error.code === "permission-denied" ? copy.errDenied : copy.errGeneric, "error");
        submit.disabled = false;
      }
    }
  },
    h("h2", {}, creating ? copy.createHeading : copy.editHeading),
    creating ? field("pf-handle", copy.handle, handleInput, lockedHandle ? copy.handleLocked : copy.handleHint) : null,
    field("pf-name", copy.displayName, nameInput),
    field("pf-bio", copy.bio, bioInput, null),
    counter,
    field("pf-site", copy.website, siteInput),
    h("div", { class: "auth-actions" },
      submit,
      creating ? null : h("button", { class: "button", type: "button", onClick: () => renderView(profile) }, copy.cancel),
      creating ? null : h("button", {
        class: "button auth-danger", type: "button",
        onClick: async () => {
          if (!window.confirm(copy.confirmRemove)) return;
          try {
            const batch = writeBatch(db);
            batch.delete(doc(db, "profiles", profile.handle));
            batch.update(doc(db, "users", session.user.uid), { handle: deleteField() });
            await batch.commit();
            window.location.assign(new URL("../../profile/", import.meta.url).href);
          } catch (error) {
            console.error("Could not delete the profile.", error);
            say(copy.errGeneric, "error");
          }
        }
      }, copy.remove)
    ),
    status
  );
  if (creating) setHero(copy.ownTitle, copy.createIntro);
  hide(viewPanel);
  editorPanel.replaceChildren(form);
  editorPanel.hidden = false;
}

/* ---------- routing ---------- */
let routing = 0;
async function route() {
  const mine = ++routing;
  if (requested) {
    // Public view of /profile/<handle>.
    if (shown && shown.handle === requested) return editing ? undefined : renderView(shown);
    setHero("", copy.loading);
    const profile = await fetchProfile(requested);
    if (mine !== routing) return;
    if (profile.status === "found") { setPath(profile.handle); renderView(profile); }
    else renderMissing();
    return;
  }
  // /profile/: manage your own profile.
  if (session.user === undefined) return;
  const ready = session.user && session.verified && !session.ban;
  if (!ready) {
    shown = null;
    hide(viewPanel, editorPanel);
    setHero(copy.ownTitle, copy.ownIntro);
    return;
  }
  const handle = session.userData && session.userData.handle;
  if (handle) {
    const profile = await fetchProfile(handle);
    if (mine !== routing) return;
    if (profile.status === "found" && !profile.preset) { setPath(handle); return renderView(profile); }
  }
  if (session.user.uid === PRESET.uid) {
    // Your reserved profile starts from the preset and can be customized from here.
    const preset = await fetchProfile(PRESET.handle);
    if (mine !== routing) return;
    if (preset.status === "found") return preset.preset ? renderEditor(preset) : (setPath(preset.handle), renderView(preset));
  }
  renderEditor(null);
}

if (requested) {
  accountPanel.hidden = true;
  createSession(next => { session = next; if (shown && !editing) renderView(shown); });
  route();
} else {
  accountPanel.hidden = false;
  mountAccount($("[data-account]"), { continuePath: "/profile/", profileLink: false, onSession(next) { session = next; route(); } });
  route();
}
