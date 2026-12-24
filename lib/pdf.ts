import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { dataDir } from "./db.ts";
import { letterToLatex, toLatex } from "./latex.ts";
import { safeName } from "./save.ts";
import type { Contact, CvDoc, Letter } from "./types.ts";

const run = promisify(execFile);
const LINE_HEIGHT_PT = 12;

function tectonic() {
  if (process.env.TECTONIC) return process.env.TECTONIC;
  const own = path.resolve("private/bin/tectonic");
  return existsSync(own) ? own : "tectonic";
}

export type Built = { pdf: Buffer; pages: number; linesOver: number };

async function compile(source: string): Promise<{ pdf: Buffer; pages: number; log: string }> {
  const parent = path.join(dataDir, "build");
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const dir = await mkdtemp(path.join(parent, "pdf-"));
  try {
    await copyFile(path.resolve("assets/resume.cls"), path.join(dir, "resume.cls"));
    await writeFile(path.join(dir, "out.tex"), source);
    try {
      await run(tectonic(), ["--untrusted", "--keep-logs", "out.tex"], { cwd: dir, timeout: 180_000 });
    } catch (e) {
      const { code, stderr } = e as { code?: string; stderr?: string };
      if (code === "ENOENT") throw new Error("The PDF maker (tectonic) isn’t installed.");
      throw new Error(`The PDF couldn’t be made. ${stderr?.match(/error: .*/)?.[0] ?? ""}`);
    }
    const log = await readFile(path.join(dir, "out.log"), "utf8");
    const pages = Number(log.match(/Output written on .*?\((\d+) pages?/s)?.[1]);
    if (!pages) throw new Error("The PDF was made, but its pages couldn’t be counted.");
    return { pdf: await readFile(path.join(dir, "out.pdf")), pages, log };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function buildPdf(contact: Contact, doc: CvDoc): Promise<Built> {
  const { pdf, pages, log } = await compile(toLatex(contact, doc));
  const used = Number(log.match(/JOBTRACK-USED ([\d.]+)pt/)?.[1] ?? 0);
  return { pdf, pages, linesOver: pages > 1 ? Math.max(1, Math.ceil(used / LINE_HEIGHT_PT)) + (pages - 2) * 60 : 0 };
}

export const buildLetterPdf = (contact: Contact, title: string, letter: Letter) => compile(letterToLatex(contact, title, letter));

export function pdfDownload(pdf: Buffer, name: string): Response {
  const safe = safeName(name);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safe.replace(/[^\x20-\x7e]/g, "")}.pdf"; filename*=UTF-8''${encodeURIComponent(safe)}.pdf`,
      "Cache-Control": "no-store",
    },
  });
}
