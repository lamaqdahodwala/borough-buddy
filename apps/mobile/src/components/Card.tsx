import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radii, shadows, spacing } from '@/theme/tokens';

export interface CardProps {
  children: ReactNode;
  onPress?: () => void;
  tone?: 'default' | 'muted' | 'highlight';
  accessibilityLabel?: string;
  style?: ViewStyle;
  testID?: string;
}

const toneStyle: Record<NonNullable<CardProps['tone']>, ViewStyle> = {
  default: { backgroundColor: colors.surface, borderColor: colors.border },
  muted: { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
  highlight: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
};

export function Card({
  children,
  onPress,
  tone = 'default',
  accessibilityLabel,
  style,
  testID,
}: CardProps) {
  const base = [styles.card, toneStyle[tone], style];

  if (!onPress) {
    return (
      <View style={base} testID={testID}>
        {children}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [...base, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
  pressed: {
    opacity: 0.85,
  },
});
