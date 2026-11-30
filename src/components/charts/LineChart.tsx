import { useState } from "react";
import {
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";

import { Typography } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { linePath, linearScale, nearestIndex, niceTicks } from "@/lib/chart";

export type LineChartPoint = { date: Date; value: number };

interface LineChartProps {
  /** Oldest first. */
  points: LineChartPoint[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  /** For the y axis labels. */
  formatValue: (value: number) => string;
  /** For the x axis labels (first and last session). */
  formatDate: (date: Date) => string;
  /** What the chart shows, for a screen reader. */
  accessibilityLabel: string;
  height?: number;
}

// Room for the axis labels around the plot.
const MARGIN = { top: 12, right: 12, bottom: 24, left: 44 };
const Y_TICKS = 4;
// Beyond this the markers run into each other and only the line and the selection are drawn.
const MAX_MARKERS = 24;
const LINE_WIDTH = 2;
const MARKER_RADIUS = 4;
const RING_WIDTH = 2;

/**
 * The trend of one figure over time. Dragging a finger across it selects the
 * session closest to it; the parent shows what was selected, so the chart only
 * has to draw and report where it was touched.
 */
const LineChart = ({
  points,
  selectedIndex,
  onSelect,
  formatValue,
  formatDate,
  accessibilityLabel,
  height = 200,
}: LineChartProps) => {
  const theme = useTheme();
  const [width, setWidth] = useState(0);

  const values = points.map((point) => point.value);
  const times = points.map((point) => point.date.getTime());
  const ticks = niceTicks(Math.min(...values), Math.max(...values), Y_TICKS);
  const yOf = linearScale(
    [ticks[0], ticks[ticks.length - 1]],
    [height - MARGIN.bottom, MARGIN.top]
  );
  const xOf = linearScale(
    [times[0], times[times.length - 1]],
    [MARGIN.left, width - MARGIN.right]
  );
  const coords = points.map((point, index) => ({ x: xOf(times[index]), y: yOf(point.value) }));
  const xs = coords.map((coord) => coord.x);

  const selectAt = (event: GestureResponderEvent) => {
    const index = nearestIndex(xs, event.nativeEvent.locationX);
    if (index >= 0) onSelect(index);
  };

  const moveSelection = (event: AccessibilityActionEvent) => {
    const next = event.nativeEvent.actionName === "increment" ? selectedIndex + 1 : selectedIndex - 1;
    if (next >= 0 && next < points.length) onSelect(next);
  };

  const selected = coords[selectedIndex];
  const labelStyle = {
    fill: theme.textTertiary,
    fontSize: Typography.caption.fontSize,
    fontFamily: Typography.caption.fontFamily,
  };

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={moveSelection}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
      style={{ height }}
    >
      {width > 0 && (
        <>
          <Svg width={width} height={height}>
            {ticks.map((tick) => (
              <Line
                key={`grid-${tick}`}
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={yOf(tick)}
                y2={yOf(tick)}
                stroke={theme.border}
                strokeWidth={1}
              />
            ))}
            {ticks.map((tick) => (
              <SvgText
                key={`tick-${tick}`}
                x={MARGIN.left - 8}
                y={yOf(tick) + 4}
                textAnchor="end"
                {...labelStyle}
              >
                {formatValue(tick)}
              </SvgText>
            ))}

            <SvgText
              x={points.length > 1 ? MARGIN.left : coords[0].x}
              y={height - 6}
              textAnchor={points.length > 1 ? "start" : "middle"}
              {...labelStyle}
            >
              {formatDate(points[0].date)}
            </SvgText>
            {points.length > 1 && (
              <SvgText x={width - MARGIN.right} y={height - 6} textAnchor="end" {...labelStyle}>
                {formatDate(points[points.length - 1].date)}
              </SvgText>
            )}

            <Line
              x1={selected.x}
              x2={selected.x}
              y1={MARGIN.top}
              y2={height - MARGIN.bottom}
              stroke={theme.textTertiary}
              strokeWidth={1}
            />
            <Path
              d={linePath(coords)}
              stroke={theme.accentText}
              strokeWidth={LINE_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />

            {/* A ring of the card's own color keeps a marker legible where it crosses the line. */}
            {points.length <= MAX_MARKERS &&
              coords.map((coord, index) => (
                <Circle
                  key={`point-${index}`}
                  testID="chart-point"
                  cx={coord.x}
                  cy={coord.y}
                  r={MARKER_RADIUS}
                  fill={theme.accentText}
                  stroke={theme.surface}
                  strokeWidth={RING_WIDTH}
                />
              ))}
            <Circle
              testID="chart-selected"
              cx={selected.x}
              cy={selected.y}
              r={MARKER_RADIUS + 2}
              fill={theme.accentText}
              stroke={theme.surface}
              strokeWidth={RING_WIDTH}
            />
          </Svg>

          {/* The whole chart is the touch target, not just the points. */}
          <View
            testID="chart-touch"
            style={StyleSheet.absoluteFill}
            onTouchStart={selectAt}
            onTouchMove={selectAt}
          />
        </>
      )}
    </View>
  );
};

export default LineChart;
