import type { ReactNode } from "react";
import { View } from "react-native";

import { Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";

const makeStyles = (c: ThemeColors) => ({
  card: {
    gap: Spacing.tight,
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
});

/** The surface every block of the dashboard sits on. */
const Card = ({ children }: { children: ReactNode }) => {
  const styles = useThemedStyles(makeStyles);
  return <View style={styles.card}>{children}</View>;
};

export default Card;
