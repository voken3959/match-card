/* Background picker: theme tiles, photo tiles and the upload tile. */
import { THEMES, drawTheme } from "./app.js";

export function createBgUI({ els, state, loadImageSafe, render, setStatus }) {
  function renderBgGrid() {
    els.bgGrid.innerHTML = "";
    const makeTile = (name, selected, fill, onPick, extraClass = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "bg-tile" + (selected ? " selected" : "") + (extraClass ? " " + extraClass : "");
      b.title = name;
      b.setAttribute("aria-pressed", selected ? "true" : "false");
      const thumb = document.createElement("span");
      thumb.className = "bg-thumb";
      fill(thumb);
      const cap = document.createElement("span");
      cap.className = "bg-name";
      cap.textContent = name;
      b.append(thumb, cap);
      b.addEventListener("click", onPick);
      els.bgGrid.append(b);
    };
    for (const t of THEMES) {
      makeTile(
        t.name,
        state.bg.type === "theme" && state.bg.id === t.id,
        (el) => {
          const c = document.createElement("canvas");
          c.width = 128;
          c.height = 160;
          drawTheme(c.getContext("2d"), 128, 160, t);
          el.append(c);
        },
        () => chooseBg({ type: "theme", id: t.id })
      );
    }
    for (const p of state.photos) {
      makeTile(
        p.name,
        state.bg.type === "photo" && state.bg.id === p.id,
        (el) => {
          const im = document.createElement("img");
          im.src = p.src;
          im.alt = "";
          el.append(im);
        },
        () => chooseBg({ type: "photo", id: p.id, name: p.name, src: p.src })
      );
    }
    if (state.upload) {
      makeTile(
        "Your photo",
        state.bg.type === "photo" && state.bg.id === "upload",
        (el) => {
          const im = document.createElement("img");
          im.src = state.upload.src;
          im.alt = "";
          el.append(im);
        },
        () => chooseBg({ type: "photo", id: "upload", name: "Your photo", src: state.upload.src })
      );
    }
    const up = document.createElement("button");
    up.type = "button";
    up.className = "bg-tile upload";
    up.title = "Upload your own photo";
    const upThumb = document.createElement("span");
    upThumb.className = "bg-thumb";
    upThumb.textContent = "+";
    const upCap = document.createElement("span");
    upCap.className = "bg-name";
    upCap.textContent = "Upload";
    up.append(upThumb, upCap);
    up.addEventListener("click", () => els.fileInput.click());
    els.bgGrid.append(up);
  }

  async function chooseBg(bg) {
    state.bg = { ...bg };
    state.zoom = 1;
    els.zoom.value = "100";
    if (bg.type === "photo") {
      if (bg.id === "upload" && state.upload?.enhanced) {
        state.bgImg = state.upload.enhanced;
      } else {
        state.bgImg = await loadImageSafe(bg.src);
        if (!state.bgImg) setStatus("error", "That photo could not be loaded. Try another file.");
      }
    } else {
      state.bgImg = null;
    }
    els.photoCtl.hidden = state.bg.type !== "photo";
    renderBgGrid();
    render();
  }

  return { renderBgGrid, chooseBg };
}
