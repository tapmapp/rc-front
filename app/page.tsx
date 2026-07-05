'use client';
import { useEffect, useRef } from "react";

// SOCKET
import { initSocket, socket } from "./Socket";

// SERVICES
import { getConsumer } from "@/shared/services";

export default function Home() {

  const videoRef = useRef<HTMLVideoElement>(null);

  function initListener() {
    
    document.addEventListener('keyup', (e) => {
      socket.emit('keyUp', e.key);    
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === "a") socket.emit('keyDown', e.key);
      if (e.key === "d") socket.emit('keyDown', e.key);
    });

  }
  
  async function init() {
    const peer = createPeer();
    peer.addTransceiver("video", { direction: "recvonly" })
  }

  function createPeer() {
      const peer = new RTCPeerConnection({
        iceServers: [
          {
            urls: "stun:stun.stunprotocol.org"
          }
        ]
      });
      peer.ontrack = handleTrackEvent;
      peer.onnegotiationneeded = () => handleNegotiationNeededEvent(peer);

      return peer;
  }

  async function handleNegotiationNeededEvent(peer: RTCPeerConnection) {

    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);

    const payload = {
      sdp: peer.localDescription
    };

    const response = await getConsumer({ sdp: peer.localDescription });
    const desc = new RTCSessionDescription(response.sdp);
    peer.setRemoteDescription(desc).catch(e => console.log(e));

  }

  function handleTrackEvent(e: any) {
    videoRef.current!.srcObject = e.streams[0];
  };

  useEffect(() => {
    initSocket();
  }, []);

  useEffect(() => {
    socket && initListener();
  }, [socket]);

  return (
    <div>
      <video autoPlay muted ref={videoRef}/>
      <button onClick={() => init()}>START</button>
    </div>
  );
  
}
