// EcomPilot：「遇到问题」卡片（1.0 试用）。导出问题报告到「下载」文件夹，由用户自己发给我们，软件不上传。
import { useState } from "react";
import { Button } from "@/components/ui/button.js";
import { Switch } from "@/components/ui/switch.js";
import { Textarea } from "@/components/ui/textarea.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { MessageLine, type Message } from "./visualShared.js";

const ZH = {
  title: "遇到问题？",
  hint: "写一句发生了什么，导出问题报告，再把文件发给给你软件的人。报告里有版本、执行结果和日志，不含 API Key、店铺名、订单和评价。软件不会自动上传。",
  placeholder: "例如：点了「立即执行」，日报没有出来",
  samples: "附上最近 7 天我保存的页面样本（里面有店铺后台页面上的内容，发出前请自己看一遍）",
  export: "导出问题报告",
  done: (path: string) => `已保存：${path}`,
};
const EN: typeof ZH = {
  title: "Something wrong?",
  hint: "Describe what happened, export a report and send the file to whoever gave you this app. It contains the version, task results and logs, never API keys, shop names, orders or reviews. Nothing is uploaded.",
  placeholder: "e.g. I clicked “Run now” but no report appeared",
  samples:
    "Include page samples I saved in the last 7 days (they contain content from shop pages; check them before sending)",
  export: "Export problem report",
  done: (path: string) => `Saved: ${path}`,
};

export function EcomProblemReport() {
  const { locale } = useZCodeIntl();
  const t = locale.toLowerCase().startsWith("zh") ? ZH : EN;
  const bridge = getEcomShopsBridge();
  const [note, setNote] = useState("");
  const [samples, setSamples] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  if (!bridge) return null;
  const save = async () => {
    setPending(true);
    setMessage(null);
    try {
      const result = await bridge.problemReport(note, samples);
      setMessage(
        result.ok ? { ok: true, text: t.done(result.value) } : { ok: false, text: result.message },
      );
    } finally {
      setPending(false);
    }
  };
  return (
    <section
      className="rounded-xl border border-border bg-card p-4"
      data-testid="ecom-problem-report"
    >
      <h3 className="text-ui-base font-semibold text-foreground">{t.title}</h3>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.hint}</p>
      <Textarea
        className="mt-3"
        rows={2}
        maxLength={2000}
        value={note}
        placeholder={t.placeholder}
        onChange={(event) => setNote(event.target.value)}
        data-testid="ecom-problem-note"
      />
      <label className="mt-2 flex items-center gap-2 text-ui-xs text-muted-foreground">
        <Switch checked={samples} onCheckedChange={setSamples} data-testid="ecom-problem-samples" />
        {t.samples}
      </label>
      <Button
        size="sm"
        variant="outline"
        className="mt-3 rounded-lg"
        disabled={pending}
        onClick={() => void save()}
        data-testid="ecom-problem-export"
      >
        {t.export}
      </Button>
      <MessageLine message={message} />
    </section>
  );
}
