import { Lucide, type LucideIconName } from '@react-native-vector-icons/lucide';

const icons = {
  edit: 'pencil',
  briefcase: 'briefcase-business',
  sliders: 'sliders-horizontal',
  chart: 'chart-no-axes-combined',
  spark: 'sparkles',
  folder: 'folder',
  activity: 'activity',
  check: 'check',
  home: 'house',
  search: 'search',
  matches: 'handshake',
  bookmark: 'bookmark',
  person: 'user-round',
  chevron: 'chevron-right',
  plus: 'plus',
  shield: 'shield-check',
} satisfies Record<string, LucideIconName>;

export type DashboardIconName = keyof typeof icons;

export function DashboardIcon({ name, color, size = 20 }: { name: DashboardIconName; color: string; size?: number }) {
  return <Lucide name={icons[name]} size={size} color={color} accessible={false} />;
}
