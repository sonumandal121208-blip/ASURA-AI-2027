import { Image as ImageIcon, ShieldOff, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { TranslationDict } from "../lib/i18n";

interface OcrScreenProps {
  t: TranslationDict;
  onLog: (entry: string) => void;
}

interface ImageMeta {
  name: string;
  type: string;
  sizeKB: string;
  width: number;
  height: number;
}

export function OcrScreen({ t, onLog }: OcrScreenProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<ImageMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocrRan, setOcrRan] = useState(false);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select a valid PNG, JPG, or WebP image file.");
      return;
    }

    setError(null);
    setOcrRan(false);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = String(ev.target?.result || "");
      const img = new Image();
      img.onload = () => {
        const nextMeta: ImageMeta = {
          name: file.name,
          type: file.type,
          sizeKB: (file.size / 1024).toFixed(1),
          width: img.naturalWidth,
          height: img.naturalHeight,
        };
        setPreviewUrl(dataUrl);
        setMeta(nextMeta);
        onLog(`Image inspected locally (${nextMeta.width}x${nextMeta.height})`);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleClear = () => {
    setPreviewUrl(null);
    setMeta(null);
    setOcrRan(false);
    setError(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="animate-screen-enter rounded-2xl border border-white/10 bg-[#0b0c14]/90 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold text-white">{t.ocrTitle}</h2>
          <p className="text-sm text-slate-400 mt-0.5">{t.ocrSub}</p>
        </div>
        <span className="text-xs font-medium text-purple-300 whitespace-nowrap">
          Real Local Metadata · Demo OCR
        </span>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-100">
        <ShieldOff className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <p>
          <strong className="font-semibold text-emerald-200">{t.faceLockTitle}: </strong>
          {t.faceLockText}
        </p>
      </div>

      {error && (
        <p className="text-sm text-red-300 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        <div className="flex flex-col gap-3">
          <div className="flex-1 min-h-[240px] rounded-xl border-2 border-dashed border-[#a855f7]/30 bg-[#05060b]/80 p-5 flex flex-col items-center justify-center gap-3 text-center">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Selected image preview"
                className="max-h-[240px] max-w-full rounded-lg border border-[#00d4ff]/30 object-contain"
              />
            ) : (
              <>
                <ImageIcon className="w-10 h-10 text-slate-500" />
                <p className="text-sm text-slate-400 max-w-xs">{t.uploadHint}</p>
              </>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#a855f7] to-[#00d4ff] text-[#050509] font-semibold text-sm hover:brightness-110 transition cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              {t.chooseImgBtn}
            </button>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={!meta}
              onClick={() => {
                setOcrRan(true);
                onLog("Demo OCR preview executed");
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#00d4ff]/35 bg-[#00d4ff]/10 text-cyan-200 text-sm font-medium hover:bg-[#00d4ff]/20 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
            >
              {t.runOcrBtn}
            </button>
            <button
              type="button"
              disabled={!meta}
              onClick={handleClear}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-white/15 bg-white/[0.04] text-slate-200 text-sm font-medium hover:border-white/30 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              {t.clearBtn}
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-[#00d4ff]">{t.ocrOutputTitle}</h3>
          <div className="flex-1 min-h-[240px] rounded-xl border border-white/10 bg-[#05060b] p-4 font-mono text-xs sm:text-[13px] text-slate-300 leading-relaxed whitespace-pre-wrap tabular-nums overflow-x-auto">
            {!meta ? (
              t.ocrWaiting
            ) : (
              <>
                <span className="text-cyan-300">LOCAL METADATA (Real Browser Read)</span>
                {"\n"}File: {meta.name}
                {"\n"}Format: {meta.type}
                {"\n"}Size: {meta.sizeKB} KB
                {"\n"}Resolution: {meta.width} × {meta.height} px
                {"\n"}Face Identification: Permanently disabled
                {ocrRan && (
                  <>
                    {"\n\n"}
                    <span className="text-purple-300">DEMO MODE — SIMULATED OCR</span>
                    {"\n"}Not connected to a live OCR or vision server.
                    {"\n"}Sample placeholder text: "DOCUMENT / RECEIPT PREVIEW"
                    {"\n"}Privacy check: Image remained strictly in browser RAM.
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
