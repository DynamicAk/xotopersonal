import { connectDatabaseEmulator, getDatabase, onDisconnect, onValue, push, ref, remove, serverTimestamp, set, type Database } from "firebase/database";
import { firebaseAuth } from "./firebase.ts";

let database: Database | undefined;
let stopCurrent: (() => Promise<void>) | undefined;

export function connectProfessionalPresence(uid: string, report: (message: string) => void) {
  const auth = firebaseAuth();
  if (!database) {
    if (!auth.app.options.databaseURL) throw new Error("The Firebase Realtime Database URL is missing.");
    const instance = getDatabase(auth.app);
    if (auth.emulatorConfig) connectDatabaseEmulator(instance, auth.emulatorConfig.host, 9000);
    database = instance;
  }
  const connections = ref(database, `presence/${uid}/connections`);
  let active = true;
  let current: ReturnType<typeof push> | undefined;

  const unsubscribe = onValue(ref(database, ".info/connected"), async (snapshot) => {
    if (snapshot.val() !== true) {
      current = undefined;
      return;
    }
    const connection = push(connections);
    current = connection;
    try {
      await onDisconnect(connection).remove();
      if (!active || current !== connection) return;
      await set(connection, { connected_at: serverTimestamp() });
      if (active && current === connection) report("");
    } catch {
      if (active && current === connection) report("Could not go online. Check the Realtime Database settings or reconnect.");
    }
  });

  const stop = async () => {
    if (!active) return;
    active = false;
    unsubscribe();
    if (stopCurrent === stop) stopCurrent = undefined;
    if (current) await remove(current).catch(() => {});
  };
  stopCurrent = stop;
  return stop;
}

export async function disconnectProfessionalPresence() {
  const stop = stopCurrent;
  if (!stop) return;
  // A browser that has lost its connection must still be able to sign out.
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([stop(), new Promise<void>((resolve) => { deadline = setTimeout(resolve, 1000); })]);
  } finally {
    clearTimeout(deadline);
  }
}
