import type { Contact, CvDoc, CvEntry, Letter, Line } from "./types.ts";

const SPECIAL: Record<string, string> = {
  "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", $: "\\$", "&": "\\&", "#": "\\#", _: "\\_", "%": "\\%",
  "^": "\\textasciicircum{}", "~": "\\textasciitilde{}", "–": "--", "—": "---", "’": "'", "‘": "`", "“": "``", "”": "''",
};
export const tex = (s: string) =>
  s.replace(/\s+/g, " ").trim().replace(/[\\{}$&#_%^~–—’‘“”]/g, (c) => SPECIAL[c]);

const url = (s: string) => encodeURI(decodeURI(s)).replace(/[\\{}]/g, "").replace(/[%#&_]/g, "\\$&");
const link = (label: string, href: string) => `\\href{${url(href)}}{\\underline{${tex(label)}}}`;

function bullets(lines: Line[]) {
  if (!lines.length) return "";
  return `\n\\begin{itemize}\n    \\itemsep -3pt\n${lines.map((l) => `    \\item ${tex(l.text)}`).join("\n")}\n\\end{itemize}`;
}

function entry(e: CvEntry) {
  const right = e.links.length ? e.links.map((l) => link(l.label, l.url)).join(" $\\vert$ ") : e.right ? `\\textit{${tex(e.right)}}` : "";
  switch (e.style) {
    case "job":
      return `\\textbf{${tex(e.title)}} \\hfill ${tex(e.dates)}\\\\\n${tex(e.org)} \\hfill \\textit{${tex(e.location)}}${bullets(e.lines)}`;
    case "education":
      return `\\textbf{${tex(e.org)}} -- ${tex(e.title)} \\hfill ${tex(e.dates)}${bullets(e.lines)}`;
    case "simple":
      return `\\textbf{${tex(e.title)}}, ${tex(e.org)}${e.dates ? ` \\hfill ${tex(e.dates)}` : ""}${bullets(e.lines)}`;
    case "project":
      return `\\item \\textbf{${tex(e.title)}} \\hfill ${right}\\\\\n${e.lines
        .map((l) => (l.label ? `\\textit{${tex(l.label)}} -- ` : "") + tex(l.text))
        .join(" ")}`;
  }
}

export function toLatex(contact: Contact, doc: CvDoc): string {
  const sections = doc.sections.map((s) => {
    let body: string;
    if (s.kind === "entries") {
      const shown = s.entries.filter((e) => e.lines.length || e.style === "simple");
      if (!shown.length) return "";
      body = (shown[0].style === "project" ? "\\vspace{-1em}\n" : "") + shown.map(entry).join("\n\n");
    } else {
      if (!s.lines.length) return "";
      body = s.lines
        .map((l) => (l.label ? `\\textbf{${tex(l.label)}:} ` : "") + tex(l.text))
        .join(s.kind === "skills" ? " \\\\\n" : "\n");
    }
    return `\\begin{rSection}{${tex(s.title)}}\n${body}\n\\end{rSection}\n`;
  });
  return `\\documentclass{resume}

\\usepackage[left=0.35in,top=0.35in,right=0.35in,bottom=0.35in]{geometry}
\\hypersetup{colorlinks=true, linkcolor=black, urlcolor=black, pdftitle={${tex(contact.name)} CV}, pdfauthor={${tex(contact.name)}}}
\\def\\sectionskip{\\smallskip}
\\def\\sectionlineskip{\\smallskip}
\\def\\nameskip{\\smallskip}
\\def\\addressskip{\\smallskip}

% Keep words whole at line ends, so CV scanners read them correctly
\\hyphenpenalty=10000
\\exhyphenpenalty=10000
\\emergencystretch=2em

\\name{${tex(contact.name)}}
\\address{${[contact.phone, contact.location].filter(Boolean).map(tex).join(" \\\\ ")}}
\\address{${contact.links.map((l) => link(l.label, l.url)).join(" \\\\ ")}}

% Tells the app how full the last page is
\\AtEndDocument{\\par\\typeout{JOBTRACK-USED \\the\\pagetotal}}

\\begin{document}
\\small

${sections.filter(Boolean).join("\n")}
\\end{document}
`;
}

/** A plain letter: contact details on the right, then the job title and the text. */
export function letterToLatex(contact: Contact, title: string, letter: Letter): string {
  const links = letterLinks(contact).map((l) => `\\href{${url(l.url)}}{${tex(l.label)}}`);
  const from = [`\\textbf{${tex(contact.name)}}`, contact.phone && tex(contact.phone), ...links].filter(Boolean).join("\\\\\n");
  const address = letter.address.split("\n").map(tex).filter(Boolean).join("\\\\\n");
  const body = [address, `\\textbf{${tex(letter.heading || title)}}`, ...letter.paragraphs.map((p) => tex(p.text)), `Kind regards,\\\\\n${tex(contact.name)}`];
  return `\\documentclass[11pt,a4paper]{article}
\\usepackage[left=1in,right=1in,top=0.8in,bottom=0.8in]{geometry}
\\usepackage[hidelinks]{hyperref}
\\usepackage[parfill]{parskip}
\\hypersetup{pdftitle={${tex(contact.name)} Cover Letter}, pdfauthor={${tex(contact.name)}}}
\\hyphenpenalty=10000
\\exhyphenpenalty=10000
\\emergencystretch=6em
\\pagestyle{empty}
\\begin{document}
\\begin{flushright}
${from}
\\end{flushright}

${body.filter(Boolean).join("\n\n")}
\\end{document}
`;
}

/** A letter only needs an email address and LinkedIn, not every link on the CV. */
export const letterLinks = (contact: Contact) => contact.links.filter((l) => /^mailto:|\blinkedin\.com\//i.test(l.url));
