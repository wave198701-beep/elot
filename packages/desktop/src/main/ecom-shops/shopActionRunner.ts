// M5-3 在店铺窗口里执行一张已批准的审批单：
// 打开页面 → 看是不是登录页 → 填内容（fill）→ 读回核对 → 截图 →
//   试用期：到此为止，把窗口显示出来留给人看，自己点；
//   转正后：点最后那一下（submit，只认写明的按钮文字、必须正好 1 个）→ 读回确认（verify）→ 截图 → 关窗口。
// 任何一步对不上就停下，不重试。
// M5-4：传图（fill 标记空图片位 → 主进程把文件放进去 → check 确认多了 1 张）；改价时用页面上读到的改前价格再查一次护栏。
import {
  type ApprovalItem,
  type ApprovalStep,
  classifyLoginUrl,
  isAllowedReviewUrl,
  parseActionResult,
  parsePagePrice,
  readBackMatches,
  SHOP_ACTIONS,
  type Shop,
  UPLOAD_MARK_ATTR,
  type ShopActionMode,
  shopActionSource,
} from "@ecom/core";

export interface ActionWindows {
  openBackground(
    shop: Shop,
    url: string,
  ): Promise<{ ok: true; url: string } | { ok: false; reason: "busy" | "load_failed" }>;
  closeBackground(shopId: string): void;
  /** 把（后台打开的）店铺窗口显示出来给人看。 */
  show(shop: Shop): Promise<void>;
  runCollector(shopId: string, source: string): Promise<unknown>;
  screenshot(shopId: string): Promise<Buffer | null>;
  /** 把本机文件放进页面上 selector 找到的文件框；找不到返回 false。 */
  uploadFile(shopId: string, selector: string, file: string): Promise<boolean>;
}

/** 每种动作填完后要读回核对的内容。 */
export function expectedReadBack(item: ApprovalItem): Record<string, string> {
  switch (item.kind) {
    case "review_reply":
      return { reply: item.finalText ?? "" };
    case "listing_draft":
      return { title: item.finalText ?? "", price: item.params.price ?? "" };
    case "price_change":
      return { price: item.params.price ?? "" };
    case "image_upload":
      return { added: "1" };
  }
}

export interface ActionRunResult {
  status: "done" | "filled" | "failed" | "needs_human" | "busy";
  message: string;
  steps: ApprovalStep[];
  shots: string[];
  /** 点过最后那一下（记进每小时次数）。 */
  clicked: boolean;
  /** 改价：页面上读到的改前价格（填好给人看，或点过提交才有）。 */
  beforePrice?: string;
}

export function createShopActionRunner(deps: {
  windows: ActionWindows;
  /** 读动作脚本（相对 ecom-adapters/）。 */
  readScript(path: string): Promise<string>;
  saveShot(id: string, name: string, png: Buffer): Promise<string>;
  /** 填完后的额外检查（改价：用页面上的改前价格再查护栏）；返回问题说明或 null。 */
  precheck?(
    item: ApprovalItem,
    readBack: Record<string, string>,
  ): Promise<string | null> | string | null;
  sleep(ms: number): Promise<void>;
  logger: { warn(message: string, detail?: unknown): void };
}) {
  return {
    /** click = false 时只填不点（试用期）。 */
    async run(item: ApprovalItem, shop: Shop, click: boolean): Promise<ActionRunResult> {
      const def = SHOP_ACTIONS[item.kind];
      const steps: ApprovalStep[] = [];
      const shots: string[] = [];
      let beforePrice: string | undefined;
      const note = (label: string, ok: boolean, text?: string) =>
        steps.push({ label, ok, ...(text ? { note: text } : {}) });
      const end = (
        status: ActionRunResult["status"],
        message: string,
        clicked = false,
      ): ActionRunResult => ({
        status,
        message,
        steps,
        shots,
        clicked,
        ...(beforePrice && (clicked || status === "filled") ? { beforePrice } : {}),
      });

      const url = item.params.url;
      if (!url) return end("failed", "审批单里没有页面地址");
      if (!isAllowedReviewUrl(url)) return end("failed", "页面地址不是淘宝或天猫的 https 地址");
      const script = await deps.readScript(def.script);
      const expected = expectedReadBack(item);
      const params: Record<string, string> = { ...item.params };
      if (item.kind === "review_reply") params.reply = item.finalText ?? "";
      if (item.kind === "listing_draft") params.title = item.finalText ?? "";
      const runMode = async (mode: ShopActionMode) =>
        parseActionResult(
          await deps.windows
            .runCollector(item.shopId, shopActionSource(script, mode, params, def.finalButtons))
            .catch((error: unknown) => ({
              ok: false,
              message: error instanceof Error ? error.message : "动作脚本出错",
            })),
        );
      const shot = async (name: string) => {
        const png = await deps.windows.screenshot(item.shopId);
        if (png) shots.push(await deps.saveShot(item.id, name, png));
      };

      const opened = await deps.windows.openBackground(shop, url);
      if (!opened.ok) {
        if (opened.reason === "busy") return end("busy", "店铺窗口正开着（你在用），等你关了再做");
        note("打开页面", false, "页面打不开");
        return end("failed", "页面打不开（网络或地址问题）");
      }
      let keepOpen = false;
      try {
        if (classifyLoginUrl(shop.platform, opened.url) === "login_page") {
          note("打开页面", false, "跳到了登录页");
          return end("needs_human", "登录过期：请打开店铺窗口登录后重新批准");
        }
        note("打开页面", true);

        let filled = await runMode("fill");
        note(def.upload ? "找空图片位" : "填内容", filled.ok, filled.message);
        if (!filled.ok) {
          await shot("fill-failed");
          return end(filled.needsHuman ? "needs_human" : "failed", filled.message);
        }
        if (def.upload) {
          const file = item.params.file ?? "";
          const placed = file
            ? await deps.windows
                .uploadFile(item.shopId, `[${UPLOAD_MARK_ATTR}="1"]`, file)
                .catch(() => false)
            : false;
          note("放进图片", placed, placed ? undefined : "没能把图片放进文件框");
          if (!placed) {
            await shot("upload-failed");
            return end("failed", "没能把图片放进图片位");
          }
          filled = await runMode("check");
          if (!filled.ok) {
            note("读回核对", false, filled.message);
            await shot("upload-failed");
            return end("failed", filled.message);
          }
        }
        const problem = filled.readBack ? await deps.precheck?.(item, filled.readBack) : null;
        if (problem) {
          note("护栏", false, problem);
          await shot("guard");
          return end("failed", `${problem}，没有提交`);
        }
        if (!readBackMatches(expected, filled.readBack)) {
          note("读回核对", false, "填进去的和批准的不一样");
          await shot("fill-mismatch");
          return end("failed", "填进去的内容和批准的不一样，没有点提交");
        }
        note("读回核对", true, "和批准的一致");
        if (item.kind === "price_change")
          beforePrice = parsePagePrice(filled.readBack?.before)?.toFixed(2);
        await shot("filled");

        if (!click) {
          keepOpen = true;
          await deps.windows.show(shop);
          note(def.finalLabel, true, "试用期，没点；窗口已经打开，你看一眼可以自己点");
          return end("filled", `试用期：已填好，没点「${def.finalLabel}」，店铺窗口开着等你看`);
        }

        const submitted = await runMode("submit");
        note(def.finalLabel, submitted.ok, submitted.message);
        if (!submitted.ok) {
          await shot("submit-failed");
          return end(submitted.needsHuman ? "needs_human" : "failed", submitted.message);
        }
        await deps.sleep(2500);
        const verified = await runMode("verify");
        note("读回确认", verified.ok, verified.message);
        await shot("after");
        return verified.ok
          ? end("done", verified.message, true)
          : end("failed", verified.message, true);
      } finally {
        if (!keepOpen) deps.windows.closeBackground(item.shopId);
      }
    },
  };
}

export type ShopActionRunner = ReturnType<typeof createShopActionRunner>;
