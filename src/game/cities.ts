export type CityId = "bangalore" | "hyderabad" | "chennai" | "mumbai" | "delhi";

export interface City {
  id: CityId;
  name: string;
  tagline: string;
  // sky gradient (top, bottom) and ground tint, building tint
  sky: [string, string];
  ground: string;
  building: string;
  accent: string;
  fog: string;
}

export const CITIES: City[] = [
  {
    id: "bangalore",
    name: "Bangalore",
    tagline: "Silicon Valley of India",
    sky: ["#3a5a7a", "#9bb5c9"],
    ground: "#2a2a2e",
    building: "#5a6a7a",
    accent: "#7fb069",
    fog: "#aac0d0",
  },
  {
    id: "hyderabad",
    name: "Hyderabad",
    tagline: "City of Pearls",
    sky: ["#c97b3a", "#f2c48a"],
    ground: "#3a2f28",
    building: "#a07050",
    accent: "#d4a574",
    fog: "#e8c69a",
  },
  {
    id: "chennai",
    name: "Chennai",
    tagline: "Gateway of South India",
    sky: ["#2a6b8a", "#8ec4d8"],
    ground: "#3a3530",
    building: "#c08560",
    accent: "#4aa3b8",
    fog: "#a8c8d8",
  },
  {
    id: "mumbai",
    name: "Mumbai",
    tagline: "City of Dreams",
    sky: ["#4a4a6a", "#a0a0b8"],
    ground: "#2c2c30",
    building: "#7a7080",
    accent: "#e8a838",
    fog: "#b8b8c4",
  },
  {
    id: "delhi",
    name: "Delhi",
    tagline: "The Capital",
    sky: ["#b08a4a", "#e8d0a0"],
    ground: "#3a3024",
    building: "#b08858",
    accent: "#c84028",
    fog: "#e0c898",
  },
];

export const getCity = (id: CityId) => CITIES.find((c) => c.id === id)!;
