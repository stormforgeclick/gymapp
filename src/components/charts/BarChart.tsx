import { useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Svg, { Line, Path, Text as SvgText } from "react-native-svg";

import { Typography } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { barLayout, linearScale, roundedTopBar } from "@/lib/chart";

export type BarChartBar = {
  value: number;
  /** What the bar is, for a screen reader and for the button that selects it. */
  label: string;
};

interface BarChartProps {
  bars: BarChartBar[];
  /** Drawn in the accent color, with its value above; the rest are gray. */
  selectedIndex: number | null;
  onSelect: (index: number) => void;
  /** What the chart shows as a whole. */
  accessibilityLabel: string;
  height?: number;
}

// Room above the tallest bar for the selected bar's value.
const VALUE_ROOM = 20;
const CORNER_RADIUS = 4;
// An empty slot still shows a hairline stub, so it reads as "zero" and not as missing.
const EMPTY_STUB = 2;

/**
 * Counts side by side, one bar per slot. Each slot is also a button, so a bar
 * can be selected with a tap and read out by a screen reader.
 */
const BarChart = ({
  bars,
  selectedIndex,
  onSelect,
  accessibilityLabel,
  height = 120,
}: BarChartProps) => {
  const theme = useTheme();
  const [width, setWidth] = useState(0);

  const layout = barLayout(bars.length, width);
  const tallest = Math.max(1, ...bars.map((bar) => bar.value));
  const heightOf = linearScale([0, tallest], [0, height - VALUE_ROOM]);

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
      style={{ height }}
    >
      {width > 0 && (
        <Svg width={width} height={height}>
          <Line
            x1={0}
            x2={width}
            y1={height - 0.5}
            y2={height - 0.5}
            stroke={theme.border}
            strokeWidth={1}
          />
          {bars.map((bar, index) => {
            const selected = index === selectedIndex;
            const barHeight = bar.value === 0 ? EMPTY_STUB : heightOf(bar.value);
            const { x, width: barWidth } = layout[index];
            return (
              <Path
                key={`bar-${index}`}
                testID="chart-bar"
                d={roundedTopBar(x, height, barWidth, barHeight, CORNER_RADIUS)}
                fill={bar.value === 0 ? theme.border : selected ? theme.accentText : theme.textTertiary}
              />
            );
          })}
          {selectedIndex !== null && bars[selectedIndex]?.value > 0 && (
            <SvgText
              x={layout[selectedIndex].x + layout[selectedIndex].width / 2}
              y={height - heightOf(bars[selectedIndex].value) - 6}
              textAnchor="middle"
              fill={theme.text}
              fontSize={Typography.caption.fontSize}
              fontFamily={Typography.label.fontFamily}
            >
              {bars[selectedIndex].value}
            </SvgText>
          )}
        </Svg>
      )}

      <View style={[StyleSheet.absoluteFill, { flexDirection: "row" }]}>
        {bars.map((bar, index) => (
          <Pressable
            key={`slot-${index}`}
            onPress={() => onSelect(index)}
            accessibilityRole="button"
            accessibilityLabel={bar.label}
            accessibilityState={{ selected: index === selectedIndex }}
            style={{ flex: 1 }}
          />
        ))}
      </View>
    </View>
  );
};

export default BarChart;
