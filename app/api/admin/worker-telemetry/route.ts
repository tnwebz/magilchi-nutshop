import { NextResponse } from "next/server";

const ACCOUNT_ID =
  process.env.CLOUDFLARE_ACCOUNT_ID || "490f0cc59c5f78a44dbde088878e20c2";

export async function GET() {
  const token = process.env.CLOUDFLARE_API_TOKEN;

  if (!token) {
    return NextResponse.json({
      configured: false,
      accountId: ACCOUNT_ID,
      status: "SETUP_REQUIRED",
    });
  }

  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/workers/scripts`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json({
        configured: true,
        connected: false,
        accountId: ACCOUNT_ID,
        error: `Cloudflare API HTTP ${res.status}: ${errText.slice(0, 120)}`,
      });
    }

    const json = (await res.json()) as { result?: Array<{ id: string; modified_on?: string }> };
    const scripts = json.result ?? [];
    const activeWorker = scripts.find((s) => s.id === "magilchi-nutshop") ?? scripts[0] ?? null;

    return NextResponse.json({
      configured: true,
      connected: true,
      accountId: ACCOUNT_ID,
      workerCount: scripts.length,
      activeWorker: activeWorker
        ? { id: activeWorker.id, modifiedOn: activeWorker.modified_on ?? null }
        : null,
    });
  } catch (err: any) {
    return NextResponse.json({
      configured: true,
      connected: false,
      accountId: ACCOUNT_ID,
      error: err?.message ?? "Failed to reach Cloudflare API",
    });
  }
}
