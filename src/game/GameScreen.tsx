import { useEffect, useRef, useState } from "react";
import { BikeGame } from "@/game/BikeGame";
import { BollywoodMusic } from "@/game/BollywoodMusic";
import { getCity, type CityId } from "@/game/cities";
import { ChevronLeft, ChevronRight, Heart, Timer, Gauge, RotateCcw, Home, Volume2, VolumeX } from "lucide-react";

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
  hitPulse: number;
}

export function GameScreen({ cityId, onExit }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<BikeGame | null>(null);
  const musicRef = useRef<BollywoodMusic | null>(null);
  const lastPulseRef = useRef(0);
  const [ui, setUi] = useState<UIState>({ lives: 3, timeLeft: 30, status: "playing", speed: 0, lane: 0, hitPulse: 0 });
  const [runKey, setRunKey] = useState(0);
  const [muted, setMuted] = useState(false);
  const [flash, setFlash] = useState(0); // 0 (no) or timestamp to trigger CSS animation

  const city = getCity(cityId);

  useEffect(() => {
    if (!containerRef.current) return;
    const g = new BikeGame(containerRef.current, city, setUi);
    gameRef.current = g;

    // Music
    const m = new BollywoodMusic();
    musicRef.current = m;
    m.start().catch(() => {});
    m.setMuted(muted);

    return () => {
      g.destroy();
      m.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cityId, runKey]);

  // Trigger damage flash whenever hitPulse increments
  useEffect(() => {
    if (ui.hitPulse !== lastPulseRef.current) {
      lastPulseRef.current = ui.hitPulse;
      if (ui.hitPulse > 0) setFlash(Date.now());
    }
  }, [ui.hitPulse]);

  // Pause music on win/lose
  useEffect(() => {
    if (ui.status !== "playing") musicRef.current?.setMuted(true);
  }, [ui.status]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    musicRef.current?.setMuted(next);
  };

  const damagePct = Math.max(0, Math.min(100, ((3 - ui.lives) / 3) * 100));

  // Toggle a shake class for one animation cycle when a hit happens
  const [shaking, setShaking] = useState(false);
  useEffect(() => {
    if (!flash) return;
    setShaking(false);
    const raf = requestAnimationFrame(() => setShaking(true));
    const t = setTimeout(() => setShaking(false), 480);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [flash]);

  return (
    <div className="fixed inset-0 bg-black select-none overflow-hidden">
      <div
        ref={containerRef}
        className={`absolute inset-0 ${shaking ? "animate-[screen-shake_0.45s_ease-out]" : ""}`}
      />

      {/* Damage red vignette flash */}
      {flash > 0 && (
        <div
          key={`flash-${flash}`}
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse at center, transparent 30%, rgba(220,20,20,0.55) 90%)",
            animation: "damage-flash 0.6s ease-out forwards",
          }}
          onAnimationEnd={() => setFlash(0)}
        />
      )}

      {/* Persistent damage vignette based on lives lost */}
      {damagePct > 0 && ui.status === "playing" && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity"
          style={{
            background:
              "radial-gradient(ellipse at center, transparent 45%, rgba(180,20,20,0.35) 95%)",
            opacity: damagePct / 100,
          }}
        />
      )}

      {/* Top HUD */}
      <div className="absolute top-0 inset-x-0 p-4 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-2">
          <button
            onClick={onExit}
            className="pointer-events-auto rounded-lg bg-black/55 backdrop-blur px-3 py-2 text-sm flex items-center gap-2 border border-white/10 hover:bg-black/70"
          >
            <Home className="w-4 h-4" /> Exit
          </button>
          <button
            onClick={toggleMute}
            className="pointer-events-auto rounded-lg bg-black/55 backdrop-blur px-3 py-2 text-sm flex items-center gap-2 border border-white/10 hover:bg-black/70"
            aria-label={muted ? "Unmute music" : "Mute music"}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-black/55 backdrop-blur px-3 py-2 border border-white/10 flex items-center gap-2">
            <Timer className="w-4 h-4 text-primary" />
            <span className="font-mono text-lg tabular-nums">{ui.timeLeft.toFixed(1)}s</span>
          </div>
          <div className="rounded-lg bg-black/55 backdrop-blur px-3 py-2 border border-white/10 flex items-center gap-1.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <Heart
                key={i}
                className={`w-5 h-5 transition-transform ${i < ui.lives ? "fill-accent text-accent" : "text-white/20 scale-90"}`}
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

      {/* Damage bar */}
      <div className="absolute top-16 inset-x-0 flex justify-center pointer-events-none">
        <div className="w-56 h-1.5 rounded-full bg-white/15 overflow-hidden border border-white/10">
          <div
            className="h-full transition-all"
            style={{
              width: `${damagePct}%`,
              background: `linear-gradient(90deg, hsl(45 90% 55%), hsl(0 85% 55%))`,
            }}
          />
        </div>
      </div>

      {/* City label */}
      <div className="absolute top-24 inset-x-0 text-center pointer-events-none">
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
                ? "You made it 30 seconds through traffic."
                : `You held on for ${(30 - ui.timeLeft).toFixed(1)}s.`}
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
