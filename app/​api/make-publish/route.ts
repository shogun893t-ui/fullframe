import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

interface IncomingImage {
  dataUrl: string;
  width: number;
  height: number;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      webhookUrl,
      imgurClientId,
      postType = "post",
      format = "4:5",
      caption = "",
      images = [],
    } = body as {
      webhookUrl?: string;
      imgurClientId?: string;
      postType?: "post" | "carousel" | "story";
      format?: string;
      caption?: string;
      images?: IncomingImage[];
    };

    if (!webhookUrl || !webhookUrl.startsWith("http")) {
      return NextResponse.json(
        { error: "Липсва валиден Make.com Webhook URL." },
        { status: 400 }
      );
    }

    if (!images || images.length === 0) {
      return NextResponse.json(
        { error: "Няма избрани изображения за публикуване." },
        { status: 400 }
      );
    }

    const clientId = (imgurClientId && imgurClientId.trim()) || "546c25a59c58ad7";

    const uploadedImages: {
      index: number;
      url: string;
      width: number;
      height: number;
    }[] = [];

    for (let i = 0; i < images.length; i++) {
      const item = images[i];
      const base64Data = item.dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");

      const formData = new FormData();
      formData.append("image", base64Data);
      formData.append("type", "base64");

      const imgurRes = await fetch("https://api.imgur.com/3/image", {
        method: "POST",
        headers: {
          Authorization: `Client-ID ${clientId}`,
        },
        body: formData,
      });

      const imgurJson = await imgurRes.json();

      if (!imgurRes.ok || !imgurJson?.success || !imgurJson?.data?.link) {
        return NextResponse.json(
          {
            error: `Грешка при качване на кадър #${i + 1} в Imgur: ${
              imgurJson?.data?.error || imgurRes.statusText
            }`,
          },
          { status: 502 }
        );
      }

      uploadedImages.push({
        index: i + 1,
        url: imgurJson.data.link,
        width: item.width,
        height: item.height,
      });
    }

    const payload = {
      source: "FullFrame",
      post_type: postType,
      format,
      caption,
      media_count: uploadedImages.length,
      primary_image_url: uploadedImages[0].url,
      images: uploadedImages,
      image_urls: uploadedImages.map((img) => img.url),
    };

    const makeRes = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!makeRes.ok) {
      const errText = await makeRes.text();
      return NextResponse.json(
        { error: `Make.com върна грешка (${makeRes.status}): ${errText}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      uploadedCount: uploadedImages.length,
      primaryUrl: uploadedImages[0].url,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Неочаквана сървърна грешка.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
