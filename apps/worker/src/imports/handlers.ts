import { importFromPhoto } from "./photo";
import type { ImportHandlers } from "./runner";
import { importFromText } from "./text";
import { importFromUrl } from "./url";
import { importFromVideo } from "./video";

/** One handler for each kind of import the app can do. A kind with no handler fails with a message saying so. */
export const IMPORT_HANDLERS: ImportHandlers = {
  url: importFromUrl,
  text: importFromText,
  photo: importFromPhoto,
  video: importFromVideo,
};
