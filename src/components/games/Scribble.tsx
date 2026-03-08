import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Home, Trash2, Undo } from "lucide-react";

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  points: Point[];
  color: string;
  width: number;
}

const COLORS = [
  { name: "Cyan", value: "hsl(180, 100%, 50%)" },
  { name: "Orange", value: "hsl(32, 100%, 55%)" },
  { name: "Pink", value: "hsl(330, 100%, 60%)" },
  { name: "Green", value: "hsl(140, 70%, 50%)" },
  { name: "White", value: "hsl(0, 0%, 100%)" },
];

const BRUSH_SIZES = [4, 8, 14];

interface ScribbleProps {
  onBack: () => void;
}

export function Scribble({ onBack }: ScribbleProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [selectedColor, setSelectedColor] = useState(COLORS[0].value);
  const [brushSize, setBrushSize] = useState(BRUSH_SIZES[1]);

  const getCanvasPoint = (e: React.TouchEvent | React.MouseEvent): Point | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    if ("touches" in e) {
      const touch = e.touches[0];
      return { x: (touch.clientX - rect.left) * scaleX, y: (touch.clientY - rect.top) * scaleY };
    }
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  };

  const drawSegment = (from: Point, to: Point, color: string, width: number) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };

  const drawDot = (point: Point, color: string, width: number) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(point.x, point.y, width / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const startDrawing = (e: React.TouchEvent | React.MouseEvent) => {
    e.preventDefault();
    const point = getCanvasPoint(e);
    if (!point) return;
    isDrawingRef.current = true;
    currentStrokeRef.current = { points: [point], color: selectedColor, width: brushSize };
    drawDot(point, selectedColor, brushSize);
  };

  const draw = (e: React.TouchEvent | React.MouseEvent) => {
    if (!isDrawingRef.current || !currentStrokeRef.current) return;
    e.preventDefault();
    const point = getCanvasPoint(e);
    if (!point) return;
    const stroke = currentStrokeRef.current;
    const lastPoint = stroke.points[stroke.points.length - 1];
    stroke.points.push(point);
    drawSegment(lastPoint, point, stroke.color, stroke.width);
  };

  const stopDrawing = () => {
    if (!isDrawingRef.current) return;
    const stroke = currentStrokeRef.current;
    if (stroke && stroke.points.length > 0) {
      setStrokes((prev) => [...prev, stroke]);
    }
    isDrawingRef.current = false;
    currentStrokeRef.current = null;
  };

  const renderAllStrokes = useCallback((strokeList: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "hsl(220, 20%, 6%)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    strokeList.forEach((stroke) => {
      if (stroke.points.length === 1) {
        ctx.beginPath();
        ctx.fillStyle = stroke.color;
        ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.width / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      ctx.stroke();
    });
  }, []);

  // Re-render on undo/clear
  useEffect(() => {
    renderAllStrokes(strokes);
  }, [strokes, renderAllStrokes]);

  // Resize canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      canvas.width = parent.clientWidth * 2;
      canvas.height = parent.clientHeight * 2;
      renderAllStrokes(strokes);
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
    // strokes accessed via closure; resize only needs latest committed strokes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderAllStrokes]);

  const clearCanvas = () => {
    setStrokes([]);
    currentStrokeRef.current = null;
  };

  const undo = () => {
    setStrokes((prev) => prev.slice(0, -1));
  };

  return (
    <div className="min-h-screen bg-hero-gradient flex flex-col">
      <header className="flex items-center justify-between p-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <Home className="w-5 h-5" />
        </Button>
        <h1 className="font-display font-bold text-xl">Scribble</h1>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={undo} disabled={strokes.length === 0}>
            <Undo className="w-5 h-5" />
          </Button>
          <Button variant="ghost" size="icon" onClick={clearCanvas}>
            <Trash2 className="w-5 h-5" />
          </Button>
        </div>
      </header>

      <div className="flex-1 relative mx-4 mb-4 rounded-2xl overflow-hidden border border-border">
        <canvas
          ref={canvasRef}
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
          onTouchStart={startDrawing}
          onTouchMove={draw}
          onTouchEnd={stopDrawing}
          className="absolute inset-0 w-full h-full touch-none cursor-crosshair"
        />
      </div>

      <div className="p-4 bg-card border-t border-border">
        <div className="flex items-center justify-between gap-4">
          <div className="flex gap-2">
            {COLORS.map((color) => (
              <button
                key={color.name}
                onClick={() => setSelectedColor(color.value)}
                className={cn(
                  "w-8 h-8 rounded-full transition-all duration-200",
                  selectedColor === color.value && "ring-2 ring-offset-2 ring-offset-card ring-foreground scale-110"
                )}
                style={{ backgroundColor: color.value }}
              />
            ))}
          </div>
          <div className="flex gap-2 items-center">
            {BRUSH_SIZES.map((size) => (
              <button
                key={size}
                onClick={() => setBrushSize(size)}
                className={cn(
                  "rounded-full bg-foreground transition-all duration-200",
                  brushSize === size && "ring-2 ring-offset-2 ring-offset-card ring-primary"
                )}
                style={{ width: size + 8, height: size + 8 }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
