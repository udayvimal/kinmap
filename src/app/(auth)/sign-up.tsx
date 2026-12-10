import { Link, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { AuthShell } from '../../components/AuthShell';
import { Banner, Button, TextField } from '../../components/ui';
import { colors, font, space } from '../../lib/theme';
import { useAuth } from '../../providers/AuthProvider';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignUp() {
  const { signUp } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = async () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Tell your family what to call you';
    if (name.trim().length > 40) e.name = 'Keep it under 40 characters';
    if (!EMAIL_RE.test(email.trim())) e.email = 'Enter a valid email address';
    if (password.length < 6) e.password = 'Use at least 6 characters';
    if (confirm !== password) e.confirm = 'Passwords do not match';
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      const { needsConfirmation } = await signUp(name, email, password);
      if (needsConfirmation) {
        Alert.alert(
          'Confirm your email',
          `We sent a link to ${email.trim()}. Open it, then come back and sign in.`,
          [{ text: 'OK', onPress: () => router.replace('/sign-in') }],
        );
      }
    } catch (err: any) {
      setErrors({ form: err.message });
    }
  };

  return (
    <AuthShell title="Create your account" subtitle="It takes less than a minute.">
      <TextField label="Your name" icon="person-outline" placeholder="e.g. Priya" value={name} onChangeText={setName} error={errors.name} maxLength={40} />
      <TextField
        label="Email"
        icon="mail-outline"
        placeholder="you@example.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
      />
      <TextField label="Password" icon="lock-closed-outline" placeholder="At least 6 characters" secure value={password} onChangeText={setPassword} error={errors.password} />
      <TextField label="Confirm password" icon="lock-closed-outline" placeholder="Type it again" secure value={confirm} onChangeText={setConfirm} error={errors.confirm} onSubmitEditing={submit} />
      {!!errors.form && (
        <View style={{ marginBottom: space.lg }}>
          <Banner tone="danger" icon="alert-circle" text={errors.form} />
        </View>
      )}
      <Button title="Create account" onPress={submit} />
      <Text style={[font.small, { textAlign: 'center', marginTop: space.md }]}>
        Your location is only ever shared with family members you approve.
      </Text>
      <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: space.xl }}>
        <Text style={font.body}>Already have an account? </Text>
        <Link href="/sign-in" replace asChild>
          <Pressable hitSlop={8}>
            <Text style={[font.bodyStrong, { color: colors.primary }]}>Sign in</Text>
          </Pressable>
        </Link>
      </View>
    </AuthShell>
  );
}
