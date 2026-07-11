'use client';
import { useEffect, useRef, useState } from "react";

// Detection box broadcast by the API's DetectorService (coords normalized 0..1)
interface Detection {
  label: string;
  conf: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

// SOCKET
import { initSocket, socket } from "./Socket";

// SERVICES
import { getConsumer } from "@/shared/services";

// A single D-pad arrow. Emits keyDown on press and keyUp on release so it drives
// the car exactly like the physical w/a/s/d keys. Uses pointer events to unify
// mouse + touch, and releases on leave/cancel so the car never "sticks" moving.
function ArrowButton({
  dir,
  keyName,
  glyph,
}: {
  dir: "up" | "down" | "left" | "right";
  keyName: string;
  glyph: string;
}) {
  const [active, setActive] = useState(false);

  const press = () => {
    if (active) return;
    setActive(true);
    socket?.emit("keyDown", keyName);
  };

  const release = () => {
    if (!active) return;
    setActive(false);
    socket?.emit("keyUp", keyName);
  };

  return (
    <button
      className={`dpad-btn dpad-${dir} ${active ? "is-active" : ""}`}
      aria-label={dir}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        press();
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {glyph}
    </button>
  );
}

export default function Home() {

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Draw detection boxes over the video. The video uses objectFit: contain,
  // so we compute the letterboxed display rect and map normalized coords into it.
  function drawDetections(detections: Detection[]) {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;

    // Display rect of the video content inside the element (objectFit: contain)
    const scale = Math.min(canvas.width / vw, canvas.height / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (canvas.width - dw) / 2;
    const dy = (canvas.height - dh) / 2;

    ctx.lineWidth = 2;
    ctx.font = '14px monospace';
    ctx.textBaseline = 'top';

    for (const d of detections) {
      const x = dx + d.x * dw;
      const y = dy + d.y * dh;
      const w = d.w * dw;
      const h = d.h * dh;
      const color = d.label === 'person' ? '#ff4040' : '#40ff70';

      ctx.strokeStyle = color;
      ctx.strokeRect(x, y, w, h);

      const text = `${d.label} ${(d.conf * 100).toFixed(0)}%`;
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = color;
      ctx.fillRect(x, y - 18 < 0 ? y : y - 18, tw + 8, 18);
      ctx.fillStyle = '#000';
      ctx.fillText(text, x + 4, (y - 18 < 0 ? y : y - 18) + 2);
    }
  }

  function initListener() {

    socket.on('detections', (detections: Detection[]) => {
      drawDetections(detections);
    });
    
    document.addEventListener('keyup', (e) => {
      socket.emit('keyUp', e.key);    
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === "a") socket.emit('keyDown', e.key);
      if (e.key === "d") socket.emit('keyDown', e.key);
      if (e.key === "w") socket.emit('keyDown', e.key);
      if (e.key === "s") socket.emit('keyDown', e.key);
    });

  }
  
  async function init() {
    const peer = createPeer();
    peer.addTransceiver("video", { direction: "recvonly" })
  }

  function createPeer() {
      const peer = new RTCPeerConnection({
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          {
            urls: [
              "turn:openrelay.metered.ca:80",
              "turn:openrelay.metered.ca:443",
              "turn:openrelay.metered.ca:443?transport=tcp",
            ],
            username: "openrelayproject",
            credential: "openrelayproject",
          },
        ]
      });
      peer.ontrack = handleTrackEvent;
      peer.onnegotiationneeded = () => handleNegotiationNeededEvent(peer);
      peer.oniceconnectionstatechange = () =>
        console.log('[consumer] iceConnectionState:', peer.iceConnectionState);
      peer.onconnectionstatechange = () =>
        console.log('[consumer] connectionState:', peer.connectionState);

      return peer;
  }

  // We signal the SDP once over HTTP with no candidate-trickle channel, so the
  // offer must already contain every ICE candidate. Wait for gathering to finish
  // — but cap the wait: with a public STUN server, "complete" can take tens of
  // seconds (or effectively stall) waiting for binding requests to time out. We
  // send whatever candidates we have after `timeoutMs` so START connects fast.
  function waitForIceGathering(peer: RTCPeerConnection, timeoutMs = 2000): Promise<void> {
    if (peer.iceGatheringState === "complete") return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        peer.removeEventListener("icegatheringstatechange", check);
        resolve();
      };
      const check = () => {
        if (peer.iceGatheringState === "complete") done();
      };
      const timer = setTimeout(done, timeoutMs);
      peer.addEventListener("icegatheringstatechange", check);
    });
  }

  async function handleNegotiationNeededEvent(peer: RTCPeerConnection) {

    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);

    // Block until all candidates are in localDescription before sending.
    await waitForIceGathering(peer);

    const response = await getConsumer({ sdp: peer.localDescription });
    const desc = new RTCSessionDescription(response.sdp);
    peer.setRemoteDescription(desc).catch(e => console.log(e));

  }

  function handleTrackEvent(e: any) {
    console.log('handleTrackEvent, streams:', e.streams?.length, 'track:', e.track?.kind);
    const video = videoRef.current!;
    // Fall back to wrapping the raw track if the server didn't associate a stream.
    video.srcObject = e.streams?.[0] ?? new MediaStream([e.track]);

    // Log whether bytes are actually arriving on the receiver (proves ICE + media flow).
    const track = e.track;
    setInterval(async () => {
      const stats = await (e.target as RTCPeerConnection).getStats(track);
      stats.forEach((r: any) => {
        if (r.type === 'inbound-rtp')
          console.log('[consumer] inbound bytes:', r.bytesReceived, 'frames:', r.framesDecoded);
      });
    }, 2000);

    video.play().catch(err => console.log('video.play() failed:', err));
  };

  useEffect(() => {
    initSocket();
  }, []);

  useEffect(() => {
    socket && initListener();
  }, [socket]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#000" }}>
      <video
        autoPlay
        muted
        playsInline
        ref={videoRef}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
      />
      <canvas
        ref={canvasRef}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
        }}
      />
      <button className="start-btn" onClick={() => init()}>
        START
      </button>

      {/* On-screen controls: drive the car by touch on mobile / by click on desktop. */}
      <div className="dpad">
        <ArrowButton dir="up" keyName="w" glyph="▲" />
        <ArrowButton dir="left" keyName="a" glyph="◀" />
        <ArrowButton dir="down" keyName="s" glyph="▼" />
        <ArrowButton dir="right" keyName="d" glyph="▶" />
      </div>
    </div>
  );
  
}
