import { Fragment, type ReactNode } from "react";

/**
 * Renders the small Markdown subset used in knowledge base articles:
 * # / ## / ### headings, "- " bullets, pipe tables, **bold**, [links](url),
 * ![images](url), and plain paragraphs. Output is React elements only, so no
 * raw HTML from the article body is ever injected. Plain-text articles render
 * the same way they did before (paragraphs split on blank lines).
 */

const SAFE_URL = /^(https?:\/\/|\/)[^\s]*$/;

/** Inline formatting: images, links, bold, bare web addresses. */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(!\[([^\]]*)\]\(([^)\s]+)\))|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(https?:\/\/[^\s]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${keyBase}-${i++}`;
    if (m[1]) {
      if (SAFE_URL.test(m[3])) out.push(<img key={k} src={m[3]} alt={m[2]} className="my-2 w-full rounded-lg" loading="lazy" />);
      else out.push(m[1]);
    } else if (m[4]) {
      if (SAFE_URL.test(m[6])) out.push(<a key={k} href={m[6]} target="_blank" rel="noopener noreferrer" className="break-all underline">{m[5]}</a>);
      else out.push(m[4]);
    } else if (m[7]) {
      out.push(<strong key={k} className="font-semibold text-black">{m[8]}</strong>);
    } else if (m[9]) {
      out.push(<a key={k} href={m[9]} target="_blank" rel="noopener noreferrer" className="break-all underline">{m[9]}</a>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function isTableRow(line: string) {
  return /^\s*\|.*\|\s*$/.test(line);
}

function splitRow(line: string) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

export function KbMarkdown({ body }: { body: string }) {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let para: string[] = [];
  let list: string[] = [];
  let k = 0;

  const flushPara = () => {
    if (para.length) {
      const key = `p${k++}`;
      blocks.push(<p key={key} className="whitespace-pre-wrap">{inline(para.join("\n"), key)}</p>);
      para = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      const key = `ul${k++}`;
      blocks.push(
        <ul key={key} className="list-disc space-y-1 pl-6">
          {list.map((item, i) => <li key={i}>{inline(item, `${key}-${i}`)}</li>)}
        </ul>
      );
      list = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) { flushPara(); flushList(); continue; }

    const h = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (h) {
      flushPara(); flushList();
      const key = `h${k++}`;
      const cls = h[1].length === 1 ? "mt-4 font-serif text-xl text-black" : h[1].length === 2 ? "mt-4 font-serif text-lg text-black" : "mt-3 font-semibold text-black";
      const Tag = h[1].length === 1 ? "h3" : h[1].length === 2 ? "h4" : "h5";
      blocks.push(<Tag key={key} className={cls}>{inline(h[2], key)}</Tag>);
      continue;
    }

    if (/^[-•]\s+/.test(trimmed)) {
      flushPara();
      list.push(trimmed.replace(/^[-•]\s+/, ""));
      continue;
    }

    if (isTableRow(trimmed) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flushPara(); flushList();
      const header = splitRow(trimmed);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && isTableRow(lines[j])) { rows.push(splitRow(lines[j])); j++; }
      i = j - 1;
      const key = `t${k++}`;
      blocks.push(
        <div key={key} className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr>{header.map((c, ci) => <th key={ci} className="border-b border-black/20 py-1.5 pr-4 font-semibold text-black">{inline(c, `${key}-h${ci}`)}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>{r.map((c, ci) => <td key={ci} className="border-b border-black/10 py-1.5 pr-4">{inline(c, `${key}-${ri}-${ci}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    flushList();
    para.push(trimmed);
  }
  flushPara();
  flushList();

  return <Fragment>{blocks}</Fragment>;
}
