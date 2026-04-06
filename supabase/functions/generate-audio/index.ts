import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleGenerateAudioRequest } from "./handler.ts";

export { handleGenerateAudioRequest };

function registerGenerateAudioHandler(): void {
  initSentry();
  serveWithSentry("generate-audio", handleGenerateAudioRequest);
}

if (import.meta.main) {
  registerGenerateAudioHandler();
}
