import { useEffect, useRef, useState } from "react";
import { BikeGame } from "@/game/BikeGame";
import { getCity, type CityId } from "@/game/cities";
import { ChevronLeft, ChevronRight, Heart, Timer, Gauge, RotateCcw, Home } from "lucide-react";

interface Props {
  cityId: CityId;
  onExit: () => void;
}

interface UIState {
  lives: number;
  timeLeft: number;
  status: "playing" | "won" | "lost";
  speed: number;
  lane: number;
}

export function GameScreen({ cityId, onExit }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<BikeGame | null>(null);
  const [ui, setUi] = useState<UIState>({ lives: 3, timeLeft: 25, status: "playing", speed: 0, lane: 0 });
  const [runKey, setRunKey] = useState(0);

  const city = getCity(cityId);

  useEffect(() => {
    if (!containerRef.current) return;
    const g = new BikeGame(containerRef.current, city, setUi);
    gameRef.current = g;
    return () => g.destroy();
  }, [cityId, runKey, city]);

  return (
    <div className="fixed inset-0 bg-black select-none">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Top HUD */}
      <div className="absolute top-0 inset-x-0 p-4 flex items-center justify-between pointer-events-none">
        <button
          onClick={onExit}
          className="pointer-events-auto rounded-lg bg-black/55 backdrop-blur px-3 py-2 text-sm flex items-center gap-2 border border-white/10 hover:bg-black/70"
        >
          <Home className="w-4 h-4" /> Exit
        </button>

        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-black/55 backdrop-blur px-3 py-2 border border-white/10 flex items-center gap-2">
            <Timer className="w-4 h-4 text-primary" />
            <span className="font-mono text-lg tabular-nums">{ui.timeLeft.toFixed(1)}s</span>
          </div>
          <div className="rounded-lg bg-black/55 backdrop-blur px-3 py-2 border border-white/10 flex items-center gap-1.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <Heart
                key={i}
                className={`w-5 h-5 ${i < ui.lives ? "fill-accent text-accent" : "text-white/20"}`}
              />
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-black/55 backdrop-blur px-3 py-2 border border-white/10 flex items-center gap-2">
          <Gauge className="w-4 h-4 text-primary" />
          <span className="font-mono text-lg tabular-nums">{ui.speed}</span>
          <span className="text-xs text-white/60">km/h</span>
        </div>
      </div>

      {/* City label */}
      <div className="absolute top-20 inset-x-0 text-center pointer-events-none">
        <p className="text-xs uppercase tracking-[0.3em] text-white/60">Riding through</p>
        <p className="text-lg font-semibold text-white/90 text-glow">{city.name}</p>
      </div>

      {/* Lane indicator */}
      <div className="absolute bottom-32 inset-x-0 flex justify-center gap-2 pointer-events-none">
        {[-1, 0, 1].map((l) => (
          <div
            key={l}
            className={`h-1.5 w-10 rounded-full transition-colors ${ui.lane === l ? "bg-primary shadow-glow" : "bg-white/20"}`}
          />
        ))}
      </div>

      {/* Controls */}
      <div className="absolute bottom-0 inset-x-0 p-6 flex items-center justify-between">
        <button
          onTouchStart={(e) => { e.preventDefault(); gameRef.current?.move(-1); }}
          onMouseDown={() => gameRef.current?.move(-1)}
          className="w-24 h-24 rounded-full bg-white/10 backdrop-blur-md border border-white/20 active:bg-primary/40 flex items-center justify-center shadow-2xl"
          aria-label="Move left"
        >
          <ChevronLeft className="w-10 h-10" />
        </button>
        <p className="text-xs text-white/50 text-center hidden sm:block">
          Arrow keys or tap to swerve
        </p>
        <button
          onTouchStart={(e) => { e.preventDefault(); gameRef.current?.move(1); }}
          onMouseDown={() => gameRef.current?.move(1)}
          className="w-24 h-24 rounded-full bg-white/10 backdrop-blur-md border border-white/20 active:bg-primary/40 flex items-center justify-center shadow-2xl"
          aria-label="Move right"
        >
          <ChevronRight className="w-10 h-10" />
        </button>
      </div>

      {/* Result overlay */}
      {ui.status !== "playing" && (
        <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-card border border-border p-8 text-center shadow-2xl">
            <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground mb-2">
              {city.name}
            </p>
            <h2 className={`text-5xl font-extrabold mb-2 ${ui.status === "won" ? "text-primary text-glow" : "text-destructive"}`}>
              {ui.status === "won" ? "Survived!" : "Wiped Out"}
            </h2>
            <p className="text-muted-foreground mb-6">
              {ui.status === "won"
                ? "You made it 25 seconds through traffic."
                : `You held on for ${(25 - ui.timeLeft).toFixed(1)}s.`}
            </p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => setRunKey((k) => k + 1)}
                className="px-5 py-3 rounded-lg bg-primary text-primary-foreground font-semibold flex items-center gap-2 hover:opacity-90"
              >
                <RotateCcw className="w-4 h-4" /> Retry
              </button>
              <button
                onClick={onExit}
                className="px-5 py-3 rounded-lg bg-secondary text-secondary-foreground font-semibold flex items-center gap-2 hover:opacity-80"
              >
                <Home className="w-4 h-4" /> Cities
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
