/** UI capabilities, not a claim that a local source exists or is scientifically ready. */
export const datasetRegistry: Record<string, { name: string; resolutions: readonly number[] }> = {
  seascape: { name: "Seascape", resolutions: [6, 8] },
  governance: { name: "Governance", resolutions: [6, 8] },
  human: { name: "Human", resolutions: [7] },
  oceanography: { name: "Oceanography", resolutions: [5, 6] },
  meteorology: { name: "Meteorology", resolutions: [5] },
  "marine-mammals": { name: "Marine mammals", resolutions: [6] },
  hydrology: { name: "Hydrology", resolutions: [6] },
};

export const datasetNames = Object.fromEntries(Object.entries(datasetRegistry).map(([id, value]) => [id, value.name]));
