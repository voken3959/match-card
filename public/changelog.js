export const CHANGELOG_VERSION = "1.3.0-beta.2";

const STORAGE_KEY = "fsrm_seen_changelog_version";

export function initChangelog() {
  const dialog = document.getElementById("changelogDialog");
  const closeButton = document.getElementById("changelogClose");
  const continueButton = document.getElementById("changelogContinue");
  const version = document.getElementById("changelogVersion");
  if (!dialog || !closeButton || !continueButton) return;

  if (version) version.textContent = CHANGELOG_VERSION;
  let seenVersion = null;
  try {
    seenVersion = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    console.warn("Could not read the saved changelog version.", error);
  }

  function rememberVersion() {
    try {
      localStorage.setItem(STORAGE_KEY, CHANGELOG_VERSION);
    } catch (error) {
      console.warn("Could not save the changelog version.", error);
    }
  }

  dialog.addEventListener("close", rememberVersion, { once: true });

  function dismiss() {
    if (typeof dialog.close === "function") dialog.close();
    else {
      dialog.removeAttribute("open");
      rememberVersion();
    }
  }

  closeButton.addEventListener("click", dismiss);
  continueButton.addEventListener("click", dismiss);

  if (seenVersion !== CHANGELOG_VERSION) {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }
}
