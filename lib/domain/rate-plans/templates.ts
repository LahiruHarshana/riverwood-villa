import type { RatePlanPricingMode } from "@/lib/domain/rate-plans/types";

export type RatePlanTemplateId =
  | "standard"
  | "non_refundable"
  | "breakfast"
  | "half_board"
  | "early_bird"
  | "long_stay"
  | "custom";

export type RatePlanTemplate = {
  id: RatePlanTemplateId;
  name: string;
  description: string;
  suggestedPublicName: string;
  suggestedInternalName: string;
  suggestedCode: string;
  suggestedPricingMode: RatePlanPricingMode;
  suggestedMealArrangement: "room_only" | "breakfast" | "half_board" | "custom";
  notes: string[];
};

/**
 * Templates only suggest structure. They never invent owner prices, discounts,
 * meal services, or cancellation terms, and they never create active plans.
 */
export const RATE_PLAN_TEMPLATES: RatePlanTemplate[] = [
  {
    id: "standard",
    name: "Standard Rate",
    description: "Start from the room base price. You will enter commercial terms yourself.",
    suggestedPublicName: "Standard Rate",
    suggestedInternalName: "Standard Rate",
    suggestedCode: "STANDARD",
    suggestedPricingMode: "room_base",
    suggestedMealArrangement: "room_only",
    notes: ["Uses the published room base price.", "Does not set discounts or cancellation rules."],
  },
  {
    id: "non_refundable",
    name: "Non-refundable",
    description: "Prepare a derived plan. Enter the parent, adjustment and cancellation terms explicitly.",
    suggestedPublicName: "Non-refundable",
    suggestedInternalName: "Non-refundable",
    suggestedCode: "NON_REFUNDABLE",
    suggestedPricingMode: "derived_percent",
    suggestedMealArrangement: "room_only",
    notes: ["Does not invent a discount percentage.", "Cancellation terms must be configured by an administrator."],
  },
  {
    id: "breakfast",
    name: "Breakfast Included",
    description: "Prepare a meal-inclusive offer. Confirm meals and any price adjustment yourself.",
    suggestedPublicName: "Breakfast Included",
    suggestedInternalName: "Breakfast Included",
    suggestedCode: "BREAKFAST",
    suggestedPricingMode: "derived_fixed",
    suggestedMealArrangement: "breakfast",
    notes: ["Does not invent a meal supplement amount.", "Does not assume breakfast is offered."],
  },
  {
    id: "half_board",
    name: "Half Board",
    description: "Prepare a half-board offer. Confirm included meals and pricing yourself.",
    suggestedPublicName: "Half Board",
    suggestedInternalName: "Half Board",
    suggestedCode: "HALF_BOARD",
    suggestedPricingMode: "derived_fixed",
    suggestedMealArrangement: "half_board",
    notes: ["Does not invent meal services.", "Does not invent a price adjustment."],
  },
  {
    id: "early_bird",
    name: "Early Bird",
    description: "Prepare an advance-purchase offer. Enter the minimum advance days and adjustment yourself.",
    suggestedPublicName: "Early Bird",
    suggestedInternalName: "Early Bird",
    suggestedCode: "EARLY_BIRD",
    suggestedPricingMode: "derived_percent",
    suggestedMealArrangement: "room_only",
    notes: ["Does not invent a discount or advance-booking window."],
  },
  {
    id: "long_stay",
    name: "Long Stay",
    description: "Prepare a longer-stay offer. Enter the minimum nights and adjustment yourself.",
    suggestedPublicName: "Long Stay",
    suggestedInternalName: "Long Stay",
    suggestedCode: "LONG_STAY",
    suggestedPricingMode: "derived_percent",
    suggestedMealArrangement: "room_only",
    notes: ["Does not invent a minimum stay or discount."],
  },
  {
    id: "custom",
    name: "Custom Rate",
    description: "Start with a blank commercial configuration.",
    suggestedPublicName: "",
    suggestedInternalName: "",
    suggestedCode: "",
    suggestedPricingMode: "room_base",
    suggestedMealArrangement: "custom",
    notes: ["Every field remains administrator-configured."],
  },
];
