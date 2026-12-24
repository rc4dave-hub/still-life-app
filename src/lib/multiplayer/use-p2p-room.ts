import { useCallback, useEffect, useRef, useState } from "react";
import { P2PRoom, type PeerInfo } from "./p2p";

export interface UseP2PRoomOptions {
  room?: string;
  name?: string;
  /** Host origin when this computer joined a game that lives on another device. */
  signalRelay?: string;
  ticket?: string;
  enabled?: boolean;
  onRejected?: (reason: string) => void;
}

export interface P2PRoomHandle {
  selfId: string;
  room: string;
  peers: PeerInfo[];
  joined: boolean;
  rejected: string | null;
  broadcast: (data: unknown) => void;
  sendState: (data: unknown, peerId: string) => void;
  send: (data: unknown, peerId?: string) => void;
  resume: () => void;
  onMessage: (
    fn: (from: string, data: unknown, channel: "state" | "reliable") => void,
  ) => () => void;
}

function defaultRoom(): string {
  if (typeof window === "undefined") return "room-ssr";
  return `room-${window.location.hostname.split(".")[0]}`.slice(0, 64);
}

export function useP2PRoom(options: UseP2PRoomOptions = {}): P2PRoomHandle {
  const [selfId] = useState(() => `p-${Math.random().toString(36).slice(2, 10)}`);
  const [room] = useState(() => options.room ?? defaultRoom());
  const [name] = useState(() => options.name ?? selfId);
  const relay = options.signalRelay ?? "";
  const ticket = options.ticket ?? "";
  const enabled = options.enabled ?? true;
  const onRejected = options.onRejected;
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [joined, setJoined] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);
  const roomRef = useRef<P2PRoom | null>(null);
  const listeners = useRef(
    new Set<(from: string, data: unknown, channel: "state" | "reliable") => void>(),
  );

  useEffect(() => {
    if (!enabled) return;
    const p2p = new P2PRoom({
      room,
      selfId,
      name,
      signalRelay: relay || undefined,
      ticket: ticket || undefined,
      onPeersChanged: setPeers,
      onMessage: (from, data, channel) => {
        for (const fn of listeners.current) fn(from, data, channel);
      },
      onConnected: () => setJoined(true),
      onRejected: (reason) => {
        setRejected(reason);
        onRejected?.(reason);
      },
    });
    roomRef.current = p2p;
    void p2p.join();
    return () => {
      roomRef.current = null;
      p2p.close();
    };
  }, [room, selfId, name, relay, ticket, enabled, onRejected]);

  const broadcast = useCallback((data: unknown) => roomRef.current?.broadcast(data), []);
  const sendState = useCallback((data: unknown, peerId: string) => roomRef.current?.sendState(data, peerId), []);
  const send = useCallback(
    (data: unknown, peerId?: string) => roomRef.current?.send(data, peerId),
    [],
  );
  const onMessage = useCallback(
    (fn: (from: string, data: unknown, channel: "state" | "reliable") => void) => {
      listeners.current.add(fn);
      return () => {
        listeners.current.delete(fn);
      };
    },
    [],
  );
  const resume = useCallback(() => roomRef.current?.resume(), []);

  return { selfId, room, peers, joined, rejected, broadcast, sendState, send, resume, onMessage };
}
