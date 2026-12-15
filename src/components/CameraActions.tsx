import { useEffect, useRef, useState } from "react";
import { compressImage } from "../images";

export function CameraActions({
  onPhoto,
  testId = "photo",
}: {
  onPhoto: (blob: Blob, name: string) => void | Promise<void>;
  testId?: string;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [error, setError] = useState("");

  function stop() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setLive(false);
  }

  useEffect(() => {
    if (!live || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    void videoRef.current.play().catch(() => undefined);
  }, [live]);

  useEffect(() => () => stop(), []);

  async function take() {
    setError("");
    const media = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
    if (!media) {
      cameraRef.current?.click();
      return;
    }
    try {
      const stream = await media({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      setLive(true);
    } catch {
      cameraRef.current?.click();
    }
  }

  async function snap() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    stop();
    const raw = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!raw) return;
    try {
      const blob = await compressImage(raw);
      await onPhoto(blob, `photo-${Date.now()}.jpg`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The photo could not be stored.");
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    try {
      const blob = await compressImage(file);
      await onPhoto(blob, file.name || `photo-${Date.now()}.jpg`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The photo could not be stored.");
    }
  }

  return (
    <div className="photo-capture">
      <button type="button" className="btn btn-gold" data-testid={`take-photo-${testId}`} onClick={() => void take()}>Take photo</button>
      <button type="button" className="btn btn-navy" data-testid={`gallery-${testId}`} onClick={() => fileRef.current?.click()}>Choose from gallery</button>
      {error ? <p className="item-error">{error}</p> : null}
      {live ? (
        <div className="camera-live">
          <video ref={videoRef} playsInline autoPlay muted />
          <button type="button" className="btn btn-gold" data-testid={`shutter-${testId}`} onClick={() => void snap()}>Shutter</button>
          <button type="button" className="btn btn-ghost" onClick={stop}>Cancel</button>
        </div>
      ) : null}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden data-testid={`camera-input-${testId}`} onChange={(event) => void onFile(event.target.files?.[0])} />
      <input ref={fileRef} type="file" accept="image/*" hidden data-testid={`gallery-input-${testId}`} onChange={(event) => void onFile(event.target.files?.[0])} />
    </div>
  );
}
