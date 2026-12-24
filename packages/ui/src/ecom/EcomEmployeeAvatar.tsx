// EcomPilot：数字员工的卡通头像（M5-5）。程序里画的矢量图，不用外部图片；同一套脸型和配色，每人一个职业道具。
// 颜色是插画用色，不随主题变；圆形底色用浅色，在深色主题里也看得清。
import type { EmployeeId } from "@ecom/core";
import { useId } from "react";
import { cn } from "@/components/lib/utils.js";

const SKIN = "#F6CDB0";
const SKIN_SHADE = "#E9B795";
const INK = "#2B2A33";
const CHEEK = "#F3A0A0";

interface Look {
  /** 圆形底色、衣服、衣服深色（领带 / 阴影）。 */
  bg: string;
  shirt: string;
  shirtDark: string;
  hair: string;
  hairStyle: "short" | "long" | "bun";
}

const LOOKS: Record<EmployeeId, Look> = {
  manager: {
    bg: "#EEEDFE",
    shirt: "#534AB7",
    shirtDark: "#3C3489",
    hair: "#3B2F2F",
    hairStyle: "short",
  },
  analyst: {
    bg: "#E6F1FB",
    shirt: "#378ADD",
    shirtDark: "#0C447C",
    hair: "#5A3E2B",
    hairStyle: "long",
  },
  competitor: {
    bg: "#FAECE7",
    shirt: "#D85A30",
    shirtDark: "#712B13",
    hair: "#1F1F24",
    hairStyle: "short",
  },
  service: {
    bg: "#E1F5EE",
    shirt: "#1D9E75",
    shirtDark: "#085041",
    hair: "#7A4A2A",
    hairStyle: "bun",
  },
  finance: {
    bg: "#EAF3DE",
    shirt: "#639922",
    shirtDark: "#27500A",
    hair: "#4A3426",
    hairStyle: "short",
  },
  ops: {
    bg: "#FAEEDA",
    shirt: "#BA7517",
    shirtDark: "#633806",
    hair: "#2E2420",
    hairStyle: "long",
  },
  price: {
    bg: "#FBEAF0",
    shirt: "#D4537E",
    shirtDark: "#72243E",
    hair: "#3B2A2A",
    hairStyle: "bun",
  },
  design: {
    bg: "#EFEFEF",
    shirt: "#5E5E5E",
    shirtDark: "#2C2C2C",
    hair: "#6B4A2E",
    hairStyle: "short",
  },
};

function Hair({ look }: { look: Look }) {
  const short = (
    <path
      d="M36 57 Q35 29 60 29 Q86 29 85 57 Q81 42 68 40 Q58 47 44 44 Q38 48 36 57 Z"
      fill={look.hair}
    />
  );
  if (look.hairStyle === "short") return short;
  if (look.hairStyle === "bun")
    return (
      <>
        <circle cx="60" cy="25" r="9.5" fill={look.hair} />
        {short}
      </>
    );
  return (
    <path
      d="M34 61 Q31 29 60 28 Q89 29 86 61 L89 84 Q80 78 82 59 Q78 42 62 40 Q48 44 40 56 Q40 76 31 84 Z"
      fill={look.hair}
    />
  );
}

/** 头上、脸上的配饰（皇冠、眼镜、耳麦……）。 */
function Accessory({ id }: { id: EmployeeId }) {
  switch (id) {
    case "manager":
      return (
        <g>
          <path
            d="M44 35 L47.5 21 L54 30 L60 17 L66 30 L72.5 21 L76 35 Z"
            fill="#F5B83D"
            stroke="#BA7517"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="60" cy="17" r="2.6" fill="#E24B4A" />
          <circle cx="47.5" cy="21" r="1.8" fill="#378ADD" />
          <circle cx="72.5" cy="21" r="1.8" fill="#1D9E75" />
        </g>
      );
    case "analyst":
      return (
        <g fill="none" stroke={INK} strokeWidth="2">
          <rect
            x="42.5"
            y="54.5"
            width="14"
            height="10.5"
            rx="4"
            fill="#ffffff"
            fillOpacity="0.25"
          />
          <rect
            x="63.5"
            y="54.5"
            width="14"
            height="10.5"
            rx="4"
            fill="#ffffff"
            fillOpacity="0.25"
          />
          <path d="M56.5 59 L63.5 59" />
        </g>
      );
    case "competitor":
      return (
        <g>
          <path d="M37 41 Q60 25 83 41 L85 47 L35 47 Z" fill="#993C1D" />
          <rect x="33" y="45" width="54" height="4.5" rx="2.2" fill="#712B13" />
        </g>
      );
    case "service":
      return (
        <g>
          <path
            d="M33 61 Q33 31 60 31 Q87 31 87 61"
            stroke={INK}
            strokeWidth="3.5"
            fill="none"
            strokeLinecap="round"
          />
          <rect x="29" y="56" width="8.5" height="14" rx="3.5" fill="#0F6E56" />
          <rect x="82.5" y="56" width="8.5" height="14" rx="3.5" fill="#0F6E56" />
          <path
            d="M33 70 Q35 79 48 77"
            stroke={INK}
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="49.5" cy="77" r="2.8" fill="#0F6E56" />
        </g>
      );
    case "finance":
      return (
        <g fill="none" stroke={INK} strokeWidth="2">
          <circle cx="50" cy="60" r="7" fill="#ffffff" fillOpacity="0.25" />
          <circle cx="70" cy="60" r="7" fill="#ffffff" fillOpacity="0.25" />
          <path d="M57 60 L63 60" />
        </g>
      );
    case "ops":
      return (
        <path
          d="M40 41 Q60 32 80 41"
          stroke="#EF9F27"
          strokeWidth="4.5"
          fill="none"
          strokeLinecap="round"
        />
      );
    case "price":
      return (
        <g>
          <circle cx="79" cy="40" r="5.5" fill="#ED93B1" />
          <circle cx="79" cy="40" r="2.2" fill="#ffffff" />
        </g>
      );
    case "design":
      return (
        <g>
          <path d="M35 45 Q39 25 62 27 Q85 29 83 42 Q70 36 56 40 Q44 42 35 45 Z" fill="#D85A30" />
          <circle cx="62" cy="26" r="3.2" fill="#993C1D" />
        </g>
      );
  }
}

/** 手里 / 胸前的职业道具（图表、望远镜、计算器……）。 */
function Prop({ id }: { id: EmployeeId }) {
  switch (id) {
    case "analyst":
      return (
        <g transform="translate(73 91)">
          <rect width="23" height="19" rx="3" fill="#ffffff" stroke="#185FA5" strokeWidth="1.5" />
          <path
            d="M4 15 L9 9 L13 12 L19 5"
            stroke="#378ADD"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    case "competitor":
      return (
        <g transform="translate(75 92)">
          <circle cx="6" cy="8" r="6.5" fill={INK} />
          <circle cx="19" cy="8" r="6.5" fill={INK} />
          <circle cx="6" cy="8" r="3.8" fill="#85B7EB" />
          <circle cx="19" cy="8" r="3.8" fill="#85B7EB" />
          <circle cx="4.8" cy="6.8" r="1.1" fill="#ffffff" />
          <circle cx="17.8" cy="6.8" r="1.1" fill="#ffffff" />
          <rect x="10" y="5" width="5" height="5" fill={INK} />
        </g>
      );
    case "finance":
      return (
        <g transform="translate(73 89)">
          <rect width="21" height="25" rx="3" fill="#ffffff" stroke="#3B6D11" strokeWidth="1.5" />
          <rect x="3" y="3" width="15" height="5.5" rx="1" fill="#C0DD97" />
          <g fill="#639922">
            <circle cx="5.5" cy="13.5" r="1.6" />
            <circle cx="10.5" cy="13.5" r="1.6" />
            <circle cx="15.5" cy="13.5" r="1.6" />
            <circle cx="5.5" cy="19.5" r="1.6" />
            <circle cx="10.5" cy="19.5" r="1.6" />
            <circle cx="15.5" cy="19.5" r="1.6" />
          </g>
        </g>
      );
    case "ops":
      return (
        <g transform="translate(71 89)" strokeLinejoin="round">
          <path
            d="M2 8 L13 3 L24 8 L24 23 L13 28 L2 23 Z"
            fill="#FAC775"
            stroke="#854F0B"
            strokeWidth="1.5"
          />
          <path
            d="M2 8 L13 13 L24 8 M13 13 L13 28"
            stroke="#854F0B"
            strokeWidth="1.5"
            fill="none"
          />
          <path d="M7.5 5.5 L18.5 10.5" stroke="#854F0B" strokeWidth="1.2" />
        </g>
      );
    case "price":
      return (
        <g transform="translate(73 89)" strokeLinejoin="round">
          <path
            d="M2 4 L15 4 L24 14 L15 24 L2 24 Z"
            fill="#F4C0D1"
            stroke="#993556"
            strokeWidth="1.5"
          />
          <circle cx="7" cy="9" r="2" fill="#993556" />
          <path
            d="M6 14 L9 17 L12 14 M9 17 L9 21 M6.5 18 L11.5 18"
            stroke="#72243E"
            strokeWidth="1.3"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      );
    case "design":
      return (
        <g transform="translate(71 87)">
          <path
            d="M12 2 C22 2 26 9 25 15 C24 20 19 19 17 21 C15 23 18 27 13 27 C5 27 0 21 0 14 C0 7 5 2 12 2 Z"
            fill="#ffffff"
            stroke="#5E5E5E"
            strokeWidth="1.5"
          />
          <circle cx="7" cy="11" r="2.6" fill="#E24B4A" />
          <circle cx="13" cy="7.5" r="2.6" fill="#378ADD" />
          <circle cx="19" cy="11" r="2.6" fill="#EF9F27" />
          <circle cx="8" cy="18.5" r="2.6" fill="#1D9E75" />
        </g>
      );
    default:
      return null;
  }
}

export type AvatarStatus = "on" | "waiting" | "off";

const STATUS_DOT: Record<AvatarStatus, string> = {
  on: "bg-emerald-500",
  waiting: "bg-amber-500",
  off: "bg-muted-foreground/40",
};

export function EcomEmployeeAvatar({
  id,
  size = 64,
  status,
  className,
  label,
}: {
  id: EmployeeId;
  size?: number;
  /** 右下角状态点：在岗绿、等你批黄、没上岗灰；不传不显示。 */
  status?: AvatarStatus;
  className?: string;
  label?: string;
}) {
  const clip = useId();
  const look = LOOKS[id];
  return (
    <span
      className={cn("relative inline-block shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 120 120"
        width={size}
        height={size}
        role="img"
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        <clipPath id={clip}>
          <circle cx="60" cy="60" r="58" />
        </clipPath>
        <circle cx="60" cy="60" r="58" fill={look.bg} />
        <g clipPath={`url(#${clip})`}>
          <circle cx="92" cy="26" r="14" fill="#ffffff" fillOpacity="0.45" />
          {/* 身体：衣服、领口、脖子、领带 */}
          <path d="M22 120 Q23 88 60 86 Q97 88 98 120 Z" fill={look.shirt} />
          <path
            d="M28 120 Q30 98 44 92"
            stroke={look.shirtDark}
            strokeOpacity="0.35"
            strokeWidth="3"
            fill="none"
          />
          <rect x="54.5" y="78" width="11" height="10" rx="2" fill={SKIN_SHADE} />
          <path d="M51 86 L60 97 L69 86 Z" fill="#ffffff" />
          <path d="M60 97 L56.5 113 L60 117 L63.5 113 Z" fill={look.shirtDark} />
          {/* 脸 */}
          <ellipse cx="36" cy="61" rx="4.2" ry="6" fill={SKIN_SHADE} />
          <ellipse cx="84" cy="61" rx="4.2" ry="6" fill={SKIN_SHADE} />
          <circle cx="60" cy="58" r="24.5" fill={SKIN} />
          <path
            d="M42 70 Q60 86 78 70 Q72 81 60 82 Q48 81 42 70 Z"
            fill={SKIN_SHADE}
            fillOpacity="0.45"
          />
          <Hair look={look} />
          <path
            d="M48 36 Q55 32 62 33"
            stroke="#ffffff"
            strokeOpacity="0.28"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
          {/* 眉眼、腮红、笑 */}
          <path
            d="M46.5 52 Q51 49.5 55 51.5 M65 51.5 Q69 49.5 73.5 52"
            stroke={INK}
            strokeWidth="1.8"
            fill="none"
            strokeLinecap="round"
          />
          <ellipse cx="51" cy="60" rx="2.7" ry="3.4" fill={INK} />
          <ellipse cx="69" cy="60" rx="2.7" ry="3.4" fill={INK} />
          <circle cx="52" cy="58.8" r="1" fill="#ffffff" />
          <circle cx="70" cy="58.8" r="1" fill="#ffffff" />
          <ellipse cx="44.5" cy="67" rx="4.2" ry="2.5" fill={CHEEK} fillOpacity="0.55" />
          <ellipse cx="75.5" cy="67" rx="4.2" ry="2.5" fill={CHEEK} fillOpacity="0.55" />
          <path
            d="M54 69 Q60 74.5 66 69"
            stroke={INK}
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <Accessory id={id} />
          <Prop id={id} />
        </g>
      </svg>
      {status ? (
        <span
          className={cn(
            "absolute right-[4%] bottom-[4%] size-3 rounded-full border-2 border-card",
            STATUS_DOT[status],
          )}
          data-status={status}
        />
      ) : null}
    </span>
  );
}
