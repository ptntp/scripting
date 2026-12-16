import { Circle, HStack, Spacer, Text, VStack, ZStack } from "scripting";
import type { Color, DynamicShapeStyle } from "scripting";
import type { ProviderId } from "../models";
import type { WidgetChromeStyle } from "./chrome-style";
import { PlanBadge } from "../components/PlanBadge";
import { formatPercent } from "../services/usage-format";
import { resolveUsedPercent, usageSeverity } from "../services/usage-colors";
import { widgetTheme as C } from "./transparent";

/**
 * 圆圈进度样式（仿 Claude 官方小组件）：
 * 圈内显示已用百分比，蓝色弧线从 12 点钟方向顺时针填满；
 * 用量偏高时弧线改为橙色 / 红色，与长条样式的阈值一致。
 */

export type RingWindowItem = {
  title: string;
  usedPercent: number | null | undefined;
  remainingPercent: number | null | undefined;
  remainingText: string;
  resetText: string;
};

type RingProps = {
  usedPercent: number | null | undefined;
  remainingPercent: number | null | undefined;
  size: number;
  lineWidth: number;
  fontSize: number;
  chromeStyle?: WidgetChromeStyle;
};

function ringColors(props: RingProps): {
  track: Color | DynamicShapeStyle;
  tint: Color | DynamicShapeStyle;
} {
  const palette = C.current;
  if (props.chromeStyle === "clear") {
    return { track: palette.track, tint: palette.primary };
  }
  const severity = usageSeverity(props.usedPercent, props.remainingPercent);
  const tint =
    severity === "critical"
      ? palette.progressCritical
      : severity === "warning"
        ? palette.progressWarning
        : palette.accent;
  return { track: palette.track, tint };
}

export function UsageRing(props: RingProps) {
  const used = resolveUsedPercent(props.usedPercent, props.remainingPercent);
  const fraction = used == null ? 0 : used / 100;
  // 描边以路径为中心向内外各延伸一半线宽，圆本身缩小一个线宽才能完整落在框内。
  const diameter = Math.max(8, props.size - props.lineWidth);
  const { track, tint } = ringColors(props);

  return (
    <ZStack frame={{ width: props.size, height: props.size }}>
      <Circle
        frame={{ width: diameter, height: diameter }}
        stroke={{
          shapeStyle: track,
          strokeStyle: { lineWidth: props.lineWidth },
        }}
      />
      {fraction > 0 ? (
        <Circle
          frame={{ width: diameter, height: diameter }}
          trim={{ from: 0, to: Math.min(1, fraction) }}
          stroke={{
            shapeStyle: tint,
            strokeStyle: { lineWidth: props.lineWidth, lineCap: "round" },
          }}
          rotationEffect={-90}
        />
      ) : null}
      <Text
        font={props.fontSize}
        fontWeight="bold"
        foregroundStyle={C.primary}
        lineLimit={1}
        minScaleFactor={0.6}
        frame={{ width: diameter - props.lineWidth - 2 }}
        {...(C.textShadow ? { shadow: C.textShadow } : {})}
      >
        {formatPercent(used)}
      </Text>
    </ZStack>
  );
}

function RingHeader(props: {
  provider: ProviderId;
  planLabel: string;
  fetchedText: string;
  badgeSize: "widget-small" | "widget";
  chromeStyle?: WidgetChromeStyle;
}) {
  return (
    <HStack alignment="center" spacing={4}>
      <PlanBadge
        provider={props.provider}
        label={props.planLabel}
        size={props.badgeSize}
        chromeStyle={props.chromeStyle}
      />
      <Spacer minLength={4} />
      <Text
        font={props.badgeSize === "widget" ? 10 : 9}
        fontWeight="medium"
        foregroundStyle={C.secondary}
        lineLimit={1}
      >
        {props.fetchedText}
      </Text>
    </HStack>
  );
}

/** 圈下方的标题与重置时间（Small 与 Medium 3/4 项共用） */
function RingColumn(props: {
  window: RingWindowItem;
  width: number;
  ringSize: number;
  lineWidth: number;
  percentFont: number;
  titleFont: number;
  chromeStyle?: WidgetChromeStyle;
}) {
  const shadow = C.textShadow;
  return (
    <VStack spacing={3} alignment="center" frame={{ width: props.width }}>
      <UsageRing
        usedPercent={props.window.usedPercent}
        remainingPercent={props.window.remainingPercent}
        size={props.ringSize}
        lineWidth={props.lineWidth}
        fontSize={props.percentFont}
        chromeStyle={props.chromeStyle}
      />
      <Text
        padding={{ top: 2 }}
        font={props.titleFont}
        fontWeight="semibold"
        foregroundStyle={C.primary}
        lineLimit={1}
        minScaleFactor={0.6}
        {...(shadow ? { shadow } : {})}
      >
        {props.window.title}
      </Text>
      <Text
        font={9}
        fontWeight="medium"
        foregroundStyle={C.secondary}
        lineLimit={1}
        minScaleFactor={0.6}
        {...(shadow ? { shadow } : {})}
      >
        {props.window.resetText}
      </Text>
    </VStack>
  );
}

function FooterLine(props: {
  text?: string | null;
  warn?: boolean;
  width: number;
}) {
  if (!props.text) return null;
  return (
    <Text
      font={8.5}
      fontWeight="medium"
      foregroundStyle={props.warn ? C.warn : C.secondary}
      lineLimit={1}
      minScaleFactor={0.7}
      frame={{ width: props.width }}
    >
      {props.text}
    </Text>
  );
}

/** Small：1–2 个额度窗口，圈并排居中 */
export function RingSmallLayout(props: {
  width: number;
  provider: ProviderId;
  planLabel: string;
  windows: RingWindowItem[];
  fetchedText: string;
  footerText?: string | null;
  errorText?: string;
  chromeStyle?: WidgetChromeStyle;
}) {
  const windows = props.windows.slice(0, 2);
  const contentWidth = Math.max(110, props.width - 24);
  const spacing = 10;
  const columnWidth =
    windows.length >= 2 ? (contentWidth - spacing) / 2 : contentWidth;
  const ringSize =
    windows.length >= 2 ? Math.min(62, Math.floor(columnWidth) - 2) : 74;
  const footer = props.errorText || props.footerText || null;

  return (
    <VStack
      spacing={0}
      alignment="center"
      padding={{ top: 11, leading: 12, trailing: 12, bottom: 9 }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" }}
      widgetBackground={C.bg}
    >
      <RingHeader
        provider={props.provider}
        planLabel={props.planLabel}
        fetchedText={props.fetchedText}
        badgeSize="widget-small"
        chromeStyle={props.chromeStyle}
      />
      <Spacer minLength={4} />
      <HStack spacing={spacing} alignment="top">
        {windows.map((window, index) => (
          <RingColumn
            key={`${index}-${window.title}`}
            window={window}
            width={columnWidth}
            ringSize={ringSize}
            lineWidth={windows.length >= 2 ? 7 : 8}
            percentFont={windows.length >= 2 ? 15 : 19}
            titleFont={windows.length >= 2 ? 12 : 13}
            chromeStyle={props.chromeStyle}
          />
        ))}
      </HStack>
      <Spacer minLength={2} />
      <FooterLine
        text={footer}
        warn={Boolean(props.errorText)}
        width={contentWidth}
      />
    </VStack>
  );
}

/** Medium 1–2 项：圈在左，标题、重置时间与剩余量在右 */
function RingDetailCell(props: {
  window: RingWindowItem;
  width: number;
  ringSize: number;
  titleFont: number;
  chromeStyle?: WidgetChromeStyle;
}) {
  const shadow = C.textShadow;
  return (
    <HStack spacing={10} alignment="center" frame={{ width: props.width }}>
      <UsageRing
        usedPercent={props.window.usedPercent}
        remainingPercent={props.window.remainingPercent}
        size={props.ringSize}
        lineWidth={props.ringSize >= 76 ? 9 : 8}
        fontSize={props.ringSize >= 76 ? 20 : 16}
        chromeStyle={props.chromeStyle}
      />
      <VStack spacing={3} alignment="leading">
        <Text
          font={props.titleFont}
          fontWeight="bold"
          foregroundStyle={C.primary}
          lineLimit={1}
          minScaleFactor={0.6}
          {...(shadow ? { shadow } : {})}
        >
          {props.window.title}
        </Text>
        <Text
          font={10}
          fontWeight="medium"
          foregroundStyle={C.secondary}
          lineLimit={1}
          minScaleFactor={0.6}
          {...(shadow ? { shadow } : {})}
        >
          {props.window.resetText}
        </Text>
        <Text
          font={10}
          fontWeight="medium"
          foregroundStyle={C.secondary}
          lineLimit={1}
          minScaleFactor={0.6}
          {...(shadow ? { shadow } : {})}
        >
          {`剩余 ${props.window.remainingText}`}
        </Text>
      </VStack>
      <Spacer minLength={0} />
    </HStack>
  );
}

/** Medium：1–2 项横向「圈 + 文字」，3–4 项改为圈排一行 */
export function RingMediumLayout(props: {
  width: number;
  provider: ProviderId;
  planLabel: string;
  windows: RingWindowItem[];
  fetchedText: string;
  footerText?: string | null;
  errorText?: string;
  chromeStyle?: WidgetChromeStyle;
}) {
  const windows = props.windows.slice(0, 4);
  const contentWidth = Math.max(220, props.width - 40);
  const footer = props.errorText || props.footerText || null;
  const count = Math.max(1, windows.length);

  let body;
  if (count <= 2) {
    const spacing = 14;
    const cellWidth =
      count === 2 ? (contentWidth - spacing) / 2 : contentWidth;
    const ringSize = count === 2 ? 64 : 80;
    body = (
      <HStack spacing={spacing} alignment="center">
        {windows.map((window, index) => (
          <RingDetailCell
            key={`${index}-${window.title}`}
            window={window}
            width={cellWidth}
            ringSize={ringSize}
            titleFont={count === 2 ? 13 : 16}
            chromeStyle={props.chromeStyle}
          />
        ))}
      </HStack>
    );
  } else {
    const spacing = count === 3 ? 12 : 8;
    const columnWidth = (contentWidth - spacing * (count - 1)) / count;
    const ringSize = Math.min(62, Math.floor(columnWidth) - 2);
    body = (
      <HStack spacing={spacing} alignment="top">
        {windows.map((window, index) => (
          <RingColumn
            key={`${index}-${window.title}`}
            window={window}
            width={columnWidth}
            ringSize={ringSize}
            lineWidth={7}
            percentFont={15}
            titleFont={count === 3 ? 12 : 11}
            chromeStyle={props.chromeStyle}
          />
        ))}
      </HStack>
    );
  }

  return (
    <VStack
      spacing={0}
      alignment="center"
      padding={{ top: 10, leading: 20, trailing: 20, bottom: 9 }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" }}
      widgetBackground={C.bg}
    >
      <RingHeader
        provider={props.provider}
        planLabel={props.planLabel}
        fetchedText={props.fetchedText}
        badgeSize="widget"
        chromeStyle={props.chromeStyle}
      />
      <Spacer minLength={4} />
      {body}
      <Spacer minLength={2} />
      <FooterLine
        text={footer}
        warn={Boolean(props.errorText)}
        width={contentWidth}
      />
    </VStack>
  );
}
