// Single place that loads Firebase (Auth + Firestore) for redeem, profile and the e-mail action page.
// The web config is public by design; access is enforced by Firestore security rules.
// Analytics is intentionally not loaded (the site promises no analytics cookies).
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

export {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
  sendEmailVerification, sendPasswordResetEmail, signInWithPopup, GoogleAuthProvider, GithubAuthProvider,
  RecaptchaVerifier, signInWithPhoneNumber, applyActionCode, checkActionCode,
  verifyPasswordResetCode, confirmPasswordReset
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
export {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, collection, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyA-b0Qo_Gh9kGCAESkF-OeuQ6TKXEm9ATY",
  authDomain: "redeem-alexgaming-dev.firebaseapp.com",
  projectId: "redeem-alexgaming-dev",
  storageBucket: "redeem-alexgaming-dev.firebasestorage.app",
  messagingSenderId: "864938925084",
  appId: "1:864938925084:web:836ebba5c19cb641ba13d9"
};

// site.js has already set <html lang> from the ?lang= choice when this module runs.
export const lang = document.documentElement.lang.toLowerCase().startsWith("de") ? "de" : "en";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
// Localizes Firebase e-mails, SMS messages and the reCAPTCHA widget.
auth.languageCode = lang;
