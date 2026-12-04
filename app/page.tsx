"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Upload,
  Settings,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Image as ImageIcon,
  Layers,
  Smartphone,
  Trash2,
  Sliders,
} from "lucide-react";

type AspectFormat = "4:5" | "3:4" | "9:16" | "1:1";
type PostType = "post" | "carousel" | "story";
type FitMode = "blur" | "white" | "black" | "cover";

interface ProcessedSlide {
  id: string;
  name: string;
  originalUrl: string;
  dataUrl: string;
  width: number;
  height: number;
}

const FORMAT_DIMENSIONS: Record<AspectFormat, { width: number; height: number; label: string }> = {
  "4:5": { width: 1080, height: 1350, label: "4:5 (Пост портрет)" },
  "3:4": { width: 1080, height: 1440, label: "3:4 (Висок пост)" },
  "9:16": { width: 1080, height: 1920, label: "9:16 (Story / Reel)" },
  "1:1": { width: 1080, height: 1080, label: "1:1 (Квадрат)" },
};

const DEFAULT_WEBHOOK = "https://hook.eu2.make.com/36p6cc65t5g3lkxncc88ub9g9gxyuov7";

async function uploadBlobDirect(dataUrl: string, index: number, imgurClientId?: string): Promise<string> {
  const resBlob = await fetch(dataUrl);
  const blob = await resBlob.blob();

  // 1. Опит с Imgur директно от телефона
  const clientId = imgurClientId?.trim() || "546c25a59c58ad7";
  try {
    const imgurForm = new FormData();
    imgurForm.append("image", blob, `fullframe_${index + 1}.jpg`);
    const imgurRes = await fetch("https://api.imgur.com/3/image", {
      method: "POST",
      headers: { Authorization: `Client-ID ${clientId}` },
      body: imgurForm,
    });
    const text = await imgurRes.text();
    if (imgurRes.ok && text.trim().startsWith("{")) {
      const json = JSON.parse(text);
      if (json?.data?.link) return json.data.link;
    }
  } catch {
    // Продължаваме към резервния сървър
  }

  // 2. Резервен директен хостинг (tmpfiles.org)
  const tmpForm = new FormData();
  tmpForm.append("file", blob, `fullframe_${Date.now()}_${index + 1}.jpg`);
  const tmpRes = await fetch("https://tmpfiles.org/api/v1/upload", {
    method: "POST",
    body: tmpForm,
  });
  const tmpText = await tmpRes.text();
  if (tmpRes.ok && tmpText.trim().startsWith("{")) {
    const tmpJson = JSON.parse(tmpText);
    const rawUrl: string | undefined = tmpJson?.data?.url;
    if (rawUrl) {
      return rawUrl.replace("tmpfiles.org/", "tmpfiles.org/dl/");
    }
  }

  throw new Error("Неуспешно качване на снимката. Провери интернет връзката.");
}

export default function FullFrameApp() {
  const [webhookUrl, setWebhookUrl] = useState<string>(DEFAULT_WEBHOOK);
  const [imgurClientId, setImgurClientId] = useState<string>("");
  const [showSettings, setShowSettings] = useState<boolean>(false);

  const [format, setFormat] = useState<AspectFormat>("4:5");
  const [fitMode, setFitMode] = useState<FitMode>("blur");
  const [postType, setPostType] = useState<PostType>("post");
  const [caption, setCaption] = useState<string>("");

  const [slides, setSlides] = useState<ProcessedSlide[]>([]);
  const [rawFiles, setRawFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const savedWebhook = localStorage.getItem("fullframe_make_webhook");
    const savedImgur = localStorage.getItem("fullframe_imgur_client_id");
    if (savedWebhook) setWebhookUrl(savedWebhook);
    if (savedImgur) setImgurClientId(savedImgur);
  }, []);

  const saveSettings = () => {
    localStorage.setItem("fullframe_make_webhook", webhookUrl.trim());
    localStorage.setItem("fullframe_imgur_client_id", imgurClientId.trim());
    setShowSettings(false);
    setStatusMsg({ type: "success", text: "Настройките за Make.com са запазени." });
  };

  const renderResizedImage = (
    file: File,
    targetFormat: AspectFormat,
    mode: FitMode
  ): Promise<ProcessedSlide> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new window.Image();
        img.onload = () => {
          const { width: targetW, height: targetH } = FORMAT_DIMENSIONS[targetFormat];
          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          if (!ctx) return reject(new Error("Canvas грешка"));

          if (mode === "blur") {
            ctx.save();
            ctx.filter = "blur(36px) brightness(0.75)";
            const bgScale = Math.max(targetW / img.width, targetH / img.height) * 1.1;
            const bgW = img.width * bgScale;
            const bgH = img.height * bgScale;
            ctx.drawImage(img, (targetW - bgW) / 2, (targetH - bgH) / 2, bgW, bgH);
            ctx.restore();
          } else if (mode === "white") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, targetW, targetH);
          } else {
            ctx.fillStyle = "#09090b";
            ctx.fillRect(0, 0, targetW, targetH);
          }

          const scale =
            mode === "cover"
              ? Math.max(targetW / img.width, targetH / img.height)
              : Math.min(targetW / img.width, targetH / img.height);

          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const drawX = (targetW - drawW) / 2;
          const drawY = (targetH - drawH) / 2;

          ctx.drawImage(img, drawX, drawY, drawW, drawH);

          const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
          resolve({
            id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            originalUrl: reader.result as string,
            dataUrl,
            width: targetW,
            height: targetH,
          });
        };
        img.onerror = () => reject(new Error("Неуспешно зареждане на снимката"));
        img.src = reader.result as string;
      };
      reader.onerror = () => reject(new Error("Грешка при четене на файла"));
      reader.readAsDataURL(file);
    });
  };

  useEffect(() => {
    if (rawFiles.length === 0) {
      setSlides([]);
      return;
    }
    let cancelled = false;
    setIsProcessing(true);
    Promise.all(rawFiles.map((f) => renderResizedImage(f, format, fitMode)))
      .then((results) => {
        if (!cancelled) {
          setSlides(results);
          if (results.length > 1 && postType === "post") {
            setPostType("carousel");
          } else if (results.length === 1 && postType === "carousel") {
            setPostType("post");
          }
        }
      })
      .finally(() => {
        if (!cancelled) setIsProcessing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rawFiles, format, fitMode]);

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []).slice(0, 10);
    if (selected.length === 0) return;
    setStatusMsg(null);
    setRawFiles((prev) => [...prev, ...selected].slice(0, 10));
    e.target.value = "";
  };

  const removeSlide = (index: number) => {
    setRawFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handlePublish = async () => {
    if (slides.length === 0) {
      setStatusMsg({ type: "error", text: "Първо избери поне една снимка." });
      return;
    }
    if (!webhookUrl.trim()) {
      setShowSettings(true);
      setStatusMsg({ type: "error", text: "Въведи своя Make.com Webhook URL." });
      return;
    }

    setIsPublishing(true);
    setStatusMsg(null);

    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < slides.length; i++) {
        const url = await uploadBlobDirect(slides[i].dataUrl, i, imgurClientId);
        uploadedUrls.push(url);
      }

      const payload = {
        source: "FullFrame",
        post_type: postType,
        format,
        caption: caption || "",
        image_count: uploadedUrls.length,
        primary_image_url: uploadedUrls[0],
        images: uploadedUrls.map((url, idx) => ({
          index: idx + 1,
          url,
          width: slides[idx].width,
          height: slides[idx].height,
        })),
        created_at: new Date().toISOString(),
      };

      const makeRes = await fetch(webhookUrl.trim(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!makeRes.ok) {
        throw new Error(`Make.com върна код ${makeRes.status}`);
      }

      setStatusMsg({
        type: "success",
        text: `Готово! Качени ${uploadedUrls.length} кадър(а) и изпратени успешно към Make.com.`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Грешка при публикуване.";
      setStatusMsg({ type: "error", text: message });
    } finally {
      setIsPublishing(false);
    }
  };

  const isConnected = Boolean(webhookUrl && webhookUrl.startsWith("http"));

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 sm:py-10">
      <header className="flex items-center justify-between gap-3 pb-6 border-b border-zinc-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">FullFrame</h1>
          <p className="text-xs sm:text-sm text-zinc-400">
            Автоматично рамкиране и изпращане към Instagram
          </p>
        </div>

        <button
          onClick={() => setShowSettings(true)}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition ${
            isConnected
              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
              : "bg-violet-600 text-white hover:bg-violet-500"
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>{isConnected ? "Make свързан" : "Настрой Make"}</span>
        </button>
      </header>

      <main className="mt-6 space-y-6">
        <div
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-2xl border-2 border-dashed border-zinc-700 hover:border-violet-500 bg-zinc-900/60 p-6 text-center transition"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFilesSelected}
            className="hidden"
          />
          <Upload className="w-8 h-8 mx-auto text-violet-400 mb-2" />
          <p className="text-sm font-medium text-zinc-200">
            Натисни тук, за да избереш снимки от галерията
          </p>
          <p className="text-xs text-zinc-500 mt-1">До 10 снимки за Карусел или 1 за Пост / Story</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-900/70 p-4 rounded-2xl border border-zinc-800">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-2">
              Формат на кадъра
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(FORMAT_DIMENSIONS) as AspectFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => {
                    setFormat(fmt);
                    if (fmt === "9:16") setPostType("story");
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-medium border text-left transition ${
                    format === fmt
                      ? "bg-violet-600/20 border-violet-500 text-white"
                      : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  {FORMAT_DIMENSIONS[fmt].label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-2">
              Запълване на фона
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: "blur", label: "Blur (Размазан)" },
                { id: "black", label: "Черен фон" },
                { id: "white", label: "Бял фон" },
                { id: "cover", label: "Изрежи (Fill)" },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFitMode(item.id as FitMode)}
                  className={`px-3 py-2 rounded-xl text-xs font-medium border transition ${
                    fitMode === item.id
                      ? "bg-violet-600/20 border-violet-500 text-white"
                      : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {isProcessing && (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
            <span>Обработка на кадрите...</span>
          </div>
        )}

        {slides.length > 0 && !isProcessing && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">
                Преглед ({slides.length} {slides.length === 1 ? "кадър" : "кадъра"})
              </span>
              <button
                type="button"
                onClick={() => setRawFiles([])}
                className="text-xs text-rose-400 hover:underline"
              >
                Изчисти всички
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {slides.map((slide, idx) => (
                <div
                  key={slide.id}
                  className="relative group rounded-xl overflow-hidden border border-zinc-800 bg-zinc-900"
                >
                  <img
                    src={slide.dataUrl}
                    alt={slide.name}
                    className="w-full h-auto object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => removeSlide(idx)}
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-rose-400 hover:bg-black"
                    title="Премахни"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 text-[11px] text-zinc-300">
                    #{idx + 1}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-zinc-900/70 p-4 rounded-2xl border border-zinc-800 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-2">
              Тип публикация в Instagram
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPostType("post")}
                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-medium border transition ${
                  postType === "post"
                    ? "bg-violet-600/20 border-violet-500 text-white"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400"
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Пост</span>
              </button>
              <button
                type="button"
                onClick={() => setPostType("carousel")}
                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-medium border transition ${
                  postType === "carousel"
                    ? "bg-violet-600/20 border-violet-500 text-white"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Карусел</span>
              </button>
              <button
                type="button"
                onClick={() => setPostType("story")}
                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-medium border transition ${
                  postType === "story"
                    ? "bg-violet-600/20 border-violet-500 text-white"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400"
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Story</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-2">
              Описание (Caption) и хаштагове
            </label>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Напиши текст към публикацията..."
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {statusMsg && (
          <div
            className={`flex items-start gap-2.5 p-4 rounded-xl text-sm border ${
              statusMsg.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            {statusMsg.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <button
          type="button"
          disabled={isPublishing || slides.length === 0}
          onClick={handlePublish}
          className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-violet-950/50 transition"
        >
          {isPublishing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Качване и изпращане към Make...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>Качи и изпрати към Make</span>
            </>
          )}
        </button>
      </main>

      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center gap-2 text-white font-semibold">
              <Sliders className="w-4 h-4 text-violet-400" />
              <h2>Настройки на Make.com & Imgur</h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Make.com Webhook URL
              </label>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hook.eu2.make.com/..."
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-violet-500"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Твоят Webhook адрес от Make вече е попълнен по подразбиране.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Imgur Client ID (по избор)
              </label>
              <input
                type="text"
                value={imgurClientId}
                onChange={(e) => setImgurClientId(e.target.value)}
                placeholder="Остави празно за автоматичен хостинг"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:bg-zinc-800"
              >
                Отказ
              </button>
              <button
                type="button"
                onClick={saveSettings}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600 text-white hover:bg-violet-500"
              >
                Запази настройките
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
