// src/utils/groupContext.ts
//
// B 组（缩减上下文）辅助函数：
// 只把变异所在的函数（或函数外变异时最小的顶层代码单元）交给模型，
// 并用 <PLACEHOLDER> 遮住原始变异片段，避免直接泄露答案。

import fs from "fs/promises";
import path from "path";
import type { MutationObj } from "../types";
import { buildOrigFileWithPlaceholder } from "./prompt";

type Brace = { open: number; close: number | null; line: number };

function normalizeNewlines(s: string): string {
  return s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function looksLikeFunctionHeader(lines: string[], braceLine: number): boolean {
  const from = Math.max(0, braceLine - 7);
  const window = lines.slice(from, braceLine);
  return window.some((line) => {
    const t = line.trim();
    if (!t) return false;
    if (/\bfunction\b/.test(t)) return true;
    if (/=>/.test(t)) return true;
    // method / constructor / getter / setter declarations
    if (/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:static\s+)?(?:get\s+|set\s+)?[A-Za-z_$][\w$]*\s*\([^)]*\)\s*(?::[^,{]+)?\s*\{?$/.test(t)) {
      return true;
    }
    return false;
  });
}

function scanBraces(src: string): {
  stackAtLineStart: Brace[][];
  pairs: Map<number, number>;
} {
  let mode: "normal" | "sq" | "dq" | "tpl" | "line" | "block" = "normal";
  const stack: Brace[] = [];
  const stackAtLineStart: Brace[][] = [[]];
  const pairs = new Map<number, number>();
  let line = 1;

  for (let i = 0; i < src.length; i++) {
    if (src[i] === "\n") {
      stackAtLineStart[line + 1] = stack.map((b) => ({ ...b }));
      line += 1;
      if (mode === "line") mode = "normal";
      continue;
    }

    const c = src[i];
    const n = src[i + 1];

    if (mode === "line") continue;
    if (mode === "block") {
      if (c === "*" && n === "/") {
        mode = "normal";
        i += 1;
      }
      continue;
    }
    if (mode === "sq" || mode === "dq" || mode === "tpl") {
      if (c === "\\") {
        i += 1;
        continue;
      }
      const quote = mode === "sq" ? "'" : mode === "dq" ? '"' : "`";
      if (c === quote) mode = "normal";
      continue;
    }

    if (c === "/" && n === "/") {
      mode = "line";
      i += 1;
      continue;
    }
    if (c === "/" && n === "*") {
      mode = "block";
      i += 1;
      continue;
    }
    if (c === "'") {
      mode = "sq";
      continue;
    }
    if (c === '"') {
      mode = "dq";
      continue;
    }
    if (c === "`") {
      mode = "tpl";
      continue;
    }
    if (c === "{") {
      stack.push({ open: i, close: null, line });
      continue;
    }
    if (c === "}") {
      const top = stack.pop();
      if (top) {
        top.close = i;
        pairs.set(top.open, i);
      }
    }
  }

  return { stackAtLineStart, pairs };
}

function replaceRegionWithPlaceholder(
  lines: string[],
  startLine: number,
  endLine: number
): string[] {
  const startIdx = Math.max(0, startLine - 1);
  const endIdx = Math.min(lines.length - 1, endLine - 1);
  if (startIdx > endIdx) return lines;
  const indent = (lines[startIdx].match(/^\s*/) || [""])[0];
  return [
    ...lines.slice(0, startIdx),
    `${indent}<PLACEHOLDER>`,
    ...lines.slice(endIdx + 1),
  ];
}

/**
 * Build B-group context: the innermost function containing the mutation,
 * or the smallest enclosing top-level block when the mutation is outside a function.
 * Falls back to the official full-file prompt when no reliable block is found.
 */
export async function buildReducedContextWithPlaceholder(
  repoPath: string,
  mutationObj: MutationObj
): Promise<string> {
  const absPath = path.join(repoPath, mutationObj.file);
  let raw: string;
  try {
    const value = await fs.readFile(absPath, "utf8");
    raw = typeof value === "string" ? value : String(value);
  } catch {
    return buildOrigFileWithPlaceholder(repoPath, mutationObj);
  }

  const src = normalizeNewlines(raw);
  const lines = src.split("\n");
  const startLine = Number((mutationObj as any).startLine ?? 0);
  if (!Number.isInteger(startLine) || startLine < 1 || startLine > lines.length) {
    return buildOrigFileWithPlaceholder(repoPath, mutationObj);
  }

  const { stackAtLineStart, pairs } = scanBraces(src);
  const snapshot = stackAtLineStart[startLine] || [];
  if (!snapshot.length) {
    // Mutation at top level: the whole file is already the smallest unit.
    const endLine = Number((mutationObj as any).endLine ?? startLine);
    return [
      "// B-group reduced context: top-level unit (whole file)",
      ...replaceRegionWithPlaceholder(lines, startLine, endLine),
    ].join("\n");
  }

  const functionCandidates = snapshot.filter((b) =>
    looksLikeFunctionHeader(lines, b.line)
  );
  const chosen = functionCandidates[functionCandidates.length - 1] || snapshot[snapshot.length - 1];
  const closeOffset = chosen.close === null ? pairs.get(chosen.open) : chosen.close;
  if (closeOffset === undefined) {
    return buildOrigFileWithPlaceholder(repoPath, mutationObj);
  }

  const prefix = lines.slice(0, chosen.line);
  let headerLine = chosen.line;
  for (let i = prefix.length - 1; i >= Math.max(0, prefix.length - 7); i--) {
    if (looksLikeFunctionHeader(lines, i + 1)) {
      headerLine = i + 1;
      break;
    }
  }

  const closeLine = src.slice(0, closeOffset).split("\n").length;
  const snippet = lines.slice(headerLine - 1, closeLine);
  const endLine = Number((mutationObj as any).endLine ?? startLine);
  const localStart = startLine - headerLine + 1;
  const localEnd = endLine - headerLine + 1;

  return [
    "// B-group reduced context: mutated function / smallest top-level unit",
    ...replaceRegionWithPlaceholder(snippet, localStart, localEnd),
  ].join("\n");
}
