import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { colors, radii, spacing } from '@/theme/tokens';

export interface LoadingStateProps {
  message?: string;
}

export function LoadingState({ message = 'Loading…' }: LoadingStateProps) {
  return (
    <View style={styles.center} accessibilityRole="progressbar" accessibilityLabel={message}>
      <ActivityIndicator size="large" color={colors.primary} />
      <AppText variant="caption" tone="muted">
        {message}
      </AppText>
    </View>
  );
}

export interface EmptyStateProps {
  title: string;
  message: string;
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

export function EmptyState({
  title,
  message,
  icon,
  actionLabel,
  onAction,
  testID,
}: EmptyStateProps) {
  return (
    <View style={[styles.center, styles.panel]} testID={testID}>
      {icon}
      <AppText variant="heading" style={styles.centerText}>
        {title}
      </AppText>
      <AppText tone="muted" style={styles.centerText}>
        {message}
      </AppText>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" />
      ) : null}
    </View>
  );
}

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  testID?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  message = 'We couldn’t load this right now. Please try again.',
  onRetry,
  testID,
}: ErrorStateProps) {
  return (
    <View
      style={[styles.center, styles.panel, styles.errorPanel]}
      testID={testID}
      accessibilityRole="alert"
    >
      <AppText variant="heading" tone="danger" style={styles.centerText}>
        {title}
      </AppText>
      <AppText tone="muted" style={styles.centerText}>
        {message}
      </AppText>
      {onRetry ? <Button label="Try again" onPress={onRetry} variant="secondary" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xxl,
  },
  panel: {
    paddingHorizontal: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceMuted,
  },
  errorPanel: {
    backgroundColor: colors.dangerSoft,
  },
  centerText: {
    textAlign: 'center',
  },
});
