import { execFile } from "node:child_process";
import { access, writeFile } from "node:fs/promises";
import path from "node:path";

/** Where finished PDFs are saved, or null to download them in the browser. The demo never writes to a real folder. */
export const saveFolder = () => (process.env.JOBTRACK_DEMO ? null : process.env.JOBTRACK_SAVE_TO || null);

export const safeName = (name: string) => name.replace(/[\\/:*?"<>|\r\n]/g, "").trim();

/** Saves without ever replacing a file: a second one is called "Name 2.pdf". Returns the name used. */
export async function saveNew(folder: string, name: string, pdf: Buffer): Promise<string> {
  for (let n = 1; ; n++) {
    const file = `${safeName(name)}${n > 1 ? ` ${n}` : ""}.pdf`;
    try {
      await writeFile(path.join(folder, file), pdf, { flag: "wx" });
      return file;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
}

/** Shows a saved PDF in Finder. Only looks inside the save folder. */
export async function reveal(file: string): Promise<void> {
  const folder = saveFolder();
  if (!folder || !file.endsWith(".pdf")) return;
  const full = path.join(folder, path.basename(file));
  await access(full);
  execFile("open", ["-R", full]);
}
