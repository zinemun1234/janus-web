"use client";
import { useState } from "react";

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    try {
      navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {}
  }

  return (
    <div className="md-code">
      <div className="md-code-h">
        <span>{lang || "code"}</span>
        <button type="button" onClick={copy}>{copied ? "복사됨" : "코드 복사"}</button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}

function renderInline(text) {
  const parts = [];
  const re = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let m;
  let k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (m[2] && m[3]) {
      parts.push(
        <a key={k++} className="md-link" href={m[3]} target="_blank" rel="noreferrer">
          {m[2]}
        </a>
      );
    } else if (tok.startsWith("`")) {
      parts.push(<code key={k++} className="md-ic">{tok.slice(1, -1)}</code>);
    } else if (tok.startsWith("**")) {
      parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
    } else {
      parts.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const isTableRow = (line) => /^\s*\|.+\|\s*$/.test(line);
const isTableSep = (line) => /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(line);
const splitRow = (line) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

function renderProse(block, baseKey) {
  const lines = block.split("\n");
  const out = [];
  let listBuf = [];
  let listType = null;
  let quoteBuf = [];

  const flushList = () => {
    if (!listBuf.length) return;
    const Tag = listType === "ol" ? "ol" : "ul";
    out.push(
      <Tag key={`${baseKey}-l-${out.length}`} className="md-list">
        {listBuf.map((item, idx) => (
          <li key={idx}>{renderInline(item)}</li>
        ))}
      </Tag>
    );
    listBuf = [];
    listType = null;
  };

  const flushQuote = () => {
    if (!quoteBuf.length) return;
    out.push(
      <blockquote key={`${baseKey}-q-${out.length}`} className="md-quote">
        {quoteBuf.map((qLine, idx) => (
          <p key={idx} className="md-p">{renderInline(qLine)}</p>
        ))}
      </blockquote>
    );
    quoteBuf = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();

    // Markdown table
    if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1].trimEnd())) {
      flushList();
      flushQuote();
      const headers = splitRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i].trimEnd())) {
        rows.push(splitRow(lines[i].trimEnd()));
        i++;
      }
      i--;
      out.push(
        <div key={`${baseKey}-tbl-${out.length}`} className="md-tbl-wrap">
          <table className="md-tbl">
            <thead>
              <tr>{headers.map((h, idx) => <th key={idx}>{renderInline(h)}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx}>{renderInline(r[cIdx] || "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    const qMatch = /^\s*>\s?(.*)/.exec(line);
    if (qMatch) {
      flushList();
      quoteBuf.push(qMatch[1]);
      continue;
    }
    flushQuote();

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      flushList();
      out.push(<hr key={`${baseKey}-hr-${i}`} className="md-hr" />);
      continue;
    }

    const ulMatch = /^\s*[-*•]\s+(.+)/.exec(line);
    const olMatch = /^\s*\d+\.\s+(.+)/.exec(line);
    const hMatch = /^(#{1,3})\s+(.+)/.exec(line);

    if (ulMatch) {
      if (listType && listType !== "ul") flushList();
      listType = "ul";
      listBuf.push(ulMatch[1]);
    } else if (olMatch) {
      if (listType && listType !== "ol") flushList();
      listType = "ol";
      listBuf.push(olMatch[1]);
    } else {
      flushList();
      if (!line.trim()) continue;
      if (hMatch) {
        const level = hMatch[1].length;
        out.push(
          <div key={`${baseKey}-h-${i}`} className={`md-h md-h${level}`}>
            {renderInline(hMatch[2])}
          </div>
        );
      } else {
        out.push(
          <p key={`${baseKey}-p-${i}`} className="md-p">
            {renderInline(line)}
          </p>
        );
      }
    }
  }
  flushList();
  flushQuote();
  return out;
}

export default function Markdown({ text }) {
  if (!text) return null;
  const segments = [];
  const fence = /```([\w+-]*)\n?([\s\S]*?)```/g;
  let last = 0;
  let m;
  let idx = 0;
  while ((m = fence.exec(text)) !== null) {
    if (m.index > last) {
      segments.push({ type: "prose", content: text.slice(last, m.index), key: `p-${idx++}` });
    }
    segments.push({ type: "code", lang: m[1], content: m[2].replace(/\n$/, ""), key: `c-${idx++}` });
    last = fence.lastIndex;
  }
  if (last < text.length) {
    segments.push({ type: "prose", content: text.slice(last), key: `p-${idx++}` });
  }

  return (
    <div className="md">
      {segments.map((seg) =>
        seg.type === "code" ? (
          <CodeBlock key={seg.key} lang={seg.lang} code={seg.content} />
        ) : (
          <div key={seg.key}>{renderProse(seg.content, seg.key)}</div>
        )
      )}
    </div>
  );
}
