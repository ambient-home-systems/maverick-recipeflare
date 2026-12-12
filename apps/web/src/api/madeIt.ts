import type { Asset, MadeItInput } from "@recipeflare/schema";
import type { MadeItDraft } from "../pages/recipe/household";
import { uploadAsset } from "./assets";

/** Photos already sent, so that a second try after a failed save does not send one twice. */
const sent = new WeakMap<File, Asset>();

/**
 * An entry of the timeline as the API takes it. A photo chosen on the device
 * is sent first (role `made`); one the entry already has is named again, and
 * none takes away the one it had.
 */
export async function madeItInput(draft: MadeItDraft): Promise<MadeItInput> {
  let photoId: string | null = null;
  if (draft.photo?.kind === "kept") {
    photoId = draft.photo.asset.id;
  } else if (draft.photo?.kind === "new") {
    const file = draft.photo.file;
    const asset = sent.get(file) ?? (await uploadAsset(file, "made"));
    sent.set(file, asset);
    photoId = asset.id;
  }
  return { madeOn: draft.madeOn, note: draft.note, photoId };
}
