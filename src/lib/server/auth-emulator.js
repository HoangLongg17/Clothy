import "server-only";

export function webAuthEmulator() {
  const projectId = process.env.FIREBASE_PROJECT_ID || "";
  if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId.startsWith("demo-")) return null;
  return { projectId, host: process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099" };
}
