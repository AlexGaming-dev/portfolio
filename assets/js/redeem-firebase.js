// Firestore lookup for the redeem page. Loaded on demand from site.js via dynamic import().
// The Firebase web config is public by design; access is enforced by Firestore security rules.
// Analytics is intentionally not loaded (the site promises no analytics cookies).
const firebaseVersion = "13.5.1";
const firebaseConfig = {
  apiKey: "AIzaSyA-b0Qo_Gh9kGCAESkF-OeuQ6TKXEm9ATY",
  authDomain: "redeem-alexgaming-dev.firebaseapp.com",
  projectId: "redeem-alexgaming-dev",
  storageBucket: "redeem-alexgaming-dev.firebasestorage.app",
  messagingSenderId: "864938925084",
  appId: "1:864938925084:web:836ebba5c19cb641ba13d9"
};

let firestorePromise;

function loadFirestore() {
  if (!firestorePromise) {
    const base = `https://www.gstatic.com/firebasejs/${firebaseVersion}`;
    firestorePromise = Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-firestore.js`)
    ]).then(([appSdk, firestoreSdk]) => {
      const app = appSdk.initializeApp(firebaseConfig);
      return { firestoreSdk, db: firestoreSdk.getFirestore(app) };
    });
    firestorePromise.catch(() => { firestorePromise = undefined; });
  }
  return firestorePromise;
}

// Resolves to {status: "found", data} | {status: "notfound"} | {status: "error"}.
// Missing, inactive and expired codes are all rejected by the security rules with
// "permission-denied", so they intentionally look the same to the visitor.
export async function lookupCode(code) {
  try {
    const { firestoreSdk, db } = await loadFirestore();
    const snapshot = await firestoreSdk.getDoc(firestoreSdk.doc(db, "codes", code));
    return snapshot.exists() ? { status: "found", data: snapshot.data() } : { status: "notfound" };
  } catch (error) {
    if (error && (error.code === "permission-denied" || error.code === "not-found")) return { status: "notfound" };
    console.error("Could not look up the redeem code.", error);
    return { status: "error" };
  }
}
