export const DARK_MAC = "(prefers-color-scheme: dark)";

/** Runs in <head> before the page first shows, so the wrong look never flashes. It follows the Mac until he picks one. */
export const SHOW_LOOK = `(() => {
  let look;
  try { look = localStorage.getItem("look"); } catch {}
  document.documentElement.dataset.look = look || (matchMedia("${DARK_MAC}").matches ? "dark" : "light");
})()`;
