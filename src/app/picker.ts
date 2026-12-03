/** The system file picker, for images. */

import { isImageFile } from "../core/files";
import { session } from "./session.svelte";

/** Let the user pick image files; `multiple` or just one. */
function pickImages(multiple: boolean, picked: (files: File[]) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = multiple;
  input.accept = "image/*,.heic,.heif";
  input.onchange = () => picked([...(input.files ?? [])].filter(isImageFile));
  input.click();
}

/** Pick images to work on: they're added to the session. */
export function chooseImages(): void {
  pickImages(true, (files) => void session.addFiles(files));
}

/** Pick one image, for a setting (a logo). */
export function chooseImage(picked: (file: File) => void): void {
  pickImages(false, ([file]) => file && picked(file));
}
