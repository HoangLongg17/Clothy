import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");
import "server-only";
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, initializeFirestore } from "firebase-admin/firestore";

let cachedDb = null;

export function catalogApp() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("Missing FIREBASE_PROJECT_ID.");

  const name = "clothy";
  let app = getApps().find((entry) => entry.name === name);
  if (!app) {
    const options = { projectId };
    if (!process.env.FIRESTORE_EMULATOR_HOST) {
      const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
      const privateKey = process.env.FIREBASE_PRIVATE_KEY;
      if (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== projectId) {
        throw new Error("Firebase project IDs do not match.");
      }
      options.credential = clientEmail && privateKey && !process.env.GOOGLE_APPLICATION_CREDENTIALS
        ? cert({ projectId, clientEmail, privateKey: privateKey.replaceAll("\\n", "\n") })
        : applicationDefault();
    }
    app = initializeApp(options, name);
  }
  return app;
}

export function catalogDb() {
  if (cachedDb) return cachedDb;
  const app = catalogApp();
  try {
    cachedDb = initializeFirestore(app, { preferRest: true });
  } catch {
    cachedDb = getFirestore(app);
  }
  return cachedDb;
}