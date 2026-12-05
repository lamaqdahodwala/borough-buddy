import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, typography } from '@/theme/tokens';

export type TextVariant = keyof typeof typography;
export type TextTone = 'default' | 'muted' | 'subtle' | 'primary' | 'accent' | 'danger' | 'inverse';

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
}

const toneColor: Record<TextTone, string> = {
  default: colors.text,
  muted: colors.textMuted,
  subtle: colors.textSubtle,
  primary: colors.primary,
  accent: colors.accentPressed,
  danger: colors.danger,
  inverse: colors.textOnPrimary,
};

export function AppText({ variant = 'body', tone = 'default', style, ...rest }: AppTextProps) {
  return (
    <Text style={[styles.base, typography[variant], { color: toneColor[tone] }, style]} {...rest} />
  );
}

const styles = StyleSheet.create({
  base: {
    letterSpacing: 0.1,
  },
});
