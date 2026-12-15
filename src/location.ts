import type { Branding, Project } from "./types";

export const LOCATION_PRESETS = ["Yard", "Factory", "Workshop", "Plant", "Site", "Warehouse", "Facility"] as const;

export type LocationPreset = (typeof LOCATION_PRESETS)[number];

export function locationWord(branding: Pick<Branding, "locationWord"> | undefined): string {
  const word = branding?.locationWord?.trim();
  return word || "Yard";
}

export function recordTitle(word: string): string {
  const trimmed = word.trim() || "Yard";
  return `${trimmed} record`;
}

export function isPresetLocation(value: string): value is LocationPreset {
  return (LOCATION_PRESETS as readonly string[]).includes(value);
}

export function locationTypeOf(project: Pick<Project, "locationType">, fallback = "Yard"): string {
  const type = project.locationType?.trim();
  return type || fallback?.trim() || "Yard";
}

export function locationLabel(project: Pick<Project, "locationType" | "locationName">, fallback = "Yard"): string {
  const name = project.locationName?.trim();
  if (name) return name;
  return recordTitle(locationTypeOf(project, fallback));
}
