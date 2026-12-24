// EcomPilot：BDZD 波形标（深色圆角方块 + 橙色波线 + 白色落点），数据来自 branding/brand.json 的 mark。
// 小于 32 像素用设计套件的小尺寸版（线更粗、点更大、去掉描边），大尺寸用标准版。
import { cn } from "@/components/lib/utils.js";
import { ECOM_BRAND_MARK as M } from "./brandMark.generated.js";

export function EcomBrandMark({
  size = 20,
  animated = false,
  className,
  title,
}: {
  size?: number;
  /** 启动页用：落点轻微呼吸，提示正在加载。 */
  animated?: boolean;
  className?: string;
  /** 不传时作为装饰（aria-hidden）。 */
  title?: string;
}) {
  const small = size < 32;
  const [cx, cy, r] = small ? M.smallDot : M.dot;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={cn("shrink-0", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      data-ecom-brand-mark="true"
    >
      {small ? (
        <rect width="64" height="64" rx={M.tileRadius} fill={M.tile} />
      ) : (
        <rect
          x="0.5"
          y="0.5"
          width="63"
          height="63"
          rx={M.tileRadius}
          fill={M.tile}
          stroke={M.tileBorder}
        />
      )}
      <path
        d={small ? M.smallWavePath : M.wavePath}
        stroke={M.wave}
        strokeWidth={small ? M.smallWaveStroke : M.waveStroke}
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r={r} fill={M.dotColor}>
        {animated ? (
          <animate
            attributeName="opacity"
            begin="1.5s"
            dur="1.6s"
            repeatCount="indefinite"
            values="1;0.35;1"
          />
        ) : null}
      </circle>
    </svg>
  );
}

/** 字标：BDZD / 波动数字电商。BDZD 是底座名，后面是软件名（branding/brand.json 的 displayName）。 */
export function EcomBrandWordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex items-baseline gap-1.5 font-semibold tracking-tight", className)}
    >
      <span className="text-foreground-subtle">{M.baseName}</span>
      <span aria-hidden="true" className="text-foreground-subtlest">
        /
      </span>
      <span className="text-foreground">{M.productName}</span>
    </span>
  );
}
