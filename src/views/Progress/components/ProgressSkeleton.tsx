import { View } from "react-native";

import Skeleton from "@/components/ui/Skeleton";
import { Radius, Spacing } from "@/constants/theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";

const makeStyles = () => ({
  container: {
    gap: Spacing.three,
  },
  week: {
    height: 150,
    borderRadius: Radius.lg,
  },
  chart: {
    height: 360,
    borderRadius: Radius.lg,
  },
  list: {
    height: 120,
    borderRadius: Radius.lg,
  },
});

/** Stands where the three blocks of the dashboard will be while they load. */
const ProgressSkeleton = () => {
  const styles = useThemedStyles(makeStyles);

  return (
    <View testID="progress-skeleton" style={styles.container}>
      <Skeleton variant="card" style={styles.week} />
      <Skeleton variant="card" style={styles.chart} />
      <Skeleton variant="card" style={styles.list} />
    </View>
  );
};

export default ProgressSkeleton;
