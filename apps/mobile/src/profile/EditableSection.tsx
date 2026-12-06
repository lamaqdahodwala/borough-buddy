import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { UpdateProfileInput } from '@/api/contracts';
import { userMessageFor } from '@/api/errors';
import { useUpdateProfile } from '@/api/queries';
import { AppText, Badge, Button, Card } from '@/components';
import { spacing } from '@/theme/tokens';

/** Edit/cancel/save state for one profile section. Saves go through `useUpdateProfile`. */
export function useSectionSave() {
  const updateProfile = useUpdateProfile();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (input: UpdateProfileInput) => {
    setError(null);
    try {
      await updateProfile.mutateAsync(input);
      setEditing(false);
    } catch (e) {
      setError(userMessageFor(e));
    }
  };

  return {
    editing,
    saving: updateProfile.isPending,
    error,
    save,
    startEditing: () => {
      setError(null);
      setEditing(true);
    },
    cancel: () => {
      setError(null);
      setEditing(false);
    },
  };
}

export interface EditableSectionProps {
  title: string;
  summary: string;
  /** Shown as a badge, e.g. "Private — never shown to your group". */
  privacyLabel?: string;
  editing: boolean;
  saving: boolean;
  error: string | null;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
  testID: string;
}

export function EditableSection({
  title,
  summary,
  privacyLabel,
  editing,
  saving,
  error,
  onEdit,
  onCancel,
  onSave,
  children,
  testID,
}: EditableSectionProps) {
  return (
    <Card testID={testID}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <AppText variant="bodyStrong" accessibilityRole="header">
            {title}
          </AppText>
          {privacyLabel ? <Badge label={privacyLabel} tone="primary" /> : null}
        </View>
        {editing ? null : (
          <Button
            label="Edit"
            variant="ghost"
            size="sm"
            onPress={onEdit}
            accessibilityHint={`Edit ${title.toLowerCase()}`}
            testID={`${testID}-edit`}
          />
        )}
      </View>

      {editing ? (
        <>
          {children}
          {error ? (
            <AppText variant="caption" tone="danger" accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}
          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="secondary"
              size="sm"
              onPress={onCancel}
              disabled={saving}
              testID={`${testID}-cancel`}
            />
            <Button
              label="Save"
              size="sm"
              onPress={onSave}
              loading={saving}
              testID={`${testID}-save`}
            />
          </View>
        </>
      ) : (
        <AppText tone="muted" testID={`${testID}-summary`}>
          {summary}
        </AppText>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
});
