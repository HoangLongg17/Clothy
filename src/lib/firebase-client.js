import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";

export async function storefrontAuth(emulator) {
  const name = emulator ? "clothy-local" : "[DEFAULT]";
  const config = emulator ? { projectId: emulator.projectId, apiKey: "demo-key", authDomain: "localhost" } : {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  };
  const app = getApps().find((entry) => entry.name === name) ?? initializeApp(config, name);
  const auth = getAuth(app);
  if (emulator && !auth.emulatorConfig) {
    connectAuthEmulator(auth, "http://" + emulator.host, { disableWarnings: true });
  }
  await auth.authStateReady();
  return auth;
}

export { onAuthStateChanged, signInWithEmailAndPassword, signOut };
