"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type {
  IAgoraRTCClient,
  IAgoraRTCRemoteUser,
  ICameraVideoTrack,
  ILocalTrack,
  IMicrophoneAudioTrack,
  UID,
} from "agora-rtc-sdk-ng";
import { CallStage } from "@/components/rtc/CallStage";
import { weakNetwork } from "@/services/call-view";
import type { AgoraCallCredentials } from "@/services/rtc";

interface AgoraAudioCallProps {
  credentials: AgoraCallCredentials;
  mediaType?: "audio" | "video";
  renewCredentials?: () => Promise<AgoraCallCredentials>;
  renewalKey?: string | null;
  onPeerConnected?: () => Promise<void>;
  onLeave?: () => void;
  peerName?: string;
  notice?: ReactNode;
  forceLeave?: boolean;
}

type CallState = "ready" | "connecting" | "connected" | "leaving" | "left";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "The call could not be completed.";
}

export function AgoraAudioCall({
  credentials,
  mediaType = "audio",
  renewCredentials,
  renewalKey,
  onPeerConnected,
  onLeave,
  peerName,
  notice,
  forceLeave,
}: AgoraAudioCallProps) {
  const clientRef = useRef<IAgoraRTCClient | null>(null);
  const microphoneRef = useRef<IMicrophoneAudioTrack | null>(null);
  const cameraRef = useRef<ICameraVideoTrack | null>(null);
  const localVideoRef = useRef<HTMLDivElement | null>(null);
  const remoteVideoRef = useRef<HTMLDivElement | null>(null);
  const joinedRef = useRef(false);
  const peerConnectedRef = useRef(false);
  const remoteUidsRef = useRef(new Set<UID>());
  const renewRef = useRef(renewCredentials);
  const [callState, setCallState] = useState<CallState>("ready");
  const [muted, setMuted] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [cameraAvailable, setCameraAvailable] = useState(false);
  const [remoteCount, setRemoteCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dropped, setDropped] = useState(false);
  // What the call screen shows about the other side and the link; none of it steers the call.
  const remoteUserRef = useRef<IAgoraRTCRemoteUser | null>(null);
  const camerasRef = useRef<string[]>([]);
  const [canFlip, setCanFlip] = useState(false);
  const [themMuted, setThemMuted] = useState(false);
  const [themVideo, setThemVideo] = useState(false);
  const [weak, setWeak] = useState(false);

  useEffect(() => {
    renewRef.current = renewCredentials;
  }, [renewCredentials]);

  useEffect(() => {
    if (!renewalKey || callState !== "connected" || !clientRef.current) return;
    const client = clientRef.current;
    if (Date.parse(credentials.expiresAt) >= Date.parse(renewalKey) - 1_000) return;
    let active = true;
    void renewRef.current?.().then(async (next) => {
      if (active && next.channelName === credentials.channelName && String(next.uid) === String(credentials.uid)) {
        await client.renewToken(next.token);
      }
    }).catch((failure: unknown) => {
      if (active) setError(messageOf(failure));
    });
    return () => { active = false; };
  }, [renewalKey, callState, credentials]);

  const cleanup = useCallback(async (): Promise<void> => {
    const microphone = microphoneRef.current;
    const camera = cameraRef.current;
    const client = clientRef.current;
    const shouldLeave = joinedRef.current;
    microphoneRef.current = null;
    cameraRef.current = null;
    clientRef.current = null;
    joinedRef.current = false;
    peerConnectedRef.current = false;
    remoteUidsRef.current.clear();
    remoteUserRef.current = null;
    microphone?.stop();
    microphone?.close();
    camera?.stop();
    camera?.close();
    if (client && shouldLeave) await client.leave();
  }, []);

  // Force leave when the parent signals the call has ended (e.g., session status became terminal)
  useEffect(() => {
    if (forceLeave && joinedRef.current) {
      void cleanup().catch((cleanupError: unknown) => {
        console.error("Agora call force-leave failed.", cleanupError);
      });
    }
  }, [forceLeave, cleanup]);

  useEffect(
    () => () => {
      void cleanup().catch((cleanupError: unknown) => {
        console.error("Agora call cleanup failed.", cleanupError);
      });
    },
    [cleanup],
  );

  async function joinCall() {
    setCallState("connecting");
    setError(null);
    try {
      const AgoraRTC = (await import("agora-rtc-sdk-ng")).default;
      const client = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
      clientRef.current = client;

      const confirmPeerConnected = () => {
        if (peerConnectedRef.current || !onPeerConnected) return;
        peerConnectedRef.current = true;
        void onPeerConnected().catch(async (confirmationError: unknown) => {
          peerConnectedRef.current = false;
          setError(`Could not start the paid call timer: ${messageOf(confirmationError)}`);
          try {
            await cleanup();
            setCallState("left");
            onLeave?.();
          } catch (leaveError: unknown) {
            setError(
              `Could not start the paid call timer: ${messageOf(confirmationError)}. `
              + `Disconnect also failed: ${messageOf(leaveError)}`,
            );
          }
        });
      };
      client.on("user-joined", confirmPeerConnected);
      client.on("user-published", (user, mediaType) => {
        confirmPeerConnected();
        if (mediaType !== "audio" && mediaType !== "video") return;
        void client.subscribe(user, mediaType).then(() => {
          remoteUserRef.current = user;
          if (mediaType === "audio") {
            setThemMuted(false);
            user.audioTrack?.play();
          }
          if (mediaType === "video") setThemVideo(true);
          if (mediaType === "video" && user.videoTrack && remoteVideoRef.current) {
            user.videoTrack.play(remoteVideoRef.current);
          }
          remoteUidsRef.current.add(user.uid);
          setRemoteCount(remoteUidsRef.current.size);
        }).catch((subscribeError: unknown) => {
          setError(`Could not subscribe to remote ${mediaType}: ${messageOf(subscribeError)}`);
        });
      });
      client.on("user-unpublished", (user, mediaType) => {
        if (mediaType === "audio") setThemMuted(true);
        if (mediaType === "video") setThemVideo(false);
        if (mediaType === "audio") user.audioTrack?.stop();
        if (mediaType === "video") user.videoTrack?.stop();
      });
      client.on("user-left", (user) => {
        peerConnectedRef.current = false;
        user.audioTrack?.stop();
        user.videoTrack?.stop();
        remoteUidsRef.current.delete(user.uid);
        remoteUserRef.current = null;
        setThemMuted(false);
        setThemVideo(false);
        setRemoteCount(remoteUidsRef.current.size);
      });
      client.on("network-quality", (quality) => {
        setWeak(weakNetwork(quality.uplinkNetworkQuality, quality.downlinkNetworkQuality));
      });
      client.on("token-privilege-will-expire", () => {
        void (async () => {
          const renew = renewRef.current;
          if (!renew) {
            setError("This Console temporary token is expiring. Leave and generate a fresh token for this UID.");
            return;
          }
          const next = await renew();
          if (
            next.appId !== credentials.appId ||
            next.channelName !== credentials.channelName ||
            String(next.uid) !== String(credentials.uid)
          ) {
            throw new Error("The renewed token does not match this call.");
          }
          await client.renewToken(next.token);
        })().catch((renewError: unknown) => {
          setError(`Could not renew the Agora token: ${messageOf(renewError)}`);
        });
      });
      client.on("token-privilege-did-expire", () => {
        setError("The Agora token expired. Leave the call and request a new token.");
      });
      client.on("connection-state-change", (state) => {
        if (state === "RECONNECTING") setError("Connection interrupted. Reconnecting…");
        if (state === "CONNECTED") {
          setError(null);
          setDropped(false);
        }
        if (state === "DISCONNECTED" && joinedRef.current && clientRef.current === client) {
          // Leaving ends the call for both people, so there has to be another way back in.
          setDropped(true);
          setError("The connection dropped. Join again to carry on, or leave to end the call.");
        }
      });

      await client.join(
        credentials.appId,
        credentials.channelName,
        credentials.token,
        credentials.uid,
      );
      // The screen can close while this is still running; whatever arrives afterwards is let go.
      if (clientRef.current !== client) {
        await client.leave();
        return;
      }
      joinedRef.current = true;
      const microphone = await AgoraRTC.createMicrophoneAudioTrack();
      if (clientRef.current !== client) {
        microphone.close();
        return;
      }
      microphoneRef.current = microphone;
      const tracks: ILocalTrack[] = [microphone];
      if (mediaType === "video") {
        try {
          const camera = await AgoraRTC.createCameraVideoTrack();
          if (clientRef.current !== client) {
            camera.close();
            return;
          }
          cameraRef.current = camera;
          setCameraAvailable(true);
          tracks.push(camera);
          if (localVideoRef.current) camera.play(localVideoRef.current);
          void AgoraRTC.getCameras()
            .then((cameras) => {
              camerasRef.current = cameras.map((item) => item.deviceId);
              setCanFlip(cameras.length > 1);
            })
            .catch(() => {});
        } catch (cameraError) {
          setError(`Camera unavailable; the call can continue with audio. ${messageOf(cameraError)}`);
        }
      }
      await client.publish(tracks);
      setCallState("connected");
    } catch (joinError) {
      let cleanupError: unknown;
      try {
        await cleanup();
      } catch (errorDuringCleanup) {
        cleanupError = errorDuringCleanup;
      }
      setCallState("ready");
      setError(
        cleanupError
          ? `${messageOf(joinError)} Cleanup also failed: ${messageOf(cleanupError)}`
          : messageOf(joinError),
      );
    }
  }

  async function toggleMicrophone() {
    const microphone = microphoneRef.current;
    if (!microphone) return;
    const nextMuted = !muted;
    try {
      await microphone.setMuted(nextMuted);
      setMuted(nextMuted);
      setError(null);
    } catch (muteError) {
      setError(`Could not change microphone state: ${messageOf(muteError)}`);
    }
  }

  async function toggleCamera() {
    const camera = cameraRef.current;
    if (!camera) return;
    const nextEnabled = !cameraEnabled;
    try {
      await camera.setEnabled(nextEnabled);
      setCameraEnabled(nextEnabled);
      setError(null);
    } catch (cameraError) {
      setError(`Could not change camera state: ${messageOf(cameraError)}`);
    }
  }

  async function flipCamera() {
    const camera = cameraRef.current;
    const cameras = camerasRef.current;
    if (!camera || cameras.length < 2) return;
    const using = camera.getMediaStreamTrack().getSettings().deviceId ?? "";
    try {
      await camera.setDevice(cameras[(cameras.indexOf(using) + 1) % cameras.length]);
    } catch (cameraError) {
      setError(`Could not switch camera: ${messageOf(cameraError)}`);
    }
  }

  async function rejoin() {
    setDropped(false);
    // The old connection is already gone, so a failure to leave it changes nothing.
    await cleanup().catch(() => {});
    setMuted(false);
    setCameraEnabled(true);
    setRemoteCount(0);
    setThemMuted(false);
    setThemVideo(false);
    setWeak(false);
    await joinCall();
  }

  async function leaveCall() {
    setCallState("leaving");
    setError(null);
    try {
      await cleanup();
      setCallState("left");
      onLeave?.();
    } catch (leaveError) {
      setCallState("connected");
      setError(`Could not leave the Agora channel cleanly: ${messageOf(leaveError)}`);
    }
  }

  const video = mediaType === "video";
  const other = peerName ?? "the other person";
  const joined = callState === "connected" && !dropped;
  const themHere = joined && remoteCount > 0;
  const line = callState === "connected" && dropped
    ? "Not connected"
    : callState === "connected"
      ? themHere ? `Connected with ${other}` : `Waiting for ${other} to join`
      : callState === "connecting"
        ? "Connecting and requesting microphone access…"
        : callState === "leaving"
          ? "Leaving call…"
          : callState === "left"
            ? "You left the call."
            : "Ready when you are";

  return (
    <CallStage
      name={peerName ?? "Participant"}
      video={video}
      line={line}
      live={themHere}
      themHere={themHere}
      themMuted={themHere && themMuted}
      levels={joined ? {
        them: () => remoteUserRef.current?.audioTrack?.getVolumeLevel() ?? 0,
        me: () => microphoneRef.current?.getVolumeLevel() ?? 0,
      } : undefined}
      remoteRef={remoteVideoRef}
      localRef={localVideoRef}
      themVideo={themHere && themVideo}
      meVideo={cameraAvailable && cameraEnabled}
      selfView={video && joined}
      controls={joined ? {
        muted,
        onMute: () => void toggleMicrophone(),
        onEnd: () => void leaveCall(),
        camera: video ? {
          on: cameraAvailable && cameraEnabled,
          available: cameraAvailable,
          onToggle: () => void toggleCamera(),
          onFlip: canFlip ? () => void flipCamera() : undefined,
        } : undefined,
      } : undefined}
    >
      {notice}
      {error && <p role="alert" className="max-w-md rounded-2xl border border-destructive px-4 py-3 text-sm">{error}</p>}
      {weak && joined && <p role="status" className="text-sm text-muted-foreground">Your connection is weak.</p>}
      {callState === "ready" && (
        <div className="call-actions">
          <button type="button" className="call-action" onClick={joinCall}>
            Join {video ? "video" : "voice"} call
          </button>
          {/* Without this, a join that fails leaves the call running with no way to end it. */}
          {onLeave && (
            <button type="button" className="call-action" data-quiet onClick={leaveCall}>
              End call
            </button>
          )}
        </div>
      )}
      {callState === "connected" && dropped && (
        <div className="call-actions">
          <button type="button" className="call-action" onClick={() => void rejoin()}>
            Join again
          </button>
          <button type="button" className="call-action" data-quiet onClick={leaveCall}>
            End call
          </button>
        </div>
      )}
    </CallStage>
  );
}