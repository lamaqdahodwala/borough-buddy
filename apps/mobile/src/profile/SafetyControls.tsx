import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Modal, StyleSheet, View } from 'react-native';
import { z } from 'zod';

import {
  ReportCategorySchema,
  reportCategoryLabels,
  type GroupSummary,
  type SafetyActionResponse,
} from '@/api/contracts';
import { userMessageFor } from '@/api/errors';
import { useGroups, useSubmitSafetyAction } from '@/api/queries';
import { useAuth } from '@/auth/AuthContext';
import {
  AppText,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  TextField,
} from '@/components';
import { colors, radii, spacing } from '@/theme/tokens';

// Every action goes through `useSubmitSafetyAction` (Member 2's endpoint). The contract only
// promises `{ status: 'received', referenceId }`, so confirmations say exactly that.

function ReceivedNote({ title, response }: { title: string; response: SafetyActionResponse }) {
  return (
    <View style={styles.received} accessibilityLiveRegion="polite">
      <Badge label="Received" tone="success" />
      <AppText variant="bodyStrong">{title}</AppText>
      <AppText variant="caption" tone="muted" selectable>
        Reference: {response.referenceId}
      </AppText>
    </View>
  );
}

// ---------- Block someone ----------

interface BlockCandidate {
  id: string;
  firstName: string;
  groupNames: string[];
}

/** People from the viewer's groups, first names only (plus the group they share). */
function blockCandidates(groups: GroupSummary[], viewerId: string): BlockCandidate[] {
  const byId = new Map<string, BlockCandidate>();
  for (const group of groups) {
    for (const member of group.members) {
      if (member.id === viewerId) continue;
      const existing = byId.get(member.id);
      if (existing) existing.groupNames.push(group.name);
      else
        byId.set(member.id, {
          id: member.id,
          firstName: member.firstName,
          groupNames: [group.name],
        });
    }
  }
  return [...byId.values()];
}

export function BlockSomeone() {
  const { session } = useAuth();
  const groups = useGroups();
  const submit = useSubmitSafetyAction();
  const [open, setOpen] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<Record<string, SafetyActionResponse>>({});

  const candidates = useMemo(
    () => blockCandidates(groups.data ?? [], session?.userId ?? ''),
    [groups.data, session?.userId],
  );

  const confirmBlock = async (candidate: BlockCandidate) => {
    try {
      const response = await submit.mutateAsync({ type: 'block_user', targetUserId: candidate.id });
      setBlocked((prev) => ({ ...prev, [candidate.id]: response }));
      setConfirmingId(null);
    } catch {
      // Shown below from submit.error.
    }
  };

  return (
    <Card testID="safety-block">
      <AppText variant="bodyStrong" accessibilityRole="header">
        Block someone
      </AppText>
      <AppText variant="caption" tone="muted">
        Blocks are private — the person is never told.
      </AppText>
      {!open ? (
        <Button
          label="Choose someone to block"
          variant="secondary"
          size="sm"
          onPress={() => setOpen(true)}
          style={styles.start}
          testID="safety-block-open"
        />
      ) : (
        <>
          {groups.isPending ? <LoadingState message="Loading your groups…" /> : null}
          {groups.isError ? (
            <ErrorState message={userMessageFor(groups.error)} onRetry={() => groups.refetch()} />
          ) : null}
          {groups.data && candidates.length === 0 ? (
            <EmptyState
              title="No one to block yet"
              message="Once you’re in a group, its members appear here."
            />
          ) : null}
          {candidates.map((candidate) => {
            const receipt = blocked[candidate.id];
            const confirming = confirmingId === candidate.id;
            return (
              <View key={candidate.id} style={styles.row} testID={`block-${candidate.id}`}>
                <View style={styles.rowHeader}>
                  <View style={styles.rowText}>
                    <AppText variant="bodyStrong">{candidate.firstName}</AppText>
                    <AppText variant="caption" tone="muted">
                      {candidate.groupNames.join(' · ')}
                    </AppText>
                  </View>
                  {receipt || confirming ? null : (
                    <Button
                      label="Block"
                      variant="danger"
                      size="sm"
                      onPress={() => {
                        submit.reset();
                        setConfirmingId(candidate.id);
                      }}
                      disabled={submit.isPending}
                      accessibilityHint={`Block ${candidate.firstName}`}
                      testID={`block-${candidate.id}-start`}
                    />
                  )}
                </View>
                {confirming ? (
                  <View style={styles.confirm}>
                    <AppText variant="caption">
                      Block {candidate.firstName}? They won’t be told.
                    </AppText>
                    {submit.isError ? (
                      <AppText variant="caption" tone="danger" accessibilityRole="alert">
                        {userMessageFor(submit.error)}
                      </AppText>
                    ) : null}
                    <View style={styles.actions}>
                      <Button
                        label="Cancel"
                        variant="secondary"
                        size="sm"
                        onPress={() => setConfirmingId(null)}
                        disabled={submit.isPending}
                      />
                      <Button
                        label={`Block ${candidate.firstName}`}
                        variant="danger"
                        size="sm"
                        onPress={() => void confirmBlock(candidate)}
                        loading={submit.isPending}
                        testID={`block-${candidate.id}-confirm`}
                      />
                    </View>
                  </View>
                ) : null}
                {receipt ? (
                  <ReceivedNote title={`${candidate.firstName} is blocked`} response={receipt} />
                ) : null}
              </View>
            );
          })}
          <Button
            label="Done"
            variant="ghost"
            size="sm"
            onPress={() => {
              setOpen(false);
              setConfirmingId(null);
            }}
            style={styles.start}
          />
        </>
      )}
    </Card>
  );
}

// ---------- Report an issue ----------

const reportFormSchema = z.object({
  category: z.enum(ReportCategorySchema.options, { error: 'Pick what this is about.' }),
  details: z
    .string()
    .trim()
    .min(1, 'Tell us a little about what happened.')
    .max(1000, 'Keep it under 1,000 characters.'),
});

export function ReportIssue() {
  const submit = useSubmitSafetyAction();
  const [open, setOpen] = useState(false);
  const { control, handleSubmit, reset, formState } = useForm<
    z.input<typeof reportFormSchema>,
    unknown,
    z.output<typeof reportFormSchema>
  >({
    resolver: zodResolver(reportFormSchema),
    defaultValues: { category: undefined, details: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await submit.mutateAsync({ type: 'report_issue', ...values });
      reset({ category: undefined, details: '' });
    } catch {
      // Shown below from submit.error.
    }
  });

  return (
    <Card testID="safety-report">
      <AppText variant="bodyStrong" accessibilityRole="header">
        Report an issue
      </AppText>
      <AppText variant="caption" tone="muted">
        Tell the Borough Buddy team about a safety concern, a problem at a meetup or a bug.
      </AppText>

      {submit.isSuccess ? (
        <>
          <ReceivedNote title="Thanks — we received your report" response={submit.data} />
          <Button
            label="Report something else"
            variant="ghost"
            size="sm"
            onPress={() => {
              submit.reset();
              setOpen(true);
            }}
            style={styles.start}
          />
        </>
      ) : !open ? (
        <Button
          label="Start a report"
          variant="secondary"
          size="sm"
          onPress={() => setOpen(true)}
          style={styles.start}
          testID="safety-report-open"
        />
      ) : (
        <>
          <Controller
            control={control}
            name="category"
            render={({ field }) => (
              <View style={styles.wrap}>
                {ReportCategorySchema.options.map((category) => (
                  <Chip
                    key={category}
                    label={reportCategoryLabels[category]}
                    selected={field.value === category}
                    onPress={() => field.onChange(category)}
                    testID={`report-category-${category}`}
                  />
                ))}
              </View>
            )}
          />
          {formState.errors.category ? (
            <AppText variant="caption" tone="danger" accessibilityRole="alert">
              {formState.errors.category.message}
            </AppText>
          ) : null}
          <Controller
            control={control}
            name="details"
            render={({ field }) => (
              <TextField
                label="What happened?"
                helperText="Only the Borough Buddy team sees this."
                multiline
                maxLength={1000}
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                errorText={formState.errors.details?.message}
                testID="report-details"
              />
            )}
          />
          {submit.isError ? (
            <AppText variant="caption" tone="danger" accessibilityRole="alert">
              {userMessageFor(submit.error)}
            </AppText>
          ) : null}
          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="secondary"
              size="sm"
              onPress={() => {
                setOpen(false);
                submit.reset();
              }}
              disabled={submit.isPending}
            />
            <Button
              label="Send report"
              size="sm"
              onPress={onSubmit}
              loading={submit.isPending}
              testID="report-submit"
            />
          </View>
        </>
      )}
    </Card>
  );
}

// ---------- Delete account ----------

export function DeleteAccount() {
  const submit = useSubmitSafetyAction();
  const [visible, setVisible] = useState(false);

  const close = () => {
    if (submit.isPending) return;
    setVisible(false);
  };

  return (
    <Card testID="safety-delete">
      <AppText variant="bodyStrong" accessibilityRole="header">
        Delete account
      </AppText>
      {submit.isSuccess ? (
        <ReceivedNote title="We received your deletion request" response={submit.data} />
      ) : (
        <>
          <AppText variant="caption" tone="muted">
            Ask us to delete your Borough Buddy account. You’ll be asked to confirm.
          </AppText>
          <Button
            label="Delete account"
            variant="danger"
            size="sm"
            onPress={() => {
              submit.reset();
              setVisible(true);
            }}
            style={styles.start}
            testID="safety-delete-open"
          />
        </>
      )}

      <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.scrim}>
          <View style={styles.dialog} accessibilityViewIsModal testID="delete-dialog">
            {submit.isSuccess ? (
              <>
                <ReceivedNote title="We received your deletion request" response={submit.data} />
                <Button label="Close" onPress={close} fullWidth testID="delete-close" />
              </>
            ) : (
              <>
                <AppText variant="heading" accessibilityRole="header">
                  Delete your account?
                </AppText>
                <AppText tone="muted">
                  This sends a request to delete your Borough Buddy account to our team.
                </AppText>
                {submit.isError ? (
                  <AppText variant="caption" tone="danger" accessibilityRole="alert">
                    {userMessageFor(submit.error)}
                  </AppText>
                ) : null}
                <View style={styles.actions}>
                  <Button
                    label="Keep my account"
                    variant="secondary"
                    size="sm"
                    onPress={close}
                    disabled={submit.isPending}
                    testID="delete-cancel"
                  />
                  <Button
                    label="Request deletion"
                    variant="danger"
                    size="sm"
                    onPress={() =>
                      submit.mutate({ type: 'request_account_deletion', confirm: true })
                    }
                    loading={submit.isPending}
                    testID="delete-confirm"
                  />
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </Card>
  );
}

const styles = StyleSheet.create({
  start: {
    alignSelf: 'flex-start',
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  row: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  rowText: {
    flex: 1,
    gap: spacing.xxs,
  },
  confirm: {
    gap: spacing.sm,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  received: {
    gap: spacing.xs,
  },
  scrim: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.scrim,
  },
  dialog: {
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
});
