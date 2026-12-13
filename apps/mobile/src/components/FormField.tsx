import { useState, type ComponentRef, type Ref } from 'react';
import {
  Pressable,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { colors, radius } from '../theme';

type FormFieldProps = TextInputProps & {
  label: string;
  error?: string;
  password?: boolean;
  roomy?: boolean;
  refined?: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
};

export function FormField({ label, error, password = false, roomy = false, refined = roomy, ...inputProps }: FormFieldProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputId = label.toLowerCase().replaceAll(' ', '-');

  return (
    <View style={styles.wrapper}>
      <Text nativeID={`${inputId}-label`} style={styles.label}>
        {label}
      </Text>
      <View style={[styles.inputShell, refined && focused && styles.focused, error && styles.inputShellError]}>
        <TextInput
          {...inputProps}
          accessibilityLabelledBy={`${inputId}-label`}
          accessibilityHint={error}
          autoCapitalize={inputProps.autoCapitalize ?? 'none'}
          placeholderTextColor={colors.inkSubtle}
          secureTextEntry={password && !showPassword}
          onFocus={(event) => { if (refined) setFocused(true); inputProps.onFocus?.(event); }}
          onBlur={(event) => { if (refined) setFocused(false); inputProps.onBlur?.(event); }}
          style={[styles.input, roomy && styles.roomy, refined && Platform.OS === 'web' && styles.webInput]}
        />
        {password ? (
          <Pressable
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            accessibilityRole="button"
            disabled={inputProps.editable === false}
            hitSlop={10}
            onPress={() => setShowPassword((current) => !current)}
          >
            <Text style={styles.showText}>{showPassword ? 'Hide' : 'Show'}</Text>
          </Pressable>
        ) : null}
      </View>
      {roomy && inputProps.maxLength !== undefined && (
        <Text style={styles.counter}>{inputProps.value?.length ?? 0} / {inputProps.maxLength}</Text>
      )}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 7 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  inputShell: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    backgroundColor: colors.paper,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  inputShellError: { borderColor: colors.danger },
  input: { flex: 1, color: colors.ink, fontSize: 16, paddingVertical: 14 },
  roomy: { minHeight: 146, textAlignVertical: 'top' },
  focused: { borderColor: colors.evergreen, borderWidth: 2 },
  webInput: { outlineWidth: 0, outlineColor: 'transparent', outlineStyle: 'solid' },
  counter: { alignSelf: 'flex-end', color: colors.inkMuted, fontSize: 12 },
  showText: { color: colors.evergreen, fontSize: 14, fontWeight: '800' },
  error: { color: colors.danger, fontSize: 13, lineHeight: 18 },
});
