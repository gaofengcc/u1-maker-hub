import { Suspense } from "react";
import { connection } from "next/server";
import { CadView } from "@/components/CadView";
import { publicSettings } from "@/lib/store";

export const metadata = { title: "零件 · U1 模型工坊" };

export default function CadPage() {
  return (
    <Suspense fallback={<main className="container muted">加载零件页面…</main>}>
      <CadContent />
    </Suspense>
  );
}

async function CadContent() {
  await connection();
  const settings = publicSettings();
  return <CadView settings={{ printerConfigured: Boolean(settings.printerHost), tools: settings.tools }} />;
}
