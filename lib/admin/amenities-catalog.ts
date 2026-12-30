export type AmenityOption = {
  id: string;
  label: string;
  category: string;
};

export const AMENITY_CATEGORIES = [
  "General",
  "Bedroom",
  "Bathroom",
  "Kitchen",
  "Food and beverage",
  "Media and technology",
  "Internet",
  "Outdoor",
  "Views",
  "Accessibility",
  "Safety and security",
  "Cleaning",
  "Services",
] as const;

export const AMENITY_CATALOG: AmenityOption[] = [
  { id: "air_conditioning", label: "Air conditioning", category: "General" },
  { id: "ceiling_fan", label: "Ceiling fan", category: "General" },
  { id: "soundproofing", label: "Soundproofing", category: "General" },
  { id: "private_entrance", label: "Private entrance", category: "General" },
  { id: "mosquito_net", label: "Mosquito net", category: "Bedroom" },
  { id: "wardrobe", label: "Wardrobe", category: "Bedroom" },
  { id: "desk", label: "Desk", category: "Bedroom" },
  { id: "seating_area", label: "Seating area", category: "Bedroom" },
  { id: "linen", label: "Linen", category: "Bedroom" },
  { id: "towels", label: "Towels", category: "Bathroom" },
  { id: "free_toiletries", label: "Free toiletries", category: "Bathroom" },
  { id: "hairdryer", label: "Hairdryer", category: "Bathroom" },
  { id: "minibar", label: "Minibar", category: "Food and beverage" },
  { id: "electric_kettle", label: "Electric kettle", category: "Kitchen" },
  { id: "tea_coffee", label: "Tea and coffee facilities", category: "Kitchen" },
  { id: "refrigerator", label: "Refrigerator", category: "Kitchen" },
  { id: "dining_area", label: "Dining area", category: "Kitchen" },
  { id: "television", label: "Television", category: "Media and technology" },
  { id: "flat_screen_tv", label: "Flat-screen TV", category: "Media and technology" },
  { id: "free_wifi", label: "Free Wi-Fi", category: "Internet" },
  { id: "balcony", label: "Balcony", category: "Outdoor" },
  { id: "terrace", label: "Terrace", category: "Outdoor" },
  { id: "patio", label: "Patio", category: "Outdoor" },
  { id: "outdoor_furniture", label: "Outdoor furniture", category: "Outdoor" },
  { id: "river_view", label: "River view", category: "Views" },
  { id: "garden_view", label: "Garden view", category: "Views" },
  { id: "pool_view", label: "Pool view", category: "Views" },
  { id: "safety_deposit_box", label: "Safety deposit box", category: "Safety and security" },
  { id: "smoke_alarm", label: "Smoke alarm", category: "Safety and security" },
  { id: "fire_extinguisher", label: "Fire extinguisher", category: "Safety and security" },
  { id: "ironing", label: "Ironing facilities", category: "Cleaning" },
];