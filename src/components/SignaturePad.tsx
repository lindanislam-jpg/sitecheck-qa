import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export function SignaturePad({
  value,
  onChange,
  testId,
}: {
  value: string | null;
  onChange: (next: string | null) => void;
  testId: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const emitted = useRef<string | null>(value);
  const [ink, setInk] = useState(Boolean(value));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    if (value && value === emitted.current) return;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (!value) {
      setInk(false);
      emitted.current = null;
      return;
    }
    const image = new Image();
    image.onload = () => {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      setInk(true);
    };
    image.src = value;
    emitted.current = value;
  }, [value]);

  function point(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function stroke(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const from = point(event);
    context.strokeStyle = "#14213D";
    context.lineWidth = 5.5;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(from.x + 0.2, from.y + 0.2);
    context.stroke();
    canvas.dataset.drawing = "1";
    canvas.dataset.lastX = String(from.x);
    canvas.dataset.lastY = String(from.y);
  }

  return (
    <div className="pad">
      <canvas
        ref={canvasRef}
        width={900}
        height={280}
        data-testid={testId}
        aria-label="Signature"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          stroke(event);
          setInk(true);
        }}
        onPointerMove={(event) => {
          const canvas = event.currentTarget;
          if (canvas.dataset.drawing !== "1") return;
          const context = canvas.getContext("2d");
          if (!context) return;
          const next = point(event);
          const lastX = Number(canvas.dataset.lastX);
          const lastY = Number(canvas.dataset.lastY);
          context.strokeStyle = "#14213D";
          context.lineWidth = 5.5;
          context.lineCap = "round";
          context.lineJoin = "round";
          context.beginPath();
          context.moveTo(lastX, lastY);
          context.lineTo(next.x, next.y);
          context.stroke();
          canvas.dataset.lastX = String(next.x);
          canvas.dataset.lastY = String(next.y);
          canvas.dataset.moved = "1";
        }}
        onPointerUp={(event) => {
          const canvas = event.currentTarget;
          canvas.dataset.drawing = "0";
          if (canvas.dataset.moved === "1") {
            const url = canvas.toDataURL("image/png");
            emitted.current = url;
            onChange(url);
          }
        }}
        onPointerCancel={(event) => {
          event.currentTarget.dataset.drawing = "0";
        }}
        onContextMenu={(event) => event.preventDefault()}
      />
      {ink ? null : <span className="pad-hint">Sign here</span>}
      <button
        type="button"
        className="pad-clear"
        onClick={() => {
          const canvas = canvasRef.current;
          const context = canvas?.getContext("2d");
          if (!canvas || !context) return;
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          canvas.dataset.moved = "0";
          emitted.current = null;
          setInk(false);
          onChange(null);
        }}
      >
        Clear
      </button>
    </div>
  );
}
