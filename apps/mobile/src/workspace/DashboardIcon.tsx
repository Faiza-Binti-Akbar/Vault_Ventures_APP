import { StyleSheet, View } from 'react-native';

type Segment = readonly [number, number, number, number];
const paths = {
  edit: [[5, 16, 17, 4], [4, 20, 5, 16], [4, 20, 8, 19], [8, 19, 20, 7], [17, 4, 20, 7]],
  briefcase: [[3, 8, 21, 8], [21, 8, 21, 20], [21, 20, 3, 20], [3, 20, 3, 8], [8, 8, 8, 4], [8, 4, 16, 4], [16, 4, 16, 8], [3, 13, 21, 13]],
  sliders: [[4, 6, 20, 6], [4, 12, 20, 12], [4, 18, 20, 18], [8, 4, 8, 8], [15, 10, 15, 14], [10, 16, 10, 20]],
  chart: [[4, 4, 4, 20], [4, 20, 21, 20], [8, 16, 12, 11], [12, 11, 16, 13], [16, 13, 21, 6]],
  spark: [[12, 3, 14, 10], [14, 10, 21, 12], [21, 12, 14, 14], [14, 14, 12, 21], [12, 21, 10, 14], [10, 14, 3, 12], [3, 12, 10, 10], [10, 10, 12, 3]],
  folder: [[3, 6, 9, 6], [9, 6, 12, 9], [12, 9, 21, 9], [21, 9, 21, 19], [21, 19, 3, 19], [3, 19, 3, 6]],
  activity: [[3, 12, 7, 12], [7, 12, 10, 5], [10, 5, 14, 19], [14, 19, 17, 12], [17, 12, 21, 12]],
  check: [[5, 12, 10, 17], [10, 17, 20, 7]],
} satisfies Record<string, Segment[]>;

export type DashboardIconName = keyof typeof paths;

export function DashboardIcon({ name, color }: { name: DashboardIconName; color: string }) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.frame}>
    {paths[name].map(([x1, y1, x2, y2], index) => {
      const width = Math.hypot(x2 - x1, y2 - y1);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      return <View key={index} style={[styles.stroke, {
        backgroundColor: color, width,
        left: (x1 + x2 - width) / 2, top: (y1 + y2) / 2 - 0.75,
        transform: [{ rotate: `${angle}rad` }],
      }]} />;
    })}
  </View>;
}

const styles = StyleSheet.create({
  frame: { width: 24, height: 24 },
  stroke: { position: 'absolute', height: 1.5, borderRadius: 1 },
});
