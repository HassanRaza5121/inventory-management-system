"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  buttonClass,
  inputClass,
  panelClass,
  post,
  secondaryClass,
  statusLabel,
  value,
  type Status,
} from "../assets/asset-client";

interface LookupResult {
  kind: "asset" | "item" | "bin";
  code: string;
  barcode: string;
  name: string;
  status?: Status;
  location?: string;
  baseUnit?: string;
}

interface CodeReader {
  detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

interface CodeReaderConstructor {
  new (options: { formats: string[] }): CodeReader;
  getSupportedFormats(): Promise<string[]>;
}

export function LabelWorkspace({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const [result, setResult] = useState<LookupResult>();
  const [message, setMessage] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [operator, setOperator] = useState(false);
  const [camera, setCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const generation = useRef(0);
  const feed = useRef<MediaStream | null>(null);
  const frame = useRef<number | null>(null);
  const lookupRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const request = new AbortController();
    void fetch("/api/auth/session", {
      signal: request.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) return;
        const actor = (await response.json()) as { roles: string[] };
        if (!request.signal.aborted)
          setOperator(actor.roles.includes("STORE_ADMIN"));
      })
      .catch(() => {});
    return () => request.abort();
  }, []);

  useEffect(
    () => () => {
      generation.current++;
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      feed.current?.getTracks().forEach((track) => track.stop());
      lookupRequest.current?.abort();
    },
    [],
  );

  async function lookup(raw: string) {
    const next = raw.trim().toUpperCase();
    if (!next) return;
    lookupRequest.current?.abort();
    const controller = new AbortController();
    lookupRequest.current = controller;
    setCode(next);
    setResult(undefined);
    setMessage("");
    setLookupBusy(true);
    try {
      const response = await fetch(
        `/api/labels/lookup?${new URLSearchParams({ code: next })}`,
        { signal: controller.signal, cache: "no-store" },
      );
      if (!response.ok) throw new Error("Lookup unavailable");
      const data = (await response.json()) as LookupResult;
      if (!controller.signal.aborted) setResult(data);
    } catch {
      if (!controller.signal.aborted)
        setMessage(
          "No accessible inventory record matches that label. Check your sign-in and the code.",
        );
    } finally {
      if (!controller.signal.aborted) setLookupBusy(false);
    }
  }

  function stop() {
    generation.current++;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    feed.current?.getTracks().forEach((track) => track.stop());
    feed.current = null;
    const video = videoRef.current;
    if (video) video.srcObject = null;
    setCamera(false);
  }

  async function start() {
    const Detector = (
      window as Window & { BarcodeDetector?: CodeReaderConstructor }
    ).BarcodeDetector;
    if (
      !window.isSecureContext ||
      !Detector ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setMessage(
        "Camera scanning requires a supported browser on HTTPS. Enter the code or use a USB scanner.",
      );
      return;
    }
    const active = ++generation.current;
    setMessage("");
    setCamera(true);
    try {
      const supported = await Detector.getSupportedFormats();
      const formats = ["code_128", "qr_code"].filter((format) =>
        supported.includes(format),
      );
      if (!formats.length)
        throw new Error("Barcode and QR scanning unavailable");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (active !== generation.current || !videoRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const video = videoRef.current;
      feed.current = stream;
      video.srcObject = stream;
      await video.play();
      if (active !== generation.current) return;
      const detector = new Detector({ formats });
      let previous = 0;
      async function scan(now: number) {
        if (active !== generation.current) return;
        try {
          if (video.readyState >= 2 && now - previous >= 180) {
            previous = now;
            const [detected] = await detector.detect(video);
            if (active !== generation.current) return;
            if (detected?.rawValue) {
              stop();
              void lookup(detected.rawValue);
              return;
            }
          }
          frame.current = requestAnimationFrame((time) => void scan(time));
        } catch {
          if (active !== generation.current) return;
          stop();
          setMessage(
            "Camera scanning stopped. Enter the code or use a USB scanner.",
          );
        }
      }
      frame.current = requestAnimationFrame((time) => void scan(time));
    } catch {
      if (active !== generation.current) return;
      stop();
      setMessage(
        "Camera access or Code 128 scanning is unavailable. Enter the code or use a USB scanner.",
      );
    }
  }

  return (
    <>
      <section className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Scan or look up a label</h2>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void lookup(code);
          }}
        >
          <label className="min-w-48 flex-1 text-sm">
            Barcode or asset tag
            <input
              className={inputClass}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
              maxLength={96}
              required
            />
          </label>
          <button className={buttonClass} disabled={lookupBusy}>
            Look up
          </button>
          <button
            type="button"
            className={secondaryClass}
            onClick={() => (camera ? stop() : void start())}
          >
            {camera ? "Stop camera" : "Scan with camera"}
          </button>
        </form>
        <video
          className="max-h-60 w-full max-w-lg rounded-md bg-black"
          ref={videoRef}
          hidden={!camera}
          muted
          playsInline
          aria-label="Barcode and QR camera"
        />
        <p className="text-sm text-stone-700">
          Use I: followed by an item code, or L: followed by a bin code, to look
          up those labels manually.
        </p>
        {message && (
          <p role="alert" className="text-sm text-red-900">
            {message}
          </p>
        )}
        {result && (
          <div
            className="space-y-1 rounded-md border border-stone-200 p-3"
            role="status"
          >
            <h3 className="font-semibold">{result.name}</h3>
            <p className="text-sm">
              {result.code}
              {result.status && ` · ${statusLabel(result.status)}`}
              {result.location && ` · ${result.location}`}
              {result.baseUnit && ` · Unit ${result.baseUnit}`}
            </p>
            <Link
              href={result.kind === "asset" ? "/assets" : "/stock"}
              className="text-sm font-semibold underline"
            >
              Open{" "}
              {result.kind === "asset"
                ? "assets and handovers"
                : "stock ledger"}
            </Link>
          </div>
        )}
      </section>
      {operator && <PrintLabels initialCode={initialCode} />}
    </>
  );
}

function PrintLabels({ initialCode }: { initialCode: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function print(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const codes = value(data, "codes")
      .split(/\r?\n/)
      .map((code) => code.trim())
      .filter(Boolean);
    setMessage("");
    setBusy(true);
    try {
      const response = await post("/api/labels/pdf", {
        companyName: value(data, "companyName"),
        layout: value(data, "layout"),
        format: value(data, "format"),
        codes,
      });
      if (!response.ok) throw new Error("PDF unavailable");
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "inventory-labels.pdf";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setMessage(
        "The PDF could not be generated. Check each code, your access, and the selected layout.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={`${panelClass} space-y-3`}
      onSubmit={(event) => void print(event)}
    >
      <h2 className="text-lg font-semibold">Print labels</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Company name
          <input
            className={inputClass}
            name="companyName"
            defaultValue="Office Inventory"
            maxLength={70}
            required
          />
        </label>
        <label className="text-sm">
          Print layout
          <select className={inputClass} name="layout">
            <option value="a4">A4 sheets · 14 labels per sheet</option>
            <option value="single">Individual label · 88 × 42 mm</option>
          </select>
        </label>
        <label className="text-sm">
          Label format
          <select className={inputClass} name="format">
            <option value="code128">Code 128 barcode</option>
            <option value="qr">QR code</option>
          </select>
        </label>
      </div>
      <label className="block text-sm">
        Tags or label codes, one per line
        <textarea
          className={inputClass}
          name="codes"
          rows={4}
          defaultValue={initialCode}
          maxLength={10000}
          required
        />
      </label>
      <button className={buttonClass} disabled={busy}>
        Download label PDF
      </button>
      {message && (
        <p role="alert" className="text-sm text-red-900">
          {message}
        </p>
      )}
    </form>
  );
}
