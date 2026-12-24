// EcomPilot：「模型中心」里的会员套餐（1.0-F）。套餐 Key 只交给主对话或本机 Claude Code，不经过数字员工的设置。
import { useState } from "react";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { useServices } from "@/hooks/useServices.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { syncTemplateKey } from "./modelCenterChat.js";
import type { ChatPlanId, ModelCenterText } from "./modelCenterText.js";
import { getEcomShopsBridge } from "./shopsBridge.js";
import { MessageLine, type Message } from "./visualShared.js";

const GLM_PLAN = "glm-plan";

export function EcomPlanCard({ t }: { t: ModelCenterText }) {
  const { locale } = useZCodeIntl();
  const { providerSettingsService } = useServices();
  const bridge = getEcomShopsBridge()!;
  const [plan, setPlan] = useState<ChatPlanId | typeof GLM_PLAN>("volcengine-coding-plan");
  const [key, setKey] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const save = async () => {
    setPending(true);
    setMessage(null);
    try {
      if (plan === GLM_PLAN) {
        const chosen = await bridge.claudeApiSave("glm", {});
        const saved = chosen.ok ? await bridge.claudeApiSetKey("glm", key) : chosen;
        if (!saved.ok) throw new Error(saved.message);
        setMessage({ ok: true, text: t.glmPlanDone });
      } else {
        await syncTemplateKey(providerSettingsService, {
          templateId: plan,
          apiKey: key.trim(),
          linkedId: null,
          locale: locale.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US",
        });
        setMessage({ ok: true, text: t.planDone });
      }
      setKey("");
    } catch (error) {
      setMessage({
        ok: false,
        text: t.planFailed(error instanceof Error ? error.message : String(error)),
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4" data-testid="ecom-model-plans">
      <h3 className="text-ui-base font-semibold text-foreground">{t.planTitle}</h3>
      <p className="mt-1 text-ui-xs text-muted-foreground">{t.planHint}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Select value={plan} onValueChange={(value) => setPlan(value as typeof plan)}>
          <SelectTrigger
            className="w-64 rounded-lg"
            aria-label={t.planKind}
            data-testid="ecom-model-plan-kind"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(t.plans) as ChatPlanId[]).map((id) => (
              <SelectItem key={id} value={id}>
                {t.plans[id]}
              </SelectItem>
            ))}
            <SelectItem value={GLM_PLAN}>{t.glmPlanTitle}</SelectItem>
          </SelectContent>
        </Select>
        <Input
          type="password"
          autoComplete="off"
          className="min-w-60 flex-1"
          placeholder={t.keyPlaceholder(plan === GLM_PLAN ? t.glmPlanTitle : t.plans[plan])}
          value={key}
          onChange={(event) => setKey(event.target.value)}
          data-testid="ecom-model-plan-key"
        />
        <Button
          size="sm"
          className="rounded-lg"
          disabled={pending || key.trim().length < 8}
          onClick={() => void save()}
          data-testid="ecom-model-plan-save"
        >
          {t.planSave}
        </Button>
      </div>
      {plan === GLM_PLAN ? (
        <p className="mt-2 text-ui-xs text-muted-foreground">{t.glmPlanHint}</p>
      ) : null}
      <MessageLine message={message} />
    </section>
  );
}
