import React, { useState, useRef } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
export const color = {
  ink: "#203A32",
  muted: "#64756C",
  green: "#245E45",
  paper: "#F6F4EC",
  white: "#FFFFFF",
  line: "#DCE3D9",
  red: "#A03030",
};
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.paper },
  content: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { fontSize: 30, fontWeight: "700", color: color.ink },
  subtitle: { fontSize: 16, lineHeight: 24, color: color.muted },
  card: {
    backgroundColor: color.white,
    borderRadius: 18,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: color.line,
  },
  h2: { fontSize: 20, fontWeight: "700", color: color.ink },
  text: { fontSize: 16, lineHeight: 24, color: color.ink },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  input: {
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.white,
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
    color: color.ink,
    minHeight: 50,
  },
  button: {
    backgroundColor: color.green,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { color: color.white, fontSize: 16, fontWeight: "600" },
  error: { fontSize: 16, lineHeight: 23, color: color.red },
  label: { fontSize: 14, fontWeight: "600", color: color.ink, marginBottom: 6 },
  pill: {
    backgroundColor: "#E9EFE4",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});
export function Button({
  title,
  onPress,
  secondary = false,
  disabled = false,
  danger = false,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={[
        s.button,
        secondary && { backgroundColor: "#E5EDE3" },
        danger && { backgroundColor: color.red },
        disabled && { opacity: 0.5 },
      ]}
    >
      <Text style={[s.buttonText, secondary && { color: color.ink }]}>
        {title}
      </Text>
    </Pressable>
  );
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.muted}
        autoCapitalize="sentences"
        {...props}
        style={[
          s.input,
          props.multiline && { minHeight: 110, textAlignVertical: "top" },
          props.style,
        ]}
      />
    </View>
  );
}
export function Card({ children }: React.PropsWithChildren) {
  return <View style={s.card}>{children}</View>;
}
export function Page({
  title,
  description,
  children,
  refreshing,
  onRefresh,
}: React.PropsWithChildren<{
  title: string;
  description?: string;
  refreshing?: boolean;
  onRefresh?: () => void;
}>) {
  return (
    <KeyboardAvoidingView
      style={s.page}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} />
          ) : undefined
        }
      >
        <Text accessibilityRole="header" style={s.title}>
          {title}
        </Text>
        {description ? <Text style={s.subtitle}>{description}</Text> : null}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
export function ErrorText({ error }: { error: string }) {
  return error ? (
    <Text accessibilityRole="alert" style={s.error}>
      {error}
    </Text>
  ) : null;
}
export function useTask() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const running = useRef(false);
  async function run(fn: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}
export function Busy({ busy }: { busy: boolean }) {
  return busy ? (
    <ActivityIndicator color={color.green} accessibilityLabel="Loading" />
  ) : null;
}
export function confirm(
  title: string,
  message: string,
  action: () => void,
  danger = false,
) {
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    {
      text: danger ? "Delete" : "Confirm",
      style: danger ? "destructive" : "default",
      onPress: action,
    },
  ]);
}
export type FieldSpec = {
  key: string;
  label: string;
  multiline?: boolean;
  numeric?: boolean;
  secret?: boolean;
  maxLength?: number;
};
export function Form({
  fields,
  initial = {},
  onSave,
  saveLabel = "Save",
}: {
  fields: FieldSpec[];
  initial?: Record<string, any>;
  onSave: (data: Record<string, string>) => Promise<void>;
  saveLabel?: string;
}) {
  const [data, setData] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields.map((f) => [f.key, String(initial[f.key] ?? "")]),
    ),
  );
  const task = useTask();
  return (
    <>
      {fields.map((f) => (
        <Field
          key={f.key}
          label={f.label}
          value={data[f.key]}
          multiline={f.multiline}
          secureTextEntry={f.secret}
          autoCapitalize={f.secret ? "none" : "sentences"}
          keyboardType={f.numeric ? "decimal-pad" : "default"}
          maxLength={f.maxLength}
          onChangeText={(v) => setData({ ...data, [f.key]: v })}
        />
      ))}
      <ErrorText error={task.error} />
      <Button
        title={task.busy ? "Saving…" : saveLabel}
        disabled={task.busy}
        onPress={() => task.run(() => onSave(data))}
      />
    </>
  );
}
