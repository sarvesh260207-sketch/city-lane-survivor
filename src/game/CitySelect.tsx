import { useState } from "react";
import { CITIES, type CityId } from "@/game/cities";
import { Bike, Heart, Timer, MapPin } from "lucide-react";

interface Props {
  onSelect: (id: CityId) => void;
}

export function CitySelect({ onSelect }: Props) {
  const [hovered, setHovered] = useState<CityId | null>(null);

  return (
    <div className="min-h-screen px-6 py-10 relative overflow-hidden">
      {/* Background ambience */}
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          background:
            "radial-gradient(ellipse at 20% 0%, oklch(0.75 0.18 50 / 0.25), transparent 50%), radial-gradient(ellipse at 80% 100%, oklch(0.55 0.15 145 / 0.2), transparent 50%)",
        }}
      />

      <header className="relative max-w-5xl mx-auto text-center mb-12">
        <div className="inline-flex items-center gap-2 rounded-full bg-card border border-border px-4 py-1.5 mb-6">
          <Bike className="w-4 h-4 text-primary" />
          <span className="text-xs uppercase tracking-[0.25em] text-muted-foreground">
            POV Bike Survival
          </span>
        </div>
        <h1 className="text-5xl sm:text-7xl font-extrabold tracking-tight">
          <span className="text-glow text-primary">Street</span>
          <span className="text-foreground"> Rider </span>
          <span className="text-india-green">India</span>
        </h1>
        <p className="mt-4 text-muted-foreground max-w-xl mx-auto">
          Dodge traffic from a real biker's seat. Survive 25 seconds across India's busiest streets.
        </p>

        <div className="mt-6 flex items-center justify-center gap-4 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Heart className="w-4 h-4 text-accent fill-accent" /> 3 lives
          </span>
          <span className="opacity-30">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Timer className="w-4 h-4 text-primary" /> 25s to win
          </span>
          <span className="opacity-30">·</span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-india-green" /> 5 cities
          </span>
        </div>
      </header>

      <section className="relative max-w-6xl mx-auto">
        <h2 className="text-sm uppercase tracking-[0.25em] text-muted-foreground mb-4 text-center">
          Choose your city
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {CITIES.map((city) => (
            <button
              key={city.id}
              onClick={() => onSelect(city.id)}
              onMouseEnter={() => setHovered(city.id)}
              onMouseLeave={() => setHovered(null)}
              className="group relative text-left rounded-2xl overflow-hidden border border-border bg-card hover:border-primary/60 transition-all hover:-translate-y-1 hover:shadow-glow"
            >
              <div
                className="h-44 relative"
                style={{
                  background: `linear-gradient(180deg, ${city.sky[0]}, ${city.sky[1]})`,
                }}
              >
                {/* Skyline silhouettes */}
                <div className="absolute inset-x-0 bottom-0 h-24 flex items-end gap-1 px-3">
                  {Array.from({ length: 14 }).map((_, i) => {
                    const seed = (i * 37 + city.id.length * 13) % 100;
                    const h = 30 + (seed % 70);
                    return (
                      <div
                        key={i}
                        className="flex-1 rounded-t-sm"
                        style={{
                          height: `${h}%`,
                          background: city.building,
                          opacity: 0.85,
                          boxShadow: `inset 0 2px 0 ${city.accent}33`,
                        }}
                      />
                    );
                  })}
                </div>
                {/* Sun / haze */}
                <div
                  className="absolute top-6 right-6 w-12 h-12 rounded-full blur-md"
                  style={{ background: city.accent, opacity: 0.6 }}
                />
                {/* Road strip */}
                <div className="absolute inset-x-0 bottom-0 h-3" style={{ background: city.ground }} />
              </div>

              <div className="p-5">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground mb-1">
                  India
                </p>
                <h3 className="text-2xl font-bold mb-1">{city.name}</h3>
                <p className="text-sm text-muted-foreground">{city.tagline}</p>
                <div className="mt-4 flex items-center justify-between">
                  <span
                    className="inline-flex items-center gap-2 text-sm font-semibold"
                    style={{ color: city.accent }}
                  >
                    Ride here
                    <span className="transition-transform group-hover:translate-x-1">→</span>
                  </span>
                  {hovered === city.id && (
                    <span className="text-xs text-muted-foreground">Press to start</span>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      <footer className="relative max-w-5xl mx-auto mt-12 text-center text-xs text-muted-foreground">
        <p>Controls: ← → arrow keys, A/D, or tap the on-screen buttons. Inspired by classic Dr. Driving runs.</p>
      </footer>
    </div>
  );
}
