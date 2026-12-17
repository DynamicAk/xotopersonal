import { connectDatabaseEmulator, getDatabase, onDisconnect, onValue, push, ref, serverTimestamp, update, type Database } from "firebase/database";
import { firebaseAuth } from "./firebase.ts";

let database: Database | undefined;
let stopCurrent: (() => Promise<void>) | undefined;

function presenceDatabase() {
  const auth = firebaseAuth();
  if (!database) {
    if (!auth.app.options.databaseURL) throw new Error("The Firebase Realtime Database URL is missing.");
    const instance = getDatabase(auth.app);
    if (auth.emulatorConfig) connectDatabaseEmulator(instance, auth.emulatorConfig.host, 9000);
    database = instance;
  }
  return database;
}

export function connectProfessionalPresence(uid: string, report: (message: string) => void) {
  const instance = presenceDatabase();
  const root = ref(instance);
  const connections = ref(instance, `presence/${uid}/connections`);
  let active = true;
  let current: { privatePath: string; publicPath: string } | undefined;
  const removeConnection = ({ privatePath, publicPath }: NonNullable<typeof current>) =>
    update(root, { [privatePath]: null, [publicPath]: null });

  const unsubscribe = onValue(ref(instance, ".info/connected"), async (snapshot) => {
    if (snapshot.val() !== true) {
      current = undefined;
      return;
    }
    const key = push(connections).key;
    const connection = { privatePath: `presence/${uid}/connections/${key}`, publicPath: `directory_connections/${uid}/${key}` };
    current = connection;
    try {
      const { privatePath, publicPath } = connection;
      await onDisconnect(root).update({ [privatePath]: null, [publicPath]: null });
      if (!active || current !== connection) return;
      await update(root, { [privatePath]: { connected_at: serverTimestamp() }, [publicPath]: true });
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
    if (current) await removeConnection(current).catch(() => {});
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

// Availability is server-owned. Connections are written by each professional's tabs.
export function subscribeDirectoryPresence(
  uid: string,
  report: (status: "online" | "offline" | "away" | "busy" | "unknown", available?: boolean) => void,
) {
  try {
    const instance = presenceDatabase();
    let availability: { available: boolean; busy: boolean } | null = null;
    let connections: boolean | undefined;
    let connected = false;
    const update = () => {
      let status: Parameters<typeof report>[0] = "unknown";
      if (connected && availability) {
        if (availability.busy) status = "busy";
        else if (!availability.available) status = "away";
        else if (connections !== undefined) status = connections ? "online" : "offline";
      }
      report(status, connected ? availability?.available : undefined);
    };
    let stopConnections: (() => void) | undefined;
    const stopAvailability = onValue(ref(instance, `directory_availability/${uid}`), (snapshot) => {
      availability = snapshot.val();
      if (availability && !stopConnections) {
        stopConnections = onValue(ref(instance, `directory_connections/${uid}`), (value) => {
          connections = value.exists();
          update();
        }, () => {
          connections = undefined;
          update();
        });
      }
      if (!availability) {
        stopConnections?.();
        stopConnections = undefined;
        connections = undefined;
      }
      update();
    }, () => {
      availability = null;
      update();
    });
    const stopConnectivity = onValue(ref(instance, ".info/connected"), (snapshot) => {
      connected = snapshot.val() === true;
      update();
    });
    return () => {
      stopAvailability();
      stopConnectivity();
      stopConnections?.();
    };
  } catch {
    return () => {};
  }
}
