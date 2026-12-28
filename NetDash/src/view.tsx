// 把場景畫成 Scripting 元件：面板用 widgetBackground，圓點用圓頭虛線，一種顏色一條路徑。
import { Path2D, PathShape, RoundedRectangle, Spacer, VStack, ZStack } from "scripting"
import type { DotGroup, Panel, Scene, Shape, Theme } from "./dots"

interface Size {
  width: number
  height: number
}

const MESH_STEP = 3.75
const MESH_DOT = 1.1

/** 圓頭、長度趨近 0 的虛線＝一排圓點，比逐點畫圓省很多指令 */
function dotStroke(color: string, step: number, size: number): any {
  return { shapeStyle: color, strokeStyle: { lineWidth: size, lineCap: "round", dash: [0.01, step - 0.01] } }
}

/** 外殼上的網點，鋪滿整個小工具 */
function Mesh({ size, color }: { size: Size; color: string }) {
  const path = new Path2D()
  for (let y = MESH_STEP / 2; y < size.height; y += MESH_STEP) {
    path.move({ x: MESH_STEP / 2, y })
    path.addLine({ x: size.width, y })
  }
  return <PathShape path={path} stroke={dotStroke(color, MESH_STEP, MESH_DOT)} frame={size} />
}

function PanelView({ panel, k, dx, dy }: { panel: Panel; k: number; dx: number; dy: number }) {
  const frame = { width: panel.w * k, height: panel.h * k }
  const radius = panel.r * k
  // 底色用 widgetBackground：染色主畫面會自動隱藏它，否則整塊會變白蓋住文字
  return (
    <VStack spacing={0} offset={{ x: panel.x * k + dx, y: panel.y * k + dy }}>
      <VStack spacing={0} frame={frame} widgetBackground={{ style: panel.fill as any, shape: { type: "rect", cornerRadius: radius } }}>
        {panel.edge
          ? <RoundedRectangle cornerRadius={radius} frame={frame}
              stroke={{ shapeStyle: panel.edge as any, strokeStyle: { lineWidth: (panel.edgeWidth ?? 1.5) * k } }} />
          : <Spacer />}
      </VStack>
    </VStack>
  )
}

function Dots({ group, k, dx, dy, size, accent }: { group: DotGroup; k: number; dx: number; dy: number; size: Size; accent: boolean }) {
  const path = new Path2D()
  const step = group.step * k
  for (const run of group.runs) {
    const x = run.x * k + dx
    const y = run.y * k + dy
    // 終點多留 1/4 格，避免最後一點因為小數誤差沒畫出來
    const length = (run.n - 0.75) * step
    path.move({ x, y })
    path.addLine(run.down ? { x, y: y + length } : { x: x + length, y })
  }
  return <PathShape path={path} stroke={dotStroke(group.color, step, group.size * k)} frame={size} widgetAccentable={accent || undefined} />
}

function ShapeView({ shape, k, dx, dy, size, accent }: { shape: Shape; k: number; dx: number; dy: number; size: Size; accent: boolean }) {
  const path = new Path2D()
  path.addLines(shape.points.map((p) => ({ x: p.x * k + dx, y: p.y * k + dy })))
  if (shape.closed) path.closeSubpath()
  const paint: any = shape.line
    ? { stroke: { shapeStyle: shape.color, strokeStyle: { lineWidth: shape.line * k, lineCap: "round", lineJoin: "round" } } }
    : { fill: shape.color }
  return <PathShape path={path} {...paint} frame={size} widgetAccentable={accent || undefined} />
}

/** 等比例縮放並置中，四周多出來的空間由外殼網點補滿 */
export function SceneView({ scene, theme, size }: { scene: Scene; theme: Theme; size: Size }) {
  const k = Math.min(size.width / scene.width, size.height / scene.height)
  const dx = (size.width - scene.width * k) / 2
  const dy = (size.height - scene.height * k) / 2
  const accent = (color: string) => color === theme.accent || color === theme.warn || color === theme.bad
  return (
    <ZStack alignment="topLeading" frame={size}>
      <Mesh size={size} color={theme.mesh} />
      {scene.panels.map((panel) => <PanelView panel={panel} k={k} dx={dx} dy={dy} />)}
      {scene.groups.map((group) => <Dots group={group} k={k} dx={dx} dy={dy} size={size} accent={accent(group.color)} />)}
      {scene.shapes.map((shape) => <ShapeView shape={shape} k={k} dx={dx} dy={dy} size={size} accent={accent(shape.color)} />)}
    </ZStack>
  )
}
