import { useEffect, useRef, useState, type PointerEvent } from "react";

type Point = { x: number; y: number };
type MarkColor = "#d92d20" | "#f5c400";
type Tool = "draw" | "arrow" | "circle" | "rect" | "text";

type Mark =
  | { kind: "draw"; color: MarkColor; points: Point[] }
  | { kind: "arrow" | "circle" | "rect"; color: MarkColor; x: number; y: number; x2: number; y2: number }
  | { kind: "text"; color: MarkColor; x: number; y: number; text: string };

const RED: MarkColor = "#d92d20";
const YELLOW: MarkColor = "#f5c400";

function stroke(context: CanvasRenderingContext2D, mark: Mark, width: number) {
  context.save();
  context.lineWidth = width;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = mark.color;
  context.fillStyle = mark.color;
  if (mark.kind === "draw") {
    if (mark.points.length === 0) {
      context.restore();
      return;
    }
    context.beginPath();
    context.moveTo(mark.points[0].x, mark.points[0].y);
    for (const point of mark.points.slice(1)) context.lineTo(point.x, point.y);
    context.stroke();
  } else if (mark.kind === "arrow") {
    context.beginPath();
    context.moveTo(mark.x, mark.y);
    context.lineTo(mark.x2, mark.y2);
    context.stroke();
    const angle = Math.atan2(mark.y2 - mark.y, mark.x2 - mark.x);
    const size = width * 4;
    context.beginPath();
    context.moveTo(mark.x2, mark.y2);
    context.lineTo(mark.x2 - size * Math.cos(angle - 0.45), mark.y2 - size * Math.sin(angle - 0.45));
    context.lineTo(mark.x2 - size * Math.cos(angle + 0.45), mark.y2 - size * Math.sin(angle + 0.45));
    context.closePath();
    context.fill();
  } else if (mark.kind === "circle") {
    const rx = Math.abs(mark.x2 - mark.x) / 2;
    const ry = Math.abs(mark.y2 - mark.y) / 2;
    context.beginPath();
    context.ellipse(mark.x + (mark.x2 - mark.x) / 2, mark.y + (mark.y2 - mark.y) / 2, Math.max(rx, 1), Math.max(ry, 1), 0, 0, Math.PI * 2);
    context.stroke();
  } else if (mark.kind === "rect") {
    context.strokeRect(mark.x, mark.y, mark.x2 - mark.x, mark.y2 - mark.y);
  } else if (mark.kind === "text") {
    context.font = `700 ${Math.max(18, width * 6)}px sans-serif`;
    context.lineWidth = Math.max(2, width * 0.4);
    context.strokeStyle = "#14213d";
    context.strokeText(mark.text, mark.x, mark.y);
    context.fillText(mark.text, mark.x, mark.y);
  }
  context.restore();
}

export function MarkupPad({
  blob,
  onCancel,
  onSave,
}: {
  blob: Blob;
  onCancel: () => void;
  onSave: (blob: Blob) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const marks = useRef<Mark[]>([]);
  const draft = useRef<Mark | null>(null);
  const toolRef = useRef<Tool>("draw");
  const colorRef = useRef<MarkColor>(RED);
  const labelRef = useRef("");
  const [tool, setTool] = useState<Tool>("draw");
  const [color, setColor] = useState<MarkColor>(RED);
  const [label, setLabel] = useState("");
  const [ready, setReady] = useState(false);
  toolRef.current = tool;
  colorRef.current = color;
  labelRef.current = label;

  function redraw() {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !image || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const width = Math.max(4, canvas.width / 140);
    for (const mark of marks.current) stroke(context, mark, width);
    if (draft.current) stroke(context, draft.current, width);
  }

  useEffect(() => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      setReady(true);
      redraw();
    };
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  function point(event: PointerEvent<HTMLCanvasElement>): Point {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function down(event: PointerEvent<HTMLCanvasElement>) {
    if (!ready) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const at = point(event);
    const ink = colorRef.current;
    if (toolRef.current === "text") {
      const text = labelRef.current.trim();
      if (!text) return;
      marks.current = [...marks.current, { kind: "text", color: ink, x: at.x, y: at.y, text: text.slice(0, 40) }];
      redraw();
      return;
    }
    if (toolRef.current === "draw") draft.current = { kind: "draw", color: ink, points: [at] };
    else draft.current = { kind: toolRef.current, color: ink, x: at.x, y: at.y, x2: at.x, y2: at.y };
    redraw();
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!draft.current) return;
    const at = point(event);
    if (draft.current.kind === "draw") draft.current = { ...draft.current, points: [...draft.current.points, at] };
    else if (draft.current.kind !== "text") draft.current = { ...draft.current, x2: at.x, y2: at.y };
    redraw();
  }

  function up() {
    if (!draft.current) return;
    marks.current = [...marks.current, draft.current];
    draft.current = null;
    redraw();
  }

  function undo() {
    marks.current = marks.current.slice(0, -1);
    draft.current = null;
    redraw();
  }

  function clearMarks() {
    marks.current = [];
    draft.current = null;
    redraw();
  }

  function save() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((next) => {
      if (next) onSave(next);
    }, "image/jpeg", 0.85);
  }

  return (
    <div className="markup" role="dialog" aria-modal="true" aria-label="Mark up photo">
      <div className="markup-bar">
        <strong>Mark up photo</strong>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
      <div className="markup-stage">
        <canvas
          ref={canvasRef}
          className="markup-canvas"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
      </div>
      <div className="markup-tools">
        {(["draw", "arrow", "circle", "rect", "text"] as Tool[]).map((item) => (
          <button
            key={item}
            type="button"
            className={tool === item ? "is-on" : undefined}
            data-testid={`markup-${item}`}
            onClick={() => setTool(item)}
          >
            {item === "draw" ? "Draw" : item === "rect" ? "Box" : item[0].toUpperCase() + item.slice(1)}
          </button>
        ))}
        <button type="button" className={color === RED ? "swatch is-on swatch-red" : "swatch swatch-red"} data-testid="markup-red" aria-label="Red" onClick={() => setColor(RED)} />
        <button type="button" className={color === YELLOW ? "swatch is-on swatch-yellow" : "swatch swatch-yellow"} data-testid="markup-yellow" aria-label="Yellow" onClick={() => setColor(YELLOW)} />
        <button type="button" data-testid="markup-undo" onClick={undo}>Undo</button>
        <button type="button" data-testid="markup-clear" onClick={clearMarks}>Clear</button>
      </div>
      {tool === "text" ? (
        <label className="markup-label">
          <span>Text label</span>
          <input className="input" data-testid="markup-label" value={label} maxLength={40} placeholder="Toe crack" onChange={(event) => setLabel(event.target.value)} />
        </label>
      ) : null}
      <button type="button" className="btn btn-gold markup-save" data-testid="markup-save" onClick={save}>Save photo</button>
    </div>
  );
}
