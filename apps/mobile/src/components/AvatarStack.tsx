import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { colors, palette, radii } from '@/theme/tokens';

export interface AvatarStackProps {
  firstNames: string[];
  max?: number;
  size?: number;
  testID?: string;
}

const avatarColors = [palette.teal50, palette.terracotta50, palette.sage50, palette.amber50];

export function initialOf(firstName: string): string {
  return firstName.trim().charAt(0).toUpperCase() || '?';
}

export function AvatarStack({ firstNames, max = 4, size = 32, testID }: AvatarStackProps) {
  const visible = firstNames.slice(0, max);
  const overflow = firstNames.length - visible.length;
  const circle = { width: size, height: size, borderRadius: radii.pill };

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${firstNames.length} ${firstNames.length === 1 ? 'member' : 'members'}`}
      testID={testID}
    >
      {visible.map((name, index) => (
        <View
          key={`${name}-${index}`}
          style={[
            styles.avatar,
            circle,
            { backgroundColor: avatarColors[index % avatarColors.length], zIndex: max - index },
            index > 0 && { marginLeft: -size / 4 },
          ]}
        >
          <AppText variant="label">{initialOf(name)}</AppText>
        </View>
      ))}
      {overflow > 0 ? (
        <View style={[styles.avatar, styles.overflow, circle, { marginLeft: -size / 4 }]}>
          <AppText variant="label" tone="muted">
            +{overflow}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.surface,
  },
  overflow: {
    backgroundColor: colors.surfaceMuted,
  },
});
