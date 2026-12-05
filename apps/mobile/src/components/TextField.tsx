import { useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { AppText } from '@/components/AppText';
import { colors, radii, spacing, touchTarget, typography } from '@/theme/tokens';

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'ref'> {
  label: string;
  helperText?: string;
  errorText?: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

export function TextField({
  label,
  helperText,
  errorText,
  onFocus,
  onBlur,
  ref,
  ...inputProps
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const message = errorText ?? helperText;

  return (
    <View style={styles.container}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={message}
        placeholderTextColor={colors.textSubtle}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[styles.input, focused && styles.focused, errorText ? styles.errored : null]}
        {...inputProps}
      />
      {message ? (
        <AppText variant="caption" tone={errorText ? 'danger' : 'subtle'}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
  },
  input: {
    ...typography.body,
    minHeight: touchTarget + 4,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: spacing.lg,
  },
  focused: {
    borderColor: colors.focus,
    borderWidth: 2,
  },
  errored: {
    borderColor: colors.danger,
  },
});
