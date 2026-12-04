        import { NextRequest, NextResponse } from "next/server";

interface IncomingImage {
  dataUrl: string;
  width: number;
  height: number;
}

async function uploadImagePublicly(dataUrl: string, index: number, imgurClientId?: string): Promise<string> {
  const base64Data = dataUrl.replace(/^data:image\/\w+;base64,/, "");
  const buffer = Buffer.from(base64Data, "base64");

  // 1. Опит с Imgur (ако има подаден ключ или стандартен)
  const clientId = imgurClientId?.trim() || "546c25a59c58ad7";
  try {
    const imgurRes = await fetch("https://api.imgur.com/3/image", {
      method: "POST",
      headers: {
        Authorization: `Client-ID ${clientId}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        image: base64Data,
        type: "base64",
        title: `FullFrame_${Date.now()}_${index + 1}`,
      }),
    });

    const rawText = await imgurRes.text();
    if (imgurRes.ok && rawText.startsWith("{")) {
      const parsed = JSON.parse(rawText);
      if (parsed?.data?.link) {
        return parsed.data.link;
      }
    }
  } catch {
    // Преминаваме към резервния сървър
  }

  // 2. Резервен безплатен публичен хостинг (Catbox.moe - без нужда от API ключ)
  const formData = new FormData();
  formData.append("reqtype", "fileupload");
  const blob = new Blob([buffer], { type: "image/jpeg" });
  formData.append("fileToUpload", blob, `fullframe_${Date.now()}_${index + 1}.jpg`);

  const catboxRes = await fetch("https://catbox.moe/user/api.php", {
    method: "POST",
    body: formData,
  });

  const catboxUrl = (await catboxRes.text()).trim();
  if (catboxRes.ok && catboxUrl.startsWith("https://")) {
    return catboxUrl;
  }

  throw new Error(`Сървърът за снимки отказа качването (${catboxRes.status}).`);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { webhookUrl, imgurClientId, postType, format, caption, images } = body as {
      webhookUrl: string;
      imgurClientId?: string;
      postType: string;
      format: string;
      caption: string;
      images: IncomingImage[];
    };

    if (!webhookUrl || !webhookUrl.startsWith("http")) {
      return NextResponse.json({ error: "Невалиден Make.com Webhook URL." }, { status: 400 });
    }

    if (!images || images.length === 0) {
      return NextResponse.json({ error: "Няма избрани снимки." }, { status: 400 });
    }

    const uploadedUrls: string[] = [];
    for (let i = 0; i < images.length; i++) {
      const url = await uploadImagePublicly(images[i].dataUrl, i, imgurClientId);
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
        width: images[idx].width,
        height: images[idx].height,
      })),
      created_at: new Date().toISOString(),
    };

    const makeRes = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!makeRes.ok) {
      const errText = await makeRes.text();
      return NextResponse.json(
        { error: `Make.com върна грешка (${makeRes.status}): ${errText.slice(0, 120)}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      uploadedCount: uploadedUrls.length,
      urls: uploadedUrls,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Неочаквана грешка на сървъра.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
