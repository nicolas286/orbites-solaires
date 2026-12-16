export function qualityLimits(renderer, quality) {
  const small = navigator.deviceMemory <= 4 || matchMedia("(pointer: coarse)").matches;
  const economy = quality === "low" || (quality === "auto" && small);
  const max = renderer.capabilities.maxTextureSize;
  const tier = max < 4096 || economy ? 2 : max >= 8192 && !small && quality === "high" ? 8 : 4;
  return { tier, dpr: economy ? 1 : quality === "high" ? 2 : 1.5 };
}
