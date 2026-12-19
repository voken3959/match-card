/* Photo picker UI: one upload tile and the placeholder button on the preview. */
export function createBgUI({ els, state, loadImageSafe, render, setStatus }) {
  const $ = (id) => document.getElementById(id);
  const pick = $("photoPick");
  const pickText = $("photoPickText");
  const thumb = $("photoThumb");
  const remove = $("removePhoto");
  const placeholder = $("photoPlaceholder");
  const ctl = els.photoCtl || $("photoCtl");

  function syncPhotoUI() {
    const hasUpload = Boolean(state.upload && state.upload.src);
    const hasPhoto = state.bg && state.bg.type === "photo" && Boolean(state.bgImg);
    if (placeholder) placeholder.hidden = hasPhoto;
    if (pickText) pickText.textContent = hasUpload ? "Change photo" : "Add photo";
    if (thumb) {
      if (hasUpload) {
        if (thumb.getAttribute("src") !== state.upload.src) thumb.src = state.upload.src;
        thumb.hidden = false;
      } else {
        thumb.hidden = true;
        thumb.removeAttribute("src");
      }
    }
    if (remove) remove.hidden = !hasUpload;
    if (ctl) ctl.hidden = !(state.bg && state.bg.type === "photo");
  }

  async function setUpload(upload) {
    if (!upload || !upload.src) return;
    state.upload = upload;
    state.bg = { type: "photo", id: "upload", src: upload.src };
    state.zoom = 1;
    if (els.zoom) els.zoom.value = "100";
    let img = upload.enhanced || null;
    if (!img) {
      img = await loadImageSafe(upload.src);
      if (!img) setStatus("error", "That photo could not be loaded. Try another file.");
    }
    state.bgImg = img || null;
    syncPhotoUI();
    render();
  }

  function clearPhoto() {
    state.upload = null;
    state.bgImg = null;
    state.bg = { type: "none" };
    state.zoom = 1;
    if (els.zoom) els.zoom.value = "100";
    syncPhotoUI();
    render();
  }

  if (pick) pick.addEventListener("click", () => els.fileInput && els.fileInput.click());
  if (placeholder) placeholder.addEventListener("click", () => els.fileInput && els.fileInput.click());
  if (remove) remove.addEventListener("click", clearPhoto);

  syncPhotoUI();
  return { setUpload, clearPhoto, syncPhotoUI };
}
