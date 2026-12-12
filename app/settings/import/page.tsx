"use client";

import { useState } from "react";
import Link from "next/link";
import type { ParsedProgram } from "@/lib/import/minmax";

interface PreviewSummary {
  weeksFound: number;
  daysFound: number;
  exercisesFound: number;
  uniqueExerciseCount: number;
  notesPreview: string;
}

interface ImportReport {
  weeksFound: number;
  daysFound: number;
  exercisesFound: number;
  uniqueExerciseNames: string[];
  unmatchedForImageMapper: string[];
  skippedRows: { row: number; reason: string }[];
}

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [startDate, setStartDate] = useState("2026-09-07");
  const [parsed, setParsed] = useState<ParsedProgram | null>(null);
  const [summary, setSummary] = useState<PreviewSummary | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handlePreview() {
    if (!file) return;
    setBusy(true);
    setError(null);
    setReport(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/import/preview", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Preview failed.");
      setParsed(data.parsed);
      setSummary(data.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setParsed(null);
      setSummary(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleCommit() {
    if (!parsed || !file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parsed, source: file.name, startDate }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Import failed.");
      setReport(data.report);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 p-4 pb-24">
      <div>
        <h1 className="text-xl font-semibold">Import program</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload your own purchased Min-Max spreadsheet. Nothing about the program is stored in this codebase —
          it lives only in your local database, parsed straight from your file.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">Spreadsheet (.xlsx)</span>
          <input
            type="file"
            accept=".xlsx"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setParsed(null);
              setSummary(null);
              setReport(null);
              setError(null);
            }}
            className="min-h-12 rounded-md border border-input bg-transparent p-2 text-base"
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">Program start date (Monday)</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="min-h-12 rounded-md border border-input bg-transparent p-2 text-base"
            style={{ fontSize: 16 }}
          />
        </label>

        <button
          type="button"
          disabled={!file || busy}
          onClick={handlePreview}
          className="min-h-12 rounded-md bg-primary px-4 text-base font-medium text-primary-foreground disabled:opacity-50"
          style={{ touchAction: "manipulation" }}
        >
          {busy && !summary ? "Parsing…" : "Preview parse"}
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {summary && (
        <div className="flex flex-col gap-3 rounded-md border border-border p-4">
          <h2 className="font-medium">Preview</h2>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Weeks found</dt>
            <dd className="text-right font-mono tabular-nums">{summary.weeksFound}</dd>
            <dt className="text-muted-foreground">Days found</dt>
            <dd className="text-right font-mono tabular-nums">{summary.daysFound}</dd>
            <dt className="text-muted-foreground">Exercise rows found</dt>
            <dd className="text-right font-mono tabular-nums">{summary.exercisesFound}</dd>
            <dt className="text-muted-foreground">Unique exercises</dt>
            <dd className="text-right font-mono tabular-nums">{summary.uniqueExerciseCount}</dd>
          </dl>
          <p className="whitespace-pre-line text-xs text-muted-foreground">{summary.notesPreview}…</p>
          <button
            type="button"
            disabled={busy}
            onClick={handleCommit}
            className="min-h-12 rounded-md bg-primary px-4 text-base font-medium text-primary-foreground disabled:opacity-50"
            style={{ touchAction: "manipulation" }}
          >
            {busy ? "Importing…" : "Commit import"}
          </button>
        </div>
      )}

      {report && (
        <div className="flex flex-col gap-3 rounded-md border border-border p-4">
          <h2 className="font-medium">Import complete</h2>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Weeks</dt>
            <dd className="text-right font-mono tabular-nums">{report.weeksFound}</dd>
            <dt className="text-muted-foreground">Days</dt>
            <dd className="text-right font-mono tabular-nums">{report.daysFound}</dd>
            <dt className="text-muted-foreground">Exercises logged</dt>
            <dd className="text-right font-mono tabular-nums">{report.exercisesFound}</dd>
            <dt className="text-muted-foreground">Unique exercises</dt>
            <dd className="text-right font-mono tabular-nums">{report.uniqueExerciseNames.length}</dd>
            <dt className="text-muted-foreground">Rows skipped</dt>
            <dd className="text-right font-mono tabular-nums">{report.skippedRows.length}</dd>
          </dl>
          {report.skippedRows.length > 0 && (
            <ul className="text-xs text-destructive">
              {report.skippedRows.map((s) => (
                <li key={s.row}>
                  Row {s.row}: {s.reason}
                </li>
              ))}
            </ul>
          )}
          <Link href="/" className="text-sm underline underline-offset-2">
            Go to Today →
          </Link>
        </div>
      )}
    </div>
  );
}
