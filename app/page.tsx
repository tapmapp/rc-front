'use client';
import { useEffect, useState } from "react";

// SOCKET
import { initSocket, socket } from "./Socket";

export default function Home() {

  const [speed, setSpeed] = useState<number>(0);

  function initListener() {
    
    document.addEventListener('keyup', (e) => {

      console.log(e.code);
      socket.emit('keyUp', e.code);

      if (e.code === "ArrowUp") {
        setSpeed(speed + 10);
      }
      if (e.code === "ArrowDown") setSpeed(speed - 10);
    
    });

    document.addEventListener('keydown', (e) => {

      console.log(e.code);
      socket.emit('keyDown', e.code);
    
    });
  }

  useEffect(() => {
    initSocket();
  }, []);

  useEffect(() => {
    socket && initListener();
  }, [socket]);

  return (
    <div>
      {speed}
    </div>
  );
  
}
