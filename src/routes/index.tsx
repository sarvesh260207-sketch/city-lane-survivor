import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CitySelect } from "@/game/CitySelect";
import { GameScreen } from "@/game/GameScreen";
import type { CityId } from "@/game/cities";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Street Rider India — POV Bike Survival" },
      {
        name: "description",
        content:
          "First-person bike racing through Bangalore, Hyderabad, Chennai, Mumbai and Delhi. Dodge traffic for 25 seconds with 3 lives.",
      },
      { property: "og:title", content: "Street Rider India — POV Bike Survival" },
      {
        property: "og:description",
        content:
          "Dodge city traffic from the biker's seat across 5 Indian cities. Survive 25 seconds to win.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  const [city, setCity] = useState<CityId | null>(null);
  if (city) return <GameScreen cityId={city} onExit={() => setCity(null)} />;
  return <CitySelect onSelect={setCity} />;
}
