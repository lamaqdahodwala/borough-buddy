import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Badge } from '@/components/Badge';
import { colors, radii, spacing } from '@/theme/tokens';

export interface FeaturePlaceholderProps {
  title: string;
  owner: string;
  description: string;
  /** Route params or props the owning teammate will receive, e.g. `id: string`. */
  contract?: string[];
  testID?: string;
}

export function FeaturePlaceholder({
  title,
  owner,
  description,
  contract,
  testID,
}: FeaturePlaceholderProps) {
  return (
    <View style={styles.box} testID={testID}>
      <Badge label={`Plug-in slot · ${owner}`} tone="accent" />
      <AppText variant="heading">{title}</AppText>
      <AppText tone="muted">{description}</AppText>
      {contract && contract.length > 0 ? (
        <View style={styles.contract}>
          <AppText variant="label" tone="subtle">
            Receives
          </AppText>
          {contract.map((line) => (
            <AppText key={line} variant="caption" style={styles.mono}>
              {line}
            </AppText>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  contract: {
    gap: spacing.xxs,
    padding: spacing.md,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
  },
  mono: {
    fontFamily: 'monospace',
  },
});
